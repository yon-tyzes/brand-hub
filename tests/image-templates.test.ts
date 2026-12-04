// Image templates (ENGINE_SPEC.md, section 5, Template formats, Template previews, Template categories): the png
// and jpg formats, thumbnailFit, and category descriptions, each off and on, and 0.3.1 data loading unchanged.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TemplateAsset } from "../schemas/asset.ts";
import { BrandDataError, loadBrand } from "../src/content/load.ts";
import { createSite, templateLinks } from "../src/site/data.ts";
import { TemplatesPage } from "../src/site/pages/library/TemplatesPage.tsx";
import { SiteContext } from "../src/site/ui.tsx";
import { demoCopy, edit, write } from "./helpers.ts";

const template = (extra: Partial<TemplateAsset> = {}): TemplateAsset => ({
  id: "template-letterhead", label: "Letterhead", status: "locked", version: "1.0", updated: "2026-10-23", audience: "public",
  type: "template", category: "Print", thumbnail: "files/templates/letterhead.svg", rules: [],
  formats: { pdf: "files/templates/letterhead.pdf" },
  ...extra,
});

const background = (extra: Partial<TemplateAsset> = {}): TemplateAsset => template({
  id: "template-background", label: "Background", category: "Backgrounds", thumbnail: "files/templates/background.png",
  formats: { png: "files/backgrounds/background.png" },
  ...extra,
});

const FILES = ["files/templates/letterhead.svg", "files/templates/letterhead.pdf", "files/templates/background.png", "files/backgrounds/background.png", "files/backgrounds/background.jpg"];

const url = (p: string) => `/${p}`;

/** A fixture copy with these templates and every file in FILES, minus `skip`. */
function brandWith(templates: TemplateAsset[], skip: string[] = []) {
  const { brandDir } = demoCopy();
  for (const f of FILES.filter((f) => !skip.includes(f))) {
    mkdirSync(join(brandDir, f, ".."), { recursive: true });
    writeFileSync(join(brandDir, f), "x");
  }
  write(brandDir, "templates.json", JSON.stringify(templates));
  return brandDir;
}

function problems(brandDir: string): string[] {
  try {
    loadBrand(brandDir);
  } catch (e) {
    expect(e).toBeInstanceOf(BrandDataError);
    return (e as BrandDataError).problems.map((p) => p.problem);
  }
  return [];
}

/** The Templates page as static HTML. */
function page(brandDir: string): string {
  const c = loadBrand(brandDir);
  const site = createSite({
    brand: c.brand, config: { modules: ["templates"], indexing: false, search: { shortcut: [] }, hero: { preset: "mesh" } }, engineVersion: "0.3.2",
    assets: c.assets, rules: c.rules, changelog: c.changelog, urlFor: url, svgFor: () => undefined,
  });
  return renderToStaticMarkup(createElement(SiteContext.Provider, { value: site }, createElement(TemplatesPage)));
}

const describeCategory = (brandDir: string, categories: { name: string; description: string }[]) =>
  edit(brandDir, "brand.json", (b) => void (b.modules = { ...b.modules, templates: { categories } }));

describe("png and jpg formats", () => {
  it("offers no Download without an image format", () => {
    expect(templateLinks(template(), url).map((l) => l.label)).toEqual(["PDF"]);
  });

  it("offers Download for the original file, under the file's own name", () => {
    expect(templateLinks(background(), url)).toEqual([
      { format: "png", label: "Download", href: "/files/backgrounds/background.png", external: false, filename: "background.png" },
    ]);
    expect(templateLinks(background({ formats: { jpg: "files/backgrounds/background.jpg" } }), url).map((l) => [l.label, l.filename])).toEqual([["Download", "background.jpg"]]);
  });

  it("names the image type when a template has both", () => {
    const both = background({ formats: { png: "files/backgrounds/background.png", jpg: "files/backgrounds/background.jpg" } });
    expect(templateLinks(both, url).map((l) => l.label)).toEqual(["Download PNG", "Download JPG"]);
  });

  it("keeps the other formats and their order", () => {
    const t = template({ formats: { canva: "https://www.canva.com/design/abc/view", pdf: "files/templates/letterhead.pdf", png: "files/backgrounds/background.png" } });
    expect(templateLinks(t, url).map((l) => l.label)).toEqual(["Open in Canva", "PDF", "Download"]);
  });

  it("loads an image template, and takes the format in a variant too", () => {
    const v = { id: "jpg", label: "JPG", thumbnail: "files/templates/background.png", formats: { jpg: "files/backgrounds/background.jpg" } };
    const c = loadBrand(brandWith([background({ variants: [{ id: "png", label: "PNG", thumbnail: "files/templates/background.png" }, v] })]));
    const t = c.assets.find((a) => a.id === "template-background") as TemplateAsset;
    expect(t.formats).toEqual({ png: "files/backgrounds/background.png" });
    expect(templateLinks(t, url, t.variants![1]).map((l) => l.filename)).toEqual(["background.jpg"]);
  });

  it("fails on a missing image file, naming the field", () => {
    expect(problems(brandWith([background()], ["files/backgrounds/background.png"]))).toEqual([expect.stringMatching(/^formats\.png: file not found: .*background\.png$/)]);
  });

  it("fails on a file of the wrong type", () => {
    expect(problems(brandWith([background({ formats: { png: "files/backgrounds/background.jpg" } })]))).toEqual(["[0].formats.png: must point to a .png file"]);
    expect(problems(brandWith([background({ formats: { jpg: "files/backgrounds/background.png" } })]))).toEqual(["[0].formats.jpg: must point to a .jpg file"]);
  });
});

describe("thumbnailFit", () => {
  it("crops to fill by default", () => {
    const html = page(brandWith([template()]));
    expect(html).toContain('class="asset-card asset-card-lg template-card"');
    expect(html).not.toContain("template-card-contain");
  });

  it("marks the card to show the whole thumbnail with contain", () => {
    const html = page(brandWith([template(), background({ thumbnailFit: "contain" })]));
    expect(html.match(/template-card-contain/g)).toHaveLength(1);
    expect(html).toContain('class="asset-card asset-card-lg template-card template-card-contain" id="template-background"');
  });

  it("accepts only cover or contain", () => {
    expect(problems(brandWith([background({ thumbnailFit: "fill" as never })]))[0]).toMatch(/^\[0\]\.thumbnailFit: /);
  });
});

describe("category descriptions", () => {
  it("shows nothing when no category has one", () => {
    expect(page(brandWith([template(), background()]))).not.toContain("filter-description");
  });

  it("adds the line for its category, hidden until that category is picked", () => {
    const brandDir = brandWith([template(), background()]);
    describeCategory(brandDir, [{ name: "Backgrounds", description: "For video calls." }]);
    const html = page(brandDir);
    expect(html.match(/class="filter-description"/g)).toHaveLength(1);
    expect(html).toContain('<p class="filter-description" data-filter-description="backgrounds" hidden="">For video calls.</p>');
  });

  it("fails on a category no template uses, and on a repeated name", () => {
    const unknown = brandWith([template()]);
    describeCategory(unknown, [{ name: "Backgrounds", description: "For video calls." }]);
    expect(problems(unknown)).toEqual([expect.stringMatching(/^modules\.templates\.categories: no template has category "Backgrounds"\. Use one of: Print$/)]);
    const twice = brandWith([template()]);
    describeCategory(twice, [{ name: "Print", description: "One." }, { name: "Print", description: "Two." }]);
    expect(problems(twice)).toEqual([expect.stringMatching(/category names must be unique/)]);
  });

  it("takes one line only", () => {
    const brandDir = brandWith([template()]);
    describeCategory(brandDir, [{ name: "Print", description: "One.\nTwo." }]);
    expect(problems(brandDir)).toEqual([expect.stringMatching(/must be a single line/)]);
  });
});

describe("0.3.1 data", () => {
  it("loads unchanged: no warnings, no new keys, and the same card", () => {
    const t = template({ formats: { canva: "https://www.canva.com/design/abc/view", pdf: "files/templates/letterhead.pdf" } });
    const brandDir = brandWith([t]);
    const c = loadBrand(brandDir);
    expect(c.warnings).toEqual([]);
    expect(c.assets.find((a) => a.id === t.id)).toEqual(t);
    expect(c.brand.modules.templates).toBeUndefined();
    const html = page(brandDir);
    expect(html).not.toMatch(/template-card-contain|filter-description|>Download</);
  });
});
