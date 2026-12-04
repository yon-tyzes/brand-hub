// Templates page (ENGINE_SPEC.md, section 5, Template formats, Template previews, Template categories): an image
// template's Download gives the original file, a contain preview shows the whole image, and a category's
// description shows only while that category is selected.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const SOURCE = join(import.meta.dirname, "..", "brands", "demo", "files", "templates", "video-call-background.png");
const card = (page: import("@playwright/test").Page) => page.locator("#template-video-call-background");

test("Download fetches the original file, byte for byte, under its own name", async ({ page }) => {
  await page.goto("/templates/");
  const button = card(page).getByRole("link", { name: "Download: Video call background" });
  await expect(button).toHaveText("Download");
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe("video-call-background.png");
  const saved = readFileSync(await download.path());
  expect(saved.equals(readFileSync(SOURCE))).toBe(true);
});

test("the contain preview shows the whole image in the 4:3 box on a shell surface", async ({ page }) => {
  await page.goto("/templates/");
  const img = card(page).locator(".asset-well img");
  await expect(img).toBeVisible();
  await img.evaluate((el: HTMLImageElement) => el.decode());
  const m = await img.evaluate((el: HTMLImageElement) => {
    const s = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.background = "var(--surface-subtle)";
    document.body.append(probe);
    const surface = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { fit: s.objectFit, bg: s.backgroundColor, surface, w: el.clientWidth, h: el.clientHeight, nw: el.naturalWidth, nh: el.naturalHeight };
  });
  expect(m.fit).toBe("contain");
  expect(m.w / m.h).toBeCloseTo(4 / 3, 2);
  // Scaled to fit, the whole image lies inside the box: its drawn size is no bigger than the box on either side.
  const scale = Math.min(m.w / m.nw, m.h / m.nh);
  expect(m.nw * scale).toBeLessThanOrEqual(m.w + 0.5);
  expect(m.nh * scale).toBeLessThanOrEqual(m.h + 0.5);
  expect(m.bg).toBe(m.surface);
  // Other cards still fill their box.
  await expect(page.locator("#template-letterhead .asset-well img").first()).toHaveCSS("object-fit", "cover");
});

test("a category's description shows only while that category is selected", async ({ page }) => {
  await page.goto("/templates/");
  const line = page.locator(".filter-description");
  await expect(line).toHaveCount(1);
  await expect(line).toBeHidden();
  const chips = page.getByRole("group", { name: "Filter templates" });
  await chips.getByRole("button", { name: "Backgrounds" }).click();
  await expect(line).toBeVisible();
  await expect(line).toHaveText("Set one as your background in your video call app before a meeting.");
  await chips.getByRole("button", { name: "Print" }).click();
  await expect(line).toBeHidden();
  await chips.getByRole("button", { name: "Backgrounds" }).click();
  await chips.getByRole("button", { name: "All" }).click();
  await expect(line).toBeHidden();
});
