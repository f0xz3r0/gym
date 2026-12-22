// The five stages the steps are grouped in on the asset page (rail, colours, the Next step bar). A step not named
// here goes by what it makes, so a new step still shows up.
import type { GameAsset } from "./api";
import { included, status, STEPS, type StepDef } from "./steps";
import type { worldOf } from "./state";

export interface Stage {
  id: string;
  name: string;
  /** CSS colour variable of the stage. */
  color: string;
  steps: StepDef[];
}

const PLAN: { id: string; name: string; ids: string[] }[] = [
  { id: "picture", name: "Picture", ids: ["concept", "cutout", "views", "imgparts"] },
  { id: "shape", name: "Shape", ids: ["shape", "detail", "cleanup", "parts", "regen", "clean", "gamemesh"] },
  { id: "surface", name: "Surface", ids: ["paint", "rebake", "repair", "normals", "reparts"] },
  { id: "motion", name: "Rig and motion", ids: ["rig", "animate", "animrig", "motionreader", "motionvideo", "motion", "textmotion", "mocap"] },
  { id: "godot", name: "Godot", ids: [] },
];

function fallback(step: StepDef) {
  return step.produces === "image" ? "picture" : step.produces === "video" ? "motion" : "shape";
}

export const STAGES: Stage[] = PLAN.map((plan) => ({
  id: plan.id,
  name: plan.name,
  color: `var(--stage-${plan.id})`,
  steps: STEPS.filter((step) => (PLAN.find((item) => item.ids.includes(step.id))?.id ?? fallback(step)) === plan.id),
}));

export function stageOf(stepId: string): Stage {
  const found = STAGES.find((stage) => (stepId === "godot" ? stage.id === "godot" : stage.steps.some((step) => step.id === stepId)));
  return found ?? { id: "shape", name: "Shape", color: "var(--stage-shape)", steps: [] };
}

type World = ReturnType<typeof worldOf>;

/** The step to do next: the first included one that can run and has no up-to-date result. */
export function nextStep(doc: GameAsset, world: World, shown: StepDef[]): StepDef | "godot" | null {
  let running = false;
  for (const step of shown) {
    if (!included(doc, step)) continue;
    const state = status(world, step);
    if (state === "running") running = true;
    if (state === "ready" || state === "stale" || state === "failed") return step;
  }
  if (running) return null;
  return "godot";
}
