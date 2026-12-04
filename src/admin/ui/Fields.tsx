// Inspector field controls, one per field kind (src/admin/fields/types.ts). Each shows its label, one line
// of help, and a validation message as the person types.
import { useId, useRef, useState, type ReactNode } from "react";
import { MAX_TEMPLATE_VARIANTS, type AnyRecord, type ColorAsset, type ColorPairing, type FontAsset, type LogoAsset, type TemplateAsset, type TemplateVariant } from "../../../schemas/asset.ts";
import { canvaLinkWarning } from "../editor/links.ts";
import { filePaths } from "../../content/file-paths.ts";
import { TYPE_LABEL } from "../../lib/labels.ts";
import { contrastRatio } from "../../theme/color.ts";
import { MIN_RATIO } from "../../theme/contrast.ts";
import { cleanName, extension } from "../editor/files.ts";
import { ingest } from "../editor/ingest.ts";
import { EDITOR_MODULES, uniqueId } from "../editor/modules.ts";
import { attachFiles, updateRecord } from "../editor/state.ts";
import type { FieldContext, FieldDef } from "../fields/types.ts";
import { useEditor } from "./context.tsx";
import { Icon } from "./Menu.tsx";

interface FieldProps {
  def: FieldDef;
  record: AnyRecord;
  error?: string;
}

const get = (r: AnyRecord, key: string) => (r as Record<string, unknown>)[key];

function Shell({ def, error, id, children, group }: { def: FieldDef; error?: string; id: string; children: ReactNode; group?: boolean }) {
  const Wrap = group ? "fieldset" : "div";
  const Label = group ? "legend" : "label";
  return (
    <Wrap className="ed-field" data-invalid={error ? true : undefined}>
      <Label className="ed-label" {...(group ? {} : { htmlFor: id })}>
        {def.label}
        {def.optional && <span className="ed-optional"> (optional)</span>}
      </Label>
      {children}
      {def.help && <p className="ed-help" id={`${id}-help`}>{def.help}</p>}
      {error && <p className="ed-error" id={`${id}-error`}>{error}</p>}
    </Wrap>
  );
}

export function Field({ def, record, error }: FieldProps) {
  const { apply, records, brand } = useEditor();
  const id = useId();
  const described = [def.help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  const set = (value: unknown) => apply(updateRecord(record.id, { [def.key]: value } as Partial<AnyRecord>), `${record.id}.${def.key}`);
  const common = { id, "aria-describedby": described, "aria-invalid": error ? true : undefined } as const;
  const ctx: FieldContext = { records, record, chapters: brand.guide.chapters, fontGroups: brand.modules.fonts?.groups ?? [] };

  switch (def.kind) {
    case "text": {
      const list = def.suggestions?.(ctx) ?? [];
      return (
        <Shell def={def} error={error} id={id}>
          <input className="field" type="text" value={String(get(record, def.key) ?? "")} placeholder={def.placeholder} list={list.length ? `${id}-list` : undefined} onChange={(e) => set(e.target.value || (def.optional ? undefined : ""))} {...common} />
          {list.length > 0 && <datalist id={`${id}-list`}>{list.map((s) => <option key={s} value={s} />)}</datalist>}
        </Shell>
      );
    }
    case "textarea":
      return (
        <Shell def={def} error={error} id={id}>
          <textarea className="field" rows={def.rows ?? 4} value={String(get(record, def.key) ?? "")} onChange={(e) => set(e.target.value)} {...common} />
        </Shell>
      );
    case "lines":
      return <LinesField def={def} record={record} error={error} id={id} described={described} />;
    case "url": {
      const value = String(get(record, def.key) ?? "");
      const warning = value ? def.warn?.(value) : undefined;
      return (
        <Shell def={def} error={error} id={id}>
          <input className="field" type="url" inputMode="url" value={value} placeholder="https://" onChange={(e) => set(e.target.value || undefined)} {...common} />
          {warning && <p className="ed-warning" role="status">{warning}</p>}
        </Shell>
      );
    }
    case "select":
      return (
        <Shell def={def} error={error} id={id}>
          <select className="field" value={String(get(record, def.key) ?? "")} onChange={(e) => set(e.target.value)} {...common}>
            {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Shell>
      );
    case "toggle":
      return (
        <Shell def={def} error={error} id={id} group>
          <label className="ed-toggle">
            <input type="checkbox" checked={Boolean(get(record, def.key))} onChange={(e) => set(e.target.checked)} aria-describedby={described} />
            {def.onLabel}
          </label>
        </Shell>
      );
    case "chips":
      return <ChipsField def={def} record={record} error={error} id={id} described={described} numeric={def.numeric} />;
    case "records":
      return <RecordsField def={def} record={record} error={error} id={id} types={def.types} />;
    case "color":
      return <ColorField def={def} record={record as ColorAsset} error={error} id={id} described={described} />;
    case "cmyk":
      return <CmykField def={def} record={record as ColorAsset} error={error} id={id} />;
    case "pairings":
      return <PairingsField def={def} record={record as ColorAsset} error={error} id={id} />;
    case "file":
      return <FileField def={def} record={record} error={error} id={id} accept={def.accept} />;
    case "logo-files":
      return <LogoFilesField def={def} record={record as LogoAsset} error={error} id={id} />;
    case "template-formats":
      return <TemplateFormatsField def={def} record={record as TemplateAsset} error={error} id={id} />;
    case "template-variants":
      return <TemplateVariantsField def={def} record={record as TemplateAsset} error={error} id={id} />;
    case "chapter":
      return (
        <Shell def={def} error={error} id={id}>
          <select className="field" value={String(get(record, def.key) ?? "")} onChange={(e) => set(e.target.value)} {...common}>
            {!ctx.chapters.some((c) => c.id === get(record, def.key)) && <option value={String(get(record, def.key) ?? "")}>Choose a chapter</option>}
            {ctx.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </Shell>
      );
    case "font-group": {
      if (!ctx.fontGroups.length) return null;
      const value = String(get(record, def.key) ?? "");
      return (
        <Shell def={def} error={error} id={id}>
          <select className="field" value={value} onChange={(e) => set(e.target.value || undefined)} {...common}>
            {!ctx.fontGroups.some((g) => g.id === value) && <option value={value}>Choose a group</option>}
            {ctx.fontGroups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </Shell>
      );
    }
    case "font-files":
      return <FontFilesField def={def} record={record as FontAsset} error={error} id={id} variant={def.variant} />;
  }
}

type Sub = { def: FieldDef; error?: string; id: string };

function LinesField({ def, record, error, id, described }: Sub & { record: AnyRecord; described?: string }) {
  const { apply } = useEditor();
  const value = (get(record, def.key) as string[] | undefined) ?? [];
  const [text, setText] = useState(value.join("\n"));
  return (
    <Shell def={def} error={error} id={id}>
      <textarea
        className="field"
        id={id}
        rows={4}
        value={text}
        aria-describedby={described}
        onChange={(e) => {
          setText(e.target.value);
          const lines = e.target.value.split("\n").map((l) => l.trim()).filter(Boolean);
          apply(updateRecord(record.id, { [def.key]: lines } as Partial<AnyRecord>), `${record.id}.${def.key}`);
        }}
      />
    </Shell>
  );
}

function ChipsField({ def, record, error, id, described, numeric }: Sub & { record: AnyRecord; described?: string; numeric?: boolean }) {
  const { apply } = useEditor();
  const values = ((get(record, def.key) as (string | number)[] | undefined) ?? []).map(String);
  const [text, setText] = useState("");
  const save = (next: string[]) =>
    apply(updateRecord(record.id, { [def.key]: numeric ? next.map(Number) : next.length || !def.optional ? next : undefined } as Partial<AnyRecord>));
  const add = () => {
    const v = text.trim();
    if (!v || values.includes(v) || (numeric && !/^\d+$/.test(v))) return;
    save([...values, v]);
    setText("");
  };
  return (
    <Shell def={def} error={error} id={id}>
      {values.length > 0 && (
        <ul className="chips" role="list">
          {values.map((v) => (
            <li key={v} className="chip">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => save(values.filter((x) => x !== v))}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <input
          className="field field-sm"
          id={id}
          value={text}
          inputMode={numeric ? "numeric" : undefined}
          aria-describedby={described}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
        />
        <button type="button" className="btn btn-secondary btn-sm" onClick={add}>Add</button>
      </div>
    </Shell>
  );
}

function RecordsField({ def, record, error, id, types }: Sub & { record: AnyRecord; types: AnyRecord["type"][] }) {
  const { apply, records } = useEditor();
  const [filter, setFilter] = useState("");
  const chosen = new Set((get(record, def.key) as string[] | undefined) ?? []);
  const options = records.filter((r) => types.includes(r.type) && r.id !== record.id && r.status !== "retired");
  const shown = options.filter((r) => r.label.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (rid: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(rid);
    else next.delete(rid);
    apply(updateRecord(record.id, { [def.key]: [...next] } as Partial<AnyRecord>));
  };
  return (
    <Shell def={def} error={error} id={id} group>
      {options.length > 6 && <input className="field field-sm" type="search" placeholder="Filter" aria-label={`Filter ${def.label.toLowerCase()}`} value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {options.length === 0 ? (
        <p className="small">Nothing to choose yet.</p>
      ) : (
        <ul className="ed-checklist" role="list">
          {shown.map((r) => (
            <li key={r.id}>
              <label>
                <input type="checkbox" checked={chosen.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} />
                {r.type === "rule" ? (r as { title: string }).title : r.label}
                {types.length > 1 && <span className="small"> · {TYPE_LABEL[r.type]}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

const HEX = /^#[0-9A-Fa-f]{6}$/;
const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

function ColorField({ def, record, error, id, described }: Sub & { record: ColorAsset; described?: string }) {
  const { apply } = useEditor();
  const [text, setText] = useState(record.hex);
  const valid = HEX.test(text);
  return (
    <Shell def={def} error={valid ? error : "Enter a 6-digit hex like #1E5B4A."} id={id}>
      <input
        className="field value"
        id={id}
        value={text}
        maxLength={7}
        spellCheck={false}
        aria-describedby={described}
        aria-invalid={!valid || undefined}
        onChange={(e) => {
          const v = e.target.value.trim();
          const hex = v.startsWith("#") ? v : `#${v}`;
          setText(hex);
          apply(updateRecord(record.id, HEX.test(hex) ? { hex: hex.toUpperCase(), rgb: rgbOf(hex) } : { hex }), `${record.id}.hex`);
        }}
      />
    </Shell>
  );
}

/** Four numbers from 0 to 100 in one field, like "67 0 19 64". Empty clears the value. */
function CmykField({ def, record, error, id }: Sub & { record: ColorAsset }) {
  const { apply } = useEditor();
  const [text, setText] = useState(record.cmyk?.join(" ") ?? "");
  const parts = text.trim() ? text.trim().split(/[\s,]+/).map(Number) : [];
  const valid = parts.length === 0 || (parts.length === 4 && parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 100));
  return (
    <Shell def={def} error={valid ? error : "Enter four numbers from 0 to 100, like 67 0 19 64."} id={id}>
      <input
        className="field value"
        id={id}
        value={text}
        spellCheck={false}
        aria-invalid={!valid || undefined}
        aria-describedby={valid ? undefined : `${id}-error`}
        onChange={(e) => {
          setText(e.target.value);
          const next = e.target.value.trim() ? e.target.value.trim().split(/[\s,]+/).map(Number) : [];
          if (next.length === 0) apply(updateRecord(record.id, { cmyk: undefined }), `${record.id}.cmyk`);
          else if (next.length === 4 && next.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
            apply(updateRecord(record.id, { cmyk: next as [number, number, number, number] }), `${record.id}.cmyk`);
          }
        }}
      />
    </Shell>
  );
}

const USE_LABEL = { text: "Text", "large-text": "Large text", graphic: "Graphics" } as const;

function PairingsField({ def, record, error, id }: Sub & { record: ColorAsset }) {
  const { apply, records } = useEditor();
  const colors = records.filter((r): r is ColorAsset => r.type === "color" && r.status !== "retired");
  const byId = new Map(colors.map((c) => [c.id, c]));
  const save = (pairings: ColorPairing[]) => apply(updateRecord(record.id, { pairings }));
  return (
    <Shell def={def} error={error} id={id} group>
      {record.pairings.map((p, i) => {
        const fg = byId.get(p.fg);
        const bg = byId.get(p.bg);
        const ratio = fg && bg && HEX.test(fg.hex) && HEX.test(bg.hex) ? contrastRatio(fg.hex, bg.hex) : undefined;
        const update = (patch: Partial<ColorPairing>) => save(record.pairings.map((x, j) => (j === i ? { ...x, ...patch } : x)));
        return (
          <div className="pairing-row" key={i}>
            <label>
              <span className="small">Text</span>
              <select className="field field-sm" value={p.fg} onChange={(e) => update({ fg: e.target.value })}>
                {colors.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label>
              <span className="small">On</span>
              <select className="field field-sm" value={p.bg} onChange={(e) => update({ bg: e.target.value })}>
                {colors.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label>
              <span className="small">Used for</span>
              <select className="field field-sm" value={p.use} onChange={(e) => update({ use: e.target.value as ColorPairing["use"] })}>
                {Object.entries(USE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            {ratio !== undefined && fg && bg && (
              <span className="pairing-preview" style={{ background: bg.hex, color: fg.hex }}>
                <span className="contrast-sample" data-sample="Aa" aria-hidden="true" />
              </span>
            )}
            {ratio !== undefined && (
              <span className="small">
                {ratio.toFixed(2)} to 1{ratio < MIN_RATIO[p.use] ? ", too low" : ""}
              </span>
            )}
            <button type="button" className="btn btn-text btn-sm" onClick={() => save(record.pairings.filter((_, j) => j !== i))}>
              Remove<span className="visually-hidden"> pairing {i + 1}</span>
            </button>
          </div>
        );
      })}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => save([...record.pairings, { fg: colors.find((c) => c.id !== record.id)?.id ?? record.id, bg: record.id, use: "text" }])}>
        Add pairing
      </button>
    </Shell>
  );
}

function useUpload(record: AnyRecord) {
  const { state, records, toast } = useEditor();
  const mod = EDITOR_MODULES.find((m) => m.type === record.type)!;
  return async (file: File, accept: string[]) => {
    if (!accept.includes(`.${extension(file.name)}`)) {
      toast({ message: `${file.name} can't be used here. Use a ${accept.map((a) => a.slice(1).toUpperCase()).join(", ")} file.` });
      return undefined;
    }
    const taken = new Set([...Object.keys(state.present.files), ...records.flatMap((r) => filePaths(r).map((f) => f.path))]);
    const upload = await ingest(file, mod, taken);
    if (upload.error) {
      toast({ message: `${file.name}: ${upload.error}` });
      return undefined;
    }
    return upload;
  };
}

function FileNotes({ path }: { path: string }) {
  const { state } = useEditor();
  const notes = state.present.files[path]?.notes ?? [];
  if (!notes.length) return null;
  return (
    <div className="ed-notes" role="status">
      <p className="small">We cleaned this file:</p>
      <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

function FileField({ def, record, error, id, accept }: Sub & { record: AnyRecord; accept: string[] }) {
  const { apply, urlFor, fileLabel } = useEditor();
  const picker = useRef<HTMLInputElement>(null);
  const upload = useUpload(record);
  const path = String(get(record, def.key) ?? "");
  return (
    <Shell def={def} error={error} id={id} group>
      {path && (
        <div className="ed-file">
          <img src={urlFor(path)} alt="" />
          <span>{fileLabel(path)}</span>
        </div>
      )}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => picker.current?.click()}>
        <Icon name="plus" /> {path ? "Upload a new file" : "Upload a file"}
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        accept={accept.join(",")}
        aria-label={def.label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const u = await upload(file, accept);
          if (u) apply(attachFiles(record.id, [u], { [def.key]: u.path } as Partial<AnyRecord>));
        }}
      />
      {path && <FileNotes path={path} />}
    </Shell>
  );
}

/** One upload slot: shows the file with Replace and Remove, or an Add button. */
export function Slot({ label, accept, file, note, onUpload, onRemove }: {
  label: string; accept: string[]; file?: { path: string; detail?: string }; note?: string;
  onUpload: (f: File) => void; onRemove?: () => void;
}) {
  const { fileLabel } = useEditor();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <li className="ed-slot">
      <span className="ed-slot-text">
        <strong>{label}</strong>
        {file ? <span className="small">{fileLabel(file.path)}{file.detail ? `, ${file.detail}` : ""}</span> : <span className="small">{note ?? "No file yet"}</span>}
      </span>
      <span className="ed-slot-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => picker.current?.click()}>
          {file ? "Replace" : "Add"}<span className="visually-hidden"> {label}</span>
        </button>
        {file && onRemove && (
          <button type="button" className="btn btn-text btn-sm" onClick={onRemove}>
            Remove<span className="visually-hidden"> {label}</span>
          </button>
        )}
      </span>
      <input
        ref={picker}
        type="file"
        hidden
        accept={accept.join(",")}
        aria-label={`${file ? "Replace" : "Add"} ${label}`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onUpload(f);
        }}
      />
      {file && <FileNotes path={file.path} />}
    </li>
  );
}

const LOGO_SLOTS = [
  { ext: "svg", label: "SVG", note: "For print and web" },
  { ext: "png", label: "PNG", note: "For Word and PowerPoint" },
  { ext: "pdf", label: "PDF", note: "For print vendors" },
  { ext: "eps", label: "EPS", note: "For sign makers" },
];

function LogoFilesField({ def, record, error, id }: Sub & { record: LogoAsset }) {
  const { apply } = useEditor();
  const upload = useUpload(record);
  const put = async (file: File, accept: string[]) => {
    const u = await upload(file, accept);
    if (!u) return;
    const ext = extension(file.name);
    const entry = { ext, path: u.path, ...(u.width && ext !== "svg" ? { width: u.width } : {}) };
    apply(attachFiles(record.id, [u], { files: [...record.files.filter((x) => x.ext !== ext || (x.width ?? 0) !== (entry.width ?? 0)), entry] }));
  };
  const remove = (path: string) => apply(updateRecord(record.id, { files: record.files.filter((x) => x.path !== path) }));
  const others = record.files.filter((f) => !LOGO_SLOTS.some((s) => s.ext === f.ext));
  return (
    <Shell def={def} error={error} id={id} group>
      <ul className="ed-slots" role="list">
        {LOGO_SLOTS.map((s) => {
          const files = record.files.filter((f) => f.ext === s.ext);
          const accept = [`.${s.ext}`];
          if (!files.length) return <Slot key={s.ext} label={s.label} accept={accept} note={s.note} onUpload={(f) => put(f, accept)} />;
          return files.map((f) => (
            <Slot key={f.path} label={s.label} accept={accept} file={{ path: f.path, detail: f.width ? `${f.width} px wide` : undefined }} onUpload={(file) => put(file, accept)} onRemove={() => remove(f.path)} />
          ));
        })}
        {others.map((f) => (
          <Slot key={f.path} label={f.ext.toUpperCase()} accept={[`.${f.ext}`]} file={{ path: f.path }} onUpload={(file) => put(file, [`.${f.ext}`])} onRemove={() => remove(f.path)} />
        ))}
      </ul>
    </Shell>
  );
}

const TEMPLATE_FILES = [
  { key: "docx", label: "Word", accept: [".docx"] },
  { key: "pptx", label: "PowerPoint", accept: [".pptx"] },
  { key: "pdf", label: "PDF", accept: [".pdf"] },
  { key: "png", label: "PNG image", accept: [".png"] },
  { key: "jpg", label: "JPG image", accept: [".jpg", ".jpeg"] },
] as const;

/** Canva link and file slots for a template. At least one is required (checked by validate). */
function TemplateFormatsField({ def, record, error, id }: Sub & { record: TemplateAsset }) {
  const { apply } = useEditor();
  const upload = useUpload(record);
  const formats = record.formats ?? {};
  const setFormats = (next: TemplateAsset["formats"]) =>
    apply(updateRecord(record.id, { formats: Object.fromEntries(Object.entries(next).filter(([, v]) => !!v)) } as Partial<TemplateAsset>), `${record.id}.formats`);
  const warning = formats.canva ? canvaLinkWarning(formats.canva) : undefined;
  return (
    <Shell def={def} error={error} id={id} group>
      <label className="ed-sublabel" htmlFor={`${id}-canva`}>Canva link <span className="ed-optional">(recommended)</span></label>
      <input
        className="field"
        id={`${id}-canva`}
        type="url"
        inputMode="url"
        placeholder="https://www.canva.com/design/..."
        value={formats.canva ?? ""}
        onChange={(e) => setFormats({ ...formats, canva: e.target.value || undefined })}
      />
      {warning && <p className="ed-warning" role="status">{warning}</p>}
      <ul className="ed-slots" role="list">
        {TEMPLATE_FILES.map((t) => (
          <Slot
            key={t.key}
            label={t.label}
            accept={[...t.accept]}
            file={formats[t.key] ? { path: formats[t.key]! } : undefined}
            note={`${t.accept[0]!.slice(1).toUpperCase()} file`}
            onUpload={async (file) => {
              const u = await upload(file, [...t.accept]);
              if (u) apply(attachFiles(record.id, [u], { formats: { ...formats, [t.key]: u.path } } as Partial<TemplateAsset>));
            }}
            onRemove={() => setFormats({ ...formats, [t.key]: undefined })}
          />
        ))}
      </ul>
    </Shell>
  );
}

const ADD_FONT_LABEL = { static: "Add font files", variable: "Add a variable font file", web: "Add web font files" } as const;

const THUMB_ACCEPT = [".png", ".jpg", ".jpeg", ".webp", ".svg"];

/** A template's variants: each with a label, a thumbnail, and optional formats of its own. Add starts from a thumbnail. */
function TemplateVariantsField({ def, record, error, id }: Sub & { record: TemplateAsset }) {
  const { apply } = useEditor();
  const upload = useUpload(record);
  const picker = useRef<HTMLInputElement>(null);
  const variants = record.variants ?? [];
  // No variants left means a plain template, as in 0.2.1: the key goes away.
  const save = (next: TemplateVariant[]) => updateRecord(record.id, { variants: next.length ? next : undefined } as Partial<TemplateAsset>);
  const change = (i: number, patch: Partial<TemplateVariant>) => variants.map((v, j) => (j === i ? { ...v, ...patch } : v));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= variants.length) return;
    const next = [...variants];
    const [v] = next.splice(i, 1);
    next.splice(to, 0, v!);
    apply(save(next));
  };
  return (
    <Shell def={def} error={error} id={id} group>
      {variants.length > 0 && (
        <ol className="ed-variants" role="list">
          {variants.map((v, i) => {
            const formats = v.formats ?? {};
            const setFormats = (next: TemplateAsset["formats"]) => {
              const kept = Object.fromEntries(Object.entries(next).filter(([, x]) => !!x));
              apply(save(change(i, { formats: Object.keys(kept).length ? kept : undefined })), `${record.id}.variants.${i}.formats`);
            };
            return (
              <li key={v.id} className="ed-variant">
                <label className="ed-sublabel" htmlFor={`${id}-v${i}`}>Variant {i + 1} name</label>
                <input className="field" id={`${id}-v${i}`} value={v.label} onChange={(e) => apply(save(change(i, { label: e.target.value })), `${record.id}.variants.${i}.label`)} />
                <ul className="ed-slots" role="list">
                  <Slot
                    label="Thumbnail"
                    accept={THUMB_ACCEPT}
                    file={{ path: v.thumbnail }}
                    onUpload={async (file) => {
                      const u = await upload(file, THUMB_ACCEPT);
                      if (u) apply(attachFiles(record.id, [u], { variants: change(i, { thumbnail: u.path }) } as Partial<TemplateAsset>));
                    }}
                  />
                  {TEMPLATE_FILES.map((t) => (
                    <Slot
                      key={t.key}
                      label={t.label}
                      accept={[...t.accept]}
                      file={formats[t.key] ? { path: formats[t.key]! } : undefined}
                      note="Optional. Without it, the template's own is used."
                      onUpload={async (file) => {
                        const u = await upload(file, [...t.accept]);
                        if (u) apply(attachFiles(record.id, [u], { variants: change(i, { formats: { ...formats, [t.key]: u.path } }) } as Partial<TemplateAsset>));
                      }}
                      onRemove={() => setFormats({ ...formats, [t.key]: undefined })}
                    />
                  ))}
                </ul>
                <label className="ed-sublabel" htmlFor={`${id}-v${i}-canva`}><span className="visually-hidden">{v.label}: </span>Canva link <span className="ed-optional">(optional)</span></label>
                <input
                  className="field"
                  id={`${id}-v${i}-canva`}
                  type="url"
                  inputMode="url"
                  placeholder="https://www.canva.com/design/..."
                  value={formats.canva ?? ""}
                  onChange={(e) => setFormats({ ...formats, canva: e.target.value || undefined })}
                />
                {formats.canva && canvaLinkWarning(formats.canva) && <p className="ed-warning" role="status">{canvaLinkWarning(formats.canva)}</p>}
                <span className="ed-variant-actions">
                  <button type="button" className="btn btn-text btn-sm" onClick={() => move(i, i - 1)} aria-disabled={i === 0 || undefined}>
                    Up<span className="visually-hidden">: move {v.label} up</span>
                  </button>
                  <button type="button" className="btn btn-text btn-sm" onClick={() => move(i, i + 1)} aria-disabled={i === variants.length - 1 || undefined}>
                    Down<span className="visually-hidden">: move {v.label} down</span>
                  </button>
                  <button type="button" className="btn btn-text btn-sm" onClick={() => apply(save(variants.filter((_, j) => j !== i)))}>
                    Remove<span className="visually-hidden"> {v.label}</span>
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {variants.length < MAX_TEMPLATE_VARIANTS && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => picker.current?.click()}>
          <Icon name="plus" /> Add a variant from its thumbnail
        </button>
      )}
      <input
        ref={picker}
        type="file"
        hidden
        accept={THUMB_ACCEPT.join(",")}
        aria-label="Add a variant from its thumbnail"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const u = await upload(file, THUMB_ACCEPT);
          if (!u) return;
          const label = cleanName(file.name);
          const variant = { id: uniqueId(label, new Set(variants.map((v) => v.id))), label, thumbnail: u.path };
          apply(attachFiles(record.id, [u], { variants: [...variants, variant] } as Partial<TemplateAsset>));
        }}
      />
    </Shell>
  );
}

function FontFilesField({ def, record, error, id, variant }: Sub & { record: FontAsset; variant: "static" | "variable" | "web" }) {
  const { apply, fileLabel } = useEditor();
  const picker = useRef<HTMLInputElement>(null);
  const upload = useUpload(record);
  const accept = variant === "web" ? [".woff2"] : EDITOR_MODULES.find((m) => m.id === "fonts")!.accept;
  const list = record.files[variant] ?? [];
  // An empty web list is left out, so fonts without web files keep their 0.2.1 shape.
  const save = (next: string[]) => ({ files: { ...record.files, [variant]: variant === "web" && !next.length ? undefined : next } });
  return (
    <Shell def={def} error={variant === "static" ? error : undefined} id={id} group>
      {list.length > 0 && (
        <ul className="ed-files" role="list">
          {list.map((p) => (
            <li key={p}>
              <span>{fileLabel(p)}</span>
              <button type="button" className="btn btn-text btn-sm" onClick={() => apply(updateRecord(record.id, save(list.filter((x) => x !== p))))}>
                Remove<span className="visually-hidden"> {fileLabel(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => picker.current?.click()}>
        {ADD_FONT_LABEL[variant]}
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        multiple={variant !== "variable"}
        accept={accept.join(",")}
        aria-label={def.label}
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          const uploads = (await Promise.all(files.map((f) => upload(f, accept)))).filter((u) => !!u);
          if (uploads.length) apply(attachFiles(record.id, uploads, save([...list, ...uploads.map((u) => u.path)])));
        }}
      />
    </Shell>
  );
}
