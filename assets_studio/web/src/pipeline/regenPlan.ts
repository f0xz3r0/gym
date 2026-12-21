// Regenerate parts' plan in the page (B49): types and rules without the page (tested in node).
import type { Angles, MyImage, View } from "./views";

export const REGEN_SERVER = "regen-parts";
export const TURNS = [0, 90, 180, 270];

export interface RegenGroup {
  name: string;
  what: string;
  parts: number[];
  mode: "repeat" | "merge";
  mirror?: boolean;
  twin?: number[];
  both_sides?: boolean;
  round?: boolean;
  fit?: "auto" | "uniform" | "box";
  turn?: [number, number, number] | null;
  flip?: boolean;
  picture?: "klein" | "qwen";
  seed?: number;
  colour?: boolean;
  /** Your own pictures (2026-12-20): the first is the group's picture instead of a drawing. */
  images?: MyImage[];
  angles?: Angles;
  drop?: View[];
  sheet_model?: "klein" | "qwen";
  sheet_seed?: number;
}

export interface RegenPlan {
  groups: RegenGroup[];
}

/** Same as regen_parts_plan.key_of (the service names a group's pictures by it). */
export function groupKeys(groups: RegenGroup[]): string[] {
  const keys: string[] = [];
  groups.forEach((group, index) => {
    let key =
      (group.name || `Group ${index + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) ||
      "group";
    while (keys.includes(key)) key += "-2";
    keys.push(key);
  });
  return keys;
}

export function readPlan(text: unknown): RegenPlan {
  try {
    const data = (typeof text === "string" ? JSON.parse(text) : text) as { groups?: unknown } | null | undefined;
    if (data && Array.isArray(data.groups)) return { groups: data.groups as RegenGroup[] };
  } catch {
    // an unreadable plan starts empty
  }
  return { groups: [] };
}

/** "11, 12 14" -> [11, 12, 14]; "part-03" works too. */
export function parseParts(text: string): number[] {
  return [...new Set((text.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0))];
}

