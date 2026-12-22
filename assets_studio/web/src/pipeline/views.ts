// Your own picture and multiple angles (owner, 2026-12-20): the choice's types and rules, without the page (tested in
// node). The chooser itself is ViewsChooser.tsx.

export const VIEWS = ["front", "left", "back", "right"] as const;
export type View = (typeof VIEWS)[number];
/** split: one picture of yours that shows several views, cut into them (owner, 2026-12-21; Shape step only). */
export type Angles = "one" | "mine" | "sheet" | "split" | "asset";
export type Layout = "auto" | "grid" | "row";

/** One picture with several views: its library id, how the views are laid out, and the view in each panel (reading
 * order; "" leaves a panel out). */
export interface SplitChoice {
  image: string;
  layout: Layout;
  order: (View | "")[];
}

export const SPLIT_ORDER: View[] = ["front", "back", "left", "right"];
export const VIEWS_SERVER = "pixal3d-views";

export interface MyImage {
  asset: string;
  view: View | null;
}

export interface AngleChoice {
  images: MyImage[];
  angles: Angles;
  drop: View[];
  sheet_model: "klein" | "qwen";
  sheet_seed: number;
  split?: SplitChoice | undefined;
}

/** The views a model gets, as the server decides (views_source.chosen): the owner's drops, else the automatic ones. */
export function keptViews(all: string[], drop: string[], autoKept: string[]): string[] {
  return drop.length ? all.filter((view) => !drop.includes(view)) : autoKept;
}

/** What is wrong with the choice, in plain words, or null when it can run. */
export function choiceProblem(choice: AngleChoice): string | null {
  if (choice.angles === "split") {
    if (!choice.split?.image) return "Pick the picture that shows the views.";
    const named = choice.split.order.filter(Boolean);
    if (named.length < 2) return "Name at least two of the views.";
    if (new Set(named).size !== named.length) return "Two parts of the picture have the same view.";
  }
  if (choice.angles === "mine") {
    const views = choice.images.map((image) => image.view);
    if (choice.images.length < 2) return "Add two or more of your pictures, each with its view.";
    if (views.includes(null)) return "Say which view each picture shows (front, left, back or right).";
    if (new Set(views).size !== views.length) return "Two pictures have the same view.";
  }
  return null;
}

/** The Shape step's params <-> a choice ("views" is JSON {view: id}, "drop" a list of names). */
export function shapeChoice(params: Record<string, unknown>): AngleChoice {
  let images: MyImage[] = [];
  try {
    const views = JSON.parse(String(params.views || "{}")) as Record<string, string>;
    images = Object.entries(views).map(([view, asset]) => ({ asset, view: view as View }));
  } catch {
    images = [];
  }
  return {
    images,
    angles: params.angles === "mine" || params.angles === "split" || params.angles === "asset" ? params.angles : "sheet",
    split: {
      image: typeof params.split_image === "string" ? params.split_image : "",
      layout: params.split_layout === "grid" || params.split_layout === "row" ? params.split_layout : "auto",
      order: ((typeof params.split_order === "string" ? params.split_order : SPLIT_ORDER.join(",")).split(",").map((v) => v.trim()) as (View | "")[])
        .slice(0, 4)
        .map((v) => ((VIEWS as readonly string[]).includes(v) ? v : "")),
    },
    drop: String(params.drop ?? "")
      .split(/[\s,]+/)
      .filter((v): v is View => (VIEWS as readonly string[]).includes(v)),
    sheet_model: params.sheet_model === "klein" ? "klein" : "qwen",
    sheet_seed: Number(params.sheet_seed ?? 7),
  };
}

export function shapeParams(choice: AngleChoice): Record<string, unknown> {
  const views: Record<string, string> = {};
  for (const image of choice.images) if (image.view) views[image.view] = image.asset;
  return {
    angles: choice.angles === "mine" || choice.angles === "split" || choice.angles === "asset" ? choice.angles : "sheet",
    split_image: choice.split?.image ?? "",
    split_layout: choice.split?.layout ?? "auto",
    split_order: (choice.split?.order ?? SPLIT_ORDER).join(","),
    views: Object.keys(views).length ? JSON.stringify(views) : "",
    drop: choice.drop.join(","),
    sheet_model: choice.sheet_model,
    sheet_seed: choice.sheet_seed,
  };
}

/** A Regenerate parts group's picture and angle settings with their defaults (regen_parts_plan.angles_of). */
export function angleChoice(group: Partial<AngleChoice> & { images?: MyImage[] }): AngleChoice {
  return {
    images: group.images ?? [],
    angles: group.angles ?? "one",
    drop: group.drop ?? [],
    sheet_model: group.sheet_model ?? "klein",
    sheet_seed: group.sheet_seed ?? 7,
  };
}

/** True when a picture job's output shows this group as it is set now (the same seed, angles and pictures). */
export function pictureMatches(
  meta: Record<string, unknown>,
  key: string,
  group: Partial<AngleChoice> & { seed?: number },
): boolean {
  const choice = angleChoice(group);
  if (meta.group !== key || meta.seed !== (group.seed ?? 101)) return false;
  if ((meta.angles ?? "one") !== choice.angles) return false;
  if (choice.angles === "sheet" && (meta.sheet_seed !== choice.sheet_seed || meta.sheet_model !== choice.sheet_model))
    return false;
  if (choice.angles === "one") {
    const first = choice.images.find((image) => image.view === "front") ?? choice.images[0];
    return (meta.asset ?? null) === (first?.asset ?? null);
  }
  return true;
}
