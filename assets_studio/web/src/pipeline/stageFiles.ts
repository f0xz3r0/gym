// The image stages of an asset (owner's flow, 2026-12-21): Picture -> Views -> Parts. Types, the routes of
// image_stages_api.py, and the pure rules of the two panels (tested in node: tests/stages.test.ts). The panels are
// ImageStages.tsx. Every view and part is a named file in the asset's folder (views/front.png, parts/cab/mask-front.png).

export const BASIC_VIEWS = ["front", "back", "left", "right"] as const;
export const QUARTER_VIEWS = ["front-left", "front-right", "back-left", "back-right"] as const;
export const ALL_VIEWS = [...BASIC_VIEWS, ...QUARTER_VIEWS] as const;
export type ViewName = (typeof ALL_VIEWS)[number];
/** A walk round the object: the order views are shown in (image_stages.SHOW_ORDER). */
export const SHOW_ORDER: ViewName[] = ["front", "front-left", "left", "back-left", "back", "back-right", "right", "front-right"];
export const STAGES_SERVER = "image-stages";

export const VIEW_LABEL: Record<ViewName, string> = {
  front: "Front",
  back: "Back",
  left: "Left side",
  right: "Right side",
  "front-left": "Front-left",
  "front-right": "Front-right",
  "back-left": "Back-left",
  "back-right": "Back-right",
};

export interface ViewFile {
  view: ViewName;
  file: string;
  mtime: number;
  kept: boolean;
  redrawn: boolean;
  source?: string;
  model?: string;
  seed?: number;
}

export type Choice = "keep" | "redraw" | "same" | "mirror";
/** A click: x, y in the view's pixels, true = this part, false = not this part. */
export type Point = [number, number, boolean];

export interface Part {
  name: string;
  key: string;
  color: string;
  choice: Choice;
  /** "same" / "mirror": the key of the part it copies */
  of: string;
  /** what to change, for "Redraw it" */
  prompt: string;
  points: Partial<Record<ViewName, Point[]>>;
  /** per view: marked | carried | fixed | none */
  outlines: Partial<Record<ViewName, string>>;
  seed?: number | null;
  /** renamed on the page: the key it had, so its folder moves (image_stages.save_parts) */
  was?: string;
  /** per view: file times (null = no file) of the outline, the (redrawn) part and the part before its redraw */
  files?: Partial<Record<ViewName, { mask: number | null; part: number | null; before: number | null }>>;
}

export interface PartsDoc {
  parts: Part[];
  source_view: ViewName;
  stale_views: ViewName[];
}

export interface Stages {
  folder: string;
  views: { views: ViewFile[]; kept: ViewName[]; changed?: number | null };
  parts: PartsDoc;
}

export const CHOICES: { id: Choice; label: string; hint: string }[] = [
  { id: "keep", label: "Keep as it is", hint: "Left as it is in the pictures." },
  { id: "redraw", label: "Redraw it", hint: "Drawn again by FLUX.2-Klein; everything around it stays." },
  { id: "same", label: "Same as…", hint: "A repeat of another part (four wheels): it takes that part's look." },
  { id: "mirror", label: "Mirror of…", hint: "The other side's part, flipped (left and right lights)." },
];

/** The part colours (image_stages.COLOURS): far apart, readable on most objects. */
export const COLOURS = ["#2e86de", "#20bf6b", "#8854d0", "#f7b731", "#eb3b5a", "#0fb9b1", "#fa8231", "#4b6584", "#e4572e", "#a5b1c2"];

export const slug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "part";

/** A new part: the next free "part N" name and an unused colour. */
export function newPart(parts: Part[]): Part {
  const used = new Set(parts.map((part) => part.key));
  let n = parts.length + 1;
  while (used.has(slug(`part ${n}`))) n++;
  const colours = new Set(parts.map((part) => part.color));
  const color = COLOURS.find((c) => !colours.has(c)) ?? COLOURS[parts.length % COLOURS.length]!;
  const name = `part ${n}`;
  return { name, key: slug(name), color, choice: "keep", of: "", prompt: "", points: {}, outlines: {} };
}

/** Add a click to one view of a part (a click on an existing point of the same kind removes it: an easy undo). */
export function withPoint(part: Part, view: ViewName, point: Point, near = 6): Part {
  const list = part.points[view] ?? [];
  const hit = list.findIndex((p) => Math.hypot(p[0] - point[0], p[1] - point[1]) <= near);
  const next = hit >= 0 ? list.filter((_, i) => i !== hit) : [...list, point];
  return { ...part, points: { ...part.points, [view]: next } };
}

/** Rename a part: a new key follows the name; copies that point at it follow too. */
export function renamed(parts: Part[], index: number, name: string): Part[] {
  const old = parts[index]!;
  const key = slug(name);
  return parts.map((part, i) =>
    i === index ? { ...part, name, key, was: old.was ?? old.key } : part.of === old.key ? { ...part, of: key } : part,
  );
}

/** What is wrong with the parts list, in plain words (image_stages.check_parts says the same), or null. */
export function partsProblem(parts: Part[]): string | null {
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part.name.trim()) return "Every part needs a name.";
    if (seen.has(part.key)) return `Two parts are called "${part.name}": give each part its own name.`;
    seen.add(part.key);
  }
  for (const part of parts) {
    if (part.choice !== "same" && part.choice !== "mirror") continue;
    const source = parts.find((p) => p.key === part.of);
    if (!source || source.key === part.key) return `Pick which part "${part.name}" is ${part.choice === "same" ? "the same as" : "a mirror of"}.`;
    if (source.choice === "same" || source.choice === "mirror")
      return `"${part.name}" copies "${source.name}", which is itself a copy: copy the first one.`;
  }
  return null;
}

/** Parts that copies can point at (not copies themselves, not the part itself). */
export const copyTargets = (parts: Part[], part: Part) =>
  parts.filter((p) => p.key !== part.key && p.choice !== "same" && p.choice !== "mirror");

/** A part's state on a view, in words for the thumbnails. */
export function outlineWord(part: Part, view: ViewName, source: ViewName): string {
  if (view === source) return part.files?.[view]?.mask ? "marked" : "not marked yet";
  const state = part.outlines[view];
  if (state === "fixed") return "fixed by you";
  if (state === "carried") return part.files?.[view]?.mask ? "found" : "not seen";
  if (state === "none") return "not seen from here";
  return part.files?.[view]?.mask ? "found" : "not carried yet";
}

/** The front's marked parts are not on the other views yet (or the views changed since). */
export function needsCarry(doc: PartsDoc, views: ViewName[]): boolean {
  const marked = doc.parts.filter((part) => part.files?.[doc.source_view]?.mask);
  if (!marked.length) return false;
  if (doc.stale_views?.length) return true;
  return marked.some((part) => views.some((view) => view !== doc.source_view && !part.outlines[view]));
}

export const redrawable = (doc: PartsDoc) => doc.parts.filter((part) => part.choice === "redraw");

/** The main button of the Views step, by what is chosen (owner: "Generate front, back, left and right views"). */
export function viewsButton(angles: string, quarter: boolean, have: boolean): string {
  if (angles === "mine") return "Use my pictures as the views";
  if (angles === "split") return "Cut into views";
  const what = quarter ? "front, back, side and quarter-turn views" : "front, back, left and right views";
  return have ? `Generate new ${what}` : `Generate ${what}`;
}

/** The file URL of a stage file, with its time so a changed file is fetched again. */
export const fileUrl = (assetId: string, path: string, mtime?: number | null) =>
  `/api/pipeline/assets/${assetId}/stages/file/${path}${mtime ? `?v=${mtime}` : ""}`;

// ------------------------------------------------------------------ routes (image_stages_api.py)

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "Content-Type": "application/json" };
  }
  const response = await fetch(path, init);
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const detail = ((await response.json()) as { detail?: unknown }).detail;
      if (typeof detail === "string") message = detail;
    } catch {
      // not JSON: keep the status line
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

const base = (id: string) => `/api/pipeline/assets/${id}/stages`;

export const stagesApi = {
  get: (id: string) => call<Stages>("GET", base(id)),
  saveParts: (id: string, doc: PartsDoc) => call<Stages>("PUT", `${base(id)}/parts`, doc),
  kept: (id: string, kept: string[]) => call<Stages>("PUT", `${base(id)}/kept`, { kept }),
  outline: (id: string, body: { view: string; part: string; points: Point[]; use_box?: boolean }) =>
    call<Stages & { outline: { pixels: number; score: number | null; seconds?: number; load_s?: number } }>(
      "POST",
      `${base(id)}/outline`,
      { ...body, points: body.points.map(([x, y, positive]) => [x, y, positive ? 1 : 0]) },
    ),
  putBack: (id: string, part: string) => call<Stages>("POST", `${base(id)}/put-back`, { part }),
  reveal: (id: string) => call<{ shown: boolean }>("POST", `${base(id)}/reveal`),
};
