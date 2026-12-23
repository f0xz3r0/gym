// The game-asset pipeline: which steps exist, which model does each, and how a
// step's inputs come from earlier steps. Everything here is pure: it reads the
// document, the jobs and the assets, and never changes them.
import type { Asset, Job, Server, Task } from "../api/client";
import type { GameAsset, Kind, StepState } from "./api";

export type StepId =
  | "concept"
  | "cutout"
  | "views"
  | "imgparts"
  | "shape"
  | "detail"
  | "cleanup"
  | "gamemesh"
  | "paint"
  | "rebake"
  | "repair"
  | "normals"
  | "parts"
  | "regen"
  | "clean"
  | "reparts"
  | "rig"
  | "animrig"
  | "motionreader"
  | "motionvideo"
  | "motion"
  | "textmotion"
  | "mocap"
  | "animate";

export interface StepDef {
  id: StepId;
  title: string;
  /** One line: what this step does for you. */
  blurb: string;
  task: string;
  /** Model servers in order of preference; the first available is used. */
  servers: string[];
  optional: boolean;
  defaultOn: (kind: Kind) => boolean;
  produces: "image" | "mesh" | "video";
  /** For each input role, earlier steps to take it from, nearest first. */
  from: Record<string, StepId[]>;
  /** Settings that differ from the model's own defaults. */
  params?: Record<string, unknown>;
  /** How long it usually takes (from the verified barrel run). */
  typical: string;
  /** Uses a big model: runs one at a time with the other heavy steps. */
  heavy?: boolean;
  /** An input the user picks (from the library or an upload), not an earlier step: kept in the step's reference. */
  userInput?: { role: string; kind: "image" | "video"; label: string };
  /** Settings taken from the game asset itself (e.g. its name), before the user's own. */
  paramsFrom?: (doc: GameAsset) => Record<string, unknown>;
}

const always = () => true;
const never = () => false;
const MESH_CHAIN: StepId[] = ["normals", "repair", "rebake", "paint", "gamemesh", "cleanup", "detail", "shape"];
/** The bare geometry, before Game mesh and paint (owner 2026-12-21: "no texturing / painting until the model is in
 *  good shape"). */
const GEOMETRY: StepId[] = ["cleanup", "detail", "shape"];
/** The model in parts, before paint: Clean shapes, Regenerate parts or Split parts, newest first. */
const PARTS_CHAIN: StepId[] = ["clean", "regen", "parts"];
/** Asset class for the Rebake step's texture cap (plan/STANDARDS.md section 1), until assets carry their own (2c). */
const ASSET_CLASS: Record<Kind, string> = {
  prop: "small prop",
  mechanical: "hero prop or vehicle",
  character: "character or creature",
  creature: "character or creature",
};

/** The "Clay" picture style (pipeline/style-lock/clay.json): plain grey reference pictures, shape only. */
export const isClay = (doc: Pick<GameAsset, "profile">) => doc.profile === "clay";

/** The object as the picture steps name it; a clay asset's views and part redraws have to say clay too. */
export function pictureSubject(doc: Pick<GameAsset, "name" | "profile">): string {
  const name = doc.name.replace(/\s*[([][^)\]]*[)\]]/g, "").trim();
  return isClay(doc) && !/\bclay\b/i.test(name) ? `plain matte grey clay ${withoutColours(name) || "object"}, untextured` : doc.name;
}

const COLOURS =
  /\b(?:(?:dark|light|bright|pale|deep|vivid)[ -])?(?:red|orange|yellow|green|blue|indigo|violet|purple|pink|brown|black|white|beige|cream|gold|golden|silver|teal|turquoise|navy|olive|rusty|colou?rful|multicolou?red)\b(?! (?:studio )?background)(?:,? and (?=\w))?[ ]?/gi;

/** Colour words out: a "green bin" and "black wheels" came out green and black whatever the clay words said. */
export const withoutColours = (text: string) =>
  text.replace(COLOURS, "").replace(/ +([.,;])/g, "$1").replace(/ {2,}/g, " ").replace(/\bA(n?) (?=[a-z])/g, "A ").trim();

/** Descriptions written before 2026-12-23 ask for "minimal cast shadow"; clay wants none. */
const withoutShadow = (text: string) => text.replace(/\bminimal (?:cast )?shadow(s?)\b/gi, "no cast shadow$1");

/** A clay concept prompt: the object without its colours, then the clay words last, where the model minds them most
 * (the order of the grey dumpster's prompt, 2026-12-22). */
export function withClay(prompt: string, lock: StyleLock, subject = ""): string {
  let base = prompt.split(lock.prompt).join("").trim();
  if (subject && base.startsWith(subject)) base = base.slice(subject.length).trim();
  return [withoutShadow(withoutColours(`${subject} ${base}`)), lock.prompt].filter(Boolean).join(" ");
}

/** The short idea for the description writer; for clay without the colours and wear it would otherwise invent. */
export const writerIdea = (doc: Pick<GameAsset, "profile">, idea: string) =>
  isClay(doc) ? `${withoutColours(idea).replace(/\.?$/, ".")} Untextured matte grey clay, like a Blender model in the default grey material.` : idea;

export const STEPS: StepDef[] = [
  {
    id: "concept",
    title: "Concept image",
    blurb: "A clean reference picture of the object. Everything after this is built from it.",
    task: "text-to-image",
    servers: ["flux2-klein", "qwen-image", "sdxl-local"],
    optional: false,
    defaultOn: always,
    produces: "image",
    from: {},
    typical: "about 3 min (SDXL: under 1 min)",
    heavy: true,
  },
  {
    id: "cutout",
    title: "Cut out background",
    blurb: "Removes the background so the 3D model gets only the object.",
    task: "image-to-image",
    servers: ["birefnet"],
    optional: false,
    defaultOn: always,
    produces: "image",
    from: { image: ["concept"] },
    typical: "about 15 s",
  },
  {
    // owner 2026-12-21: Picture -> Views -> Parts, before any 3D. The views are named files in the asset's folder
    // (views/front.png ...) whatever made them; its own panel (ImageStages.tsx) holds the choices and the button.
    id: "views",
    title: "Views",
    blurb: "Front, back, left and right pictures of the object, each saved under its name. The 3D steps can build from them.",
    task: "image-views",
    servers: ["image-stages"],
    optional: true,
    defaultOn: always,
    produces: "image",
    from: { image: ["cutout"] },
    paramsFrom: (doc) => ({ asset_id: doc.id, subject: doc.kind === "character" || doc.kind === "creature" ? "character" : pictureSubject(doc) }),
    typical: "about 4 min (with quarter turns about 9 min; Qwen-Image: longer)",
    heavy: true,
  },
  {
    // owner 2026-12-21: mark the parts once on the front, carried to the other views; redraw only the picked ones
    id: "imgparts",
    title: "Parts",
    blurb: "Mark each part once on the front view with a few clicks; the Studio finds it on the other views. Then redraw only the parts you pick.",
    task: "image-parts-redraw",
    servers: ["image-stages"],
    optional: true,
    defaultOn: never,
    produces: "image",
    from: { image: ["views"] },
    paramsFrom: (doc) => ({ asset_id: doc.id, subject: pictureSubject(doc) }),
    typical: "about 40 s a part on each view",
    heavy: true,
  },
  {
    id: "shape",
    title: "3D shape",
    blurb: "Builds the 3D shape from the cut-out picture (no colours yet).",
    task: "image-to-3d",
    servers: ["trellis2-shape", "hunyuan3d21", "pixal3d", "pixal3d-views", "triposg", "spellcast3d"],
    optional: false,
    defaultOn: always,
    produces: "mesh",
    from: { image: ["cutout", "concept"] },
    // Pixal3D Views only (other models do not know "subject"): the turnaround prompt names the object; characters
    // and creatures keep 3b's character prompt
    // Spellcast3D (owner 2026-12-20) also cleans the mesh and bakes its maps: Game-ready mesh and Paint can be skipped
    // Pixal3D Views builds from the Views step's named files once that step has made them (2026-12-21)
    paramsFrom: (doc) => ({
      subject: doc.kind === "character" || doc.kind === "creature" ? "character" : doc.name,
      asset_id: doc.id,
      ...(doc.steps.views?.jobs?.length && doc.steps.views.include !== false ? { angles: "asset" } : {}),
    }),
    typical: "about 2 min",
    heavy: true,
  },
  {
    id: "detail",
    title: "Extra detail",
    blurb: "Rebuilds the surface finer with Hi3D. Worth it for hero assets; skip for quick props.",
    task: "3d-refine",
    // Spellcast3D (owner 2026-12-20): Direct3D-V3 refine by the picture, 1024 grid only; Hi3D stays the default
    servers: ["hi3d", "spellcast3d"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    from: { mesh: ["shape"], image: ["cutout", "concept"] },
    typical: "about 5 min",
    heavy: true,
  },
  {
    id: "cleanup",
    title: "Clean up",
    blurb: "Removes loose fragments (and optionally a ground slab) left by the 3D model.",
    task: "3d-cleanup",
    servers: ["mesh-cleanup"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    from: { mesh: ["detail", "shape"] },
    typical: "about 30 s",
  },
  {
    id: "parts",
    title: "Split parts",
    blurb:
      "Splits the shape into its parts (wheels, doors, lids, arms) with P3-SAM; each part becomes its own " +
      "node in Godot with its pivot at its centre and its own collision, so a wheel can turn. Runs before paint: the parts are painted together at the end.",
    task: "3d-parts",
    servers: ["parts"],
    optional: true,
    // owner, 2026-11-21 (B48): on for vehicles, an option for everything else
    defaultOn: (kind) => kind === "mechanical",
    produces: "mesh",
    // owner 2026-12-21: geometry first, paint last: splits the bare shape, before Game mesh and paint
    from: { mesh: GEOMETRY },
    typical: "about 1 min",
    heavy: true,
  },
  {
    id: "regen",
    title: "Regenerate parts",
    blurb:
      "Makes the Split parts pieces you pick again as new, whole models from the concept (FLUX.2-Klein picture, " +
      "TRELLIS.2 model) and fits them back in place: wheels as copies of ONE mesh, a cab from several pieces, " +
      "mirrored arms. Every other piece is kept. Pick the pieces and groups in the panel below.",
    task: "3d-regen-parts",
    servers: ["regen-parts"],
    optional: true,
    // owner, 2026-12-20 (B49, "hybrid"): off by default; switched on per asset
    defaultOn: never,
    produces: "mesh",
    from: { mesh: ["parts"], image: ["concept"] },
    paramsFrom: (doc) => ({ subject: doc.name }),
    typical: "about 5 min for 3 groups (wheels, cab, arm: TRELLIS.2 50-130 s each; a turn or snap change: under a minute)",
    heavy: true,
  },
  {
    id: "clean",
    title: "Clean shapes",
    blurb:
      "Rebuilds simple pieces as clean geometry: round ones (wheels, barrels, pipes) as exact circles, boxes as " +
      "boxes, and the flat areas of everything else made truly flat. Same-size wheels share one mesh. Works on " +
      "Split parts pieces or on a whole model. Look at the guesses and change any piece in the panel below.",
    task: "3d-clean-shapes",
    servers: ["clean-shapes"],
    optional: true,
    // owner, 2026-12-21: an option for all models; off until switched on
    defaultOn: never,
    produces: "mesh",
    from: { mesh: ["regen", "parts", ...GEOMETRY] },
    typical: "about 10 s",
  },
  {
    id: "gamemesh",
    title: "Game-ready mesh",
    blurb:
      "Rebuilds the mesh for games by its class: quads that bend for characters and creatures, a decimated mesh " +
      "within the triangle budget for props and kit parts (pipeline/profiles.json).",
    task: "3d-retopo",
    servers: ["game-mesh"],
    optional: true,
    defaultOn: always,
    produces: "mesh",
    // a split model (Split parts and after) is cut part by part, then joined for paint (parts_paint_blender.py)
    from: { mesh: [...PARTS_CHAIN, "cleanup", "detail", "shape"] },
    // prompt 2d: method "class" and faces 0 take the class default (best-quads or decimate to the budget)
    params: { method: "class", faces: 0 },
    paramsFrom: (doc) => ({ asset_class: doc.asset_class || "", profile: doc.profile || "", kind: doc.kind }),
    typical: "about 30 s",
  },
  {
    id: "paint",
    title: "Paint textures",
    blurb: "Paints colour and material textures onto the mesh, matching the concept image.",
    task: "3d-paint",
    // UltraTex (prompt 2b): far sharper, 2-8 min, non-commercial model; an option, Hunyuan-Paint stays the default
    servers: ["hunyuan-paint21", "trellis2-paint", "ultratex"],
    optional: false,
    defaultOn: always,
    produces: "mesh",
    from: { mesh: ["gamemesh", ...PARTS_CHAIN, "cleanup", "detail", "shape"], image: ["cutout", "concept"] },
    typical: "about 2 min",
    heavy: true,
  },
  {
    id: "rebake",
    title: "Clean UVs (rebake)",
    blurb:
      "Lays out a clean UV map on the game mesh (fewer, larger islands with a margin) and bakes the painted " +
      "textures onto it, so seams do not bleed or turn dark at a distance.",
    task: "3d-rebake",
    servers: ["game-mesh"],
    optional: true,
    // on by default (owner, 2026-11-17, prompt 2b); still switchable per asset
    defaultOn: always,
    produces: "mesh",
    from: { mesh: ["gamemesh", ...PARTS_CHAIN, "cleanup", "detail", "shape"], painted: ["paint"] },
    paramsFrom: (doc) => ({ asset_class: ASSET_CLASS[doc.kind] }),
    typical: "about 30 s (a 4096 texture: about 1 min)",
  },
  {
    id: "repair",
    title: "Repair texture",
    blurb:
      "Fix the painted texture by hand. Editor (in Settings): Blender + StableGen for AI repaints, or Substance " +
      "3D Painter for hand painting and smart materials on mesh maps baked from the detailed mesh, exported at " +
      "4K. Finish with \"Send back to Studio\" in the Studio panel; closing without sending changes nothing.",
    task: "3d-texture-repair",
    servers: ["texture-repair"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    // high: the detailed mesh, for Painter's baking (Blender ignores it)
    from: { mesh: ["rebake", "paint"], high: ["cleanup", "detail", "shape"] },
    typical: "as long as you work in it (Blender opens in about 20 s, Painter in about a minute)",
    heavy: true,
  },
  {
    id: "normals",
    title: "Bake fine detail",
    blurb: "Copies small surface detail from the detailed mesh into a normal map on the game mesh.",
    task: "3d-bake-normals",
    servers: ["game-mesh"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    from: { high: ["cleanup", "detail", "shape"], low: ["repair", "rebake", "paint"] },
    typical: "about 10 s",
  },
  {
    id: "reparts",
    title: "Back to parts",
    blurb:
      "The painted model goes back into its parts (from Split parts, Regenerate parts or Clean shapes): each part " +
      "keeps its paint, its own node and pivot for Godot, and copies such as wheels stay one shared mesh.",
    task: "3d-back-to-parts",
    servers: ["clean-shapes"],
    optional: true,
    // on whenever Split parts is (see included())
    defaultOn: (kind) => kind === "mechanical",
    produces: "mesh",
    from: { mesh: ["normals", "repair", "rebake", "paint"], parts: PARTS_CHAIN },
    typical: "about 10 s",
  },
  {
    id: "rig",
    title: "Skeleton (rig)",
    blurb:
      "Adds bones and skin weights so a prop or machine can move (doors, wheels, arms). Characters and creatures " +
      "use the Animation rig step instead.",
    task: "3d-to-rig",
    servers: ["skintokens", "unirig"],
    optional: true,
    defaultOn: (kind) => kind === "prop" || kind === "mechanical",
    produces: "mesh",
    from: { mesh: MESH_CHAIN },
    typical: "about 1 min",
  },
  {
    id: "animate",
    title: "Test animation",
    blurb:
      "Checks the Skeleton step's skin weights in Blender before you use the rig: a bend test, a turntable or a " +
      "moving part. (The Animation rig route has its own check: the Rig test poses tab.)",
    task: "rig-motion",
    servers: ["blender-animation"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    from: { rig: ["rig"] },
    params: { preset: "weight-check" },
    typical: "about 30 s",
  },
  {
    id: "animrig",
    title: "Animation rig (auto-rig)",
    blurb:
      "Animation pipeline v2.0, step 1: video2rig's auto-rig gives the model its own skeleton (UniRig, checked on " +
      "the mesh) and skin, in a relaxed start pose. Look at the skeleton and the test poses before the motion step.",
    task: "ai-video-rig",
    servers: ["video2rig"],
    optional: true,
    defaultOn: (kind) => kind === "creature" || kind === "character",
    produces: "mesh",
    from: { mesh: ["normals", "repair", "rebake", "paint", "gamemesh", "cleanup", "detail", "shape"] },
    paramsFrom: (doc) => ({ creature: doc.name }),
    typical: "about 3 min",
    heavy: true,
  },
  {
    id: "motionreader",
    title: "Motion reader",
    blurb:
      "Teaches a small network to find this rig's joints in a video (video2rig step 2b). Once per rig; " +
      "running it approves the rig. Skipped in seconds when this rig already has one.",
    task: "ai-video-reader",
    servers: ["video2rig"],
    optional: true,
    defaultOn: (kind) => kind === "creature" || kind === "character",
    produces: "mesh",
    from: { rig: ["animrig"] },
    typical: "about 20 min, once per rig",
    heavy: true,
  },
  {
    id: "motionvideo",
    title: "Motion video",
    blurb:
      "MiniMax-H3 films the rigged model doing the move, from the front and the side, and the two views are " +
      "checked against each other. Every run is a new take: pick the best one for Motion fit.",
    task: "ai-video-clip",
    servers: ["video2rig"],
    optional: true,
    defaultOn: (kind) => kind === "creature" || kind === "character",
    produces: "video",
    from: { rig: ["motionreader", "animrig"] },
    paramsFrom: (doc) => ({ creature: doc.name }),
    typical: "about 10 min",
    heavy: true,
  },
  {
    id: "motion",
    title: "Motion fit",
    blurb: "Fits the picked motion video to the rig and exports it as a looping, in-place game animation.",
    task: "ai-video-fit",
    servers: ["video2rig"],
    optional: true,
    defaultOn: (kind) => kind === "creature" || kind === "character",
    produces: "mesh",
    from: { rig: ["animrig"], video: ["motionvideo"] },
    typical: "about 2 min",
    heavy: true,
  },
  {
    id: "textmotion",
    title: "Motion from text (Kimodo)",
    blurb:
      "Type what the character does (\"walks forward continuously, arms swinging\"): NVIDIA Kimodo makes the " +
      "motion in seconds and it is put on this character's own rig, as a game loop. Humanoids only.",
    task: "ai-text-motion",
    servers: ["kimodo"],
    optional: true,
    defaultOn: (kind) => kind === "character",
    produces: "mesh",
    from: { rig: ["animrig"] },
    typical: "about 1 min (the first time a prompt is used: about 30 s more)",
    heavy: true,
  },
  {
    id: "mocap",
    title: "Motion from real video (MoCapAnything)",
    blurb:
      "Pick a video of a real person or animal doing the move: MoCapAnything reads the motion and puts it on " +
      "this character's rig. Best with one subject, the whole body in view, a steady camera.",
    task: "video-to-motion",
    servers: ["mocapanything"],
    optional: true,
    defaultOn: never,
    produces: "mesh",
    from: { rig: ["animrig"] },
    userInput: { role: "video", kind: "video", label: "Video of the move" },
    params: { output_format: "glb" },
    typical: "a few minutes",
    heavy: true,
  },
];

export const stepById = (id: string) => STEPS.find((step) => step.id === id);

/** Final result candidates for Godot, nearest the end first. */
// Send to Godot: the painted parts first ("reparts", owner 2026-12-21: parts are painted together after the geometry
// steps); then the painted whole model; then the unpainted parts and the bare shape.
export const FINAL_CHAIN: StepId[] = ["motion", "textmotion", "mocap", "animate", "rig", "animrig", "reparts",
  "normals", "repair", "rebake", "paint", "gamemesh", ...PARTS_CHAIN, "cleanup", "detail", "shape"];

export const KINDS: { id: Kind; label: string; hint: string; purpose: string }[] = [
  { id: "prop", label: "Prop", hint: "Barrels, rocks, furniture", purpose: "Object reference" },
  { id: "mechanical", label: "Mechanical", hint: "Vehicles, machines, doors", purpose: "Mechanical prop" },
  { id: "character", label: "Character", hint: "People, humanoids", purpose: "Humanoid for rigging" },
  { id: "creature", label: "Creature", hint: "Animals, monsters", purpose: "Creature for rigging" },
];

// ------------------------------------------------------------------ lookups

export interface World {
  doc: GameAsset;
  jobs: ReadonlyMap<string, Job>;
  asset: (id: string) => Asset | undefined;
  servers: Server[];
}

export const stepState = (doc: GameAsset, id: string): StepState => doc.steps[id] ?? {};

export function included(doc: GameAsset, step: StepDef): boolean {
  if (!step.optional) return true;
  // Back to parts follows Split parts unless set on its own
  if (step.id === "reparts" && stepState(doc, "reparts").include === undefined) {
    const parts = STEPS.find((item) => item.id === "parts");
    return parts ? included(doc, parts) : false;
  }
  return stepState(doc, step.id).include ?? step.defaultOn(doc.kind);
}

export const PENDING = new Set(["queued", "waiting_model", "running"]);

/** The servers able to run a step's task, recommended first. */
export function candidates(step: StepDef, servers: Server[]): { server: Server; task: Task }[] {
  return step.servers.flatMap((id) => {
    const server = servers.find((item) => item.id === id);
    const task = server?.tasks.find((item) => item.task === step.task);
    return server && task ? [{ server, task }] : [];
  });
}

/** Concept step: ask for a rig-ready pose. Default on for characters and creatures (they get animated). */
export function rigReady(doc: GameAsset): boolean {
  return stepState(doc, "concept").rigReady ?? (doc.kind === "character" || doc.kind === "creature");
}

/** What a rig-ready concept asks for, by kind (lessons of animation pipeline v2.0, 2026-11-12: the T-pose, empty-
 * handed worker rigged cleanly; a bag in the hand, arms against the chest and a shaggy coat did not). */
export function rigPose(kind: Kind): string {
  // the same pose and camera the prompt writer's rigging purposes ask for (asset_prompt_service.py PURPOSE)
  if (kind === "character")
    return (
      " Exact front view of the full body from head to feet, in a symmetrical neutral A-pose: arms held away from " +
      "the torso at about 45 degrees, hands open and empty, legs apart with clear gaps, feet level. Nothing held or " +
      "carried (no bag, no weapon, no tool), no cape or long loose cloth."
    );
  if (kind === "creature")
    return (
      " Strict side view of the whole animal from nose to tail, standing in a calm neutral pose on all its feet: " +
      "legs straight and clearly apart, front limbs held away from the chest, tail straight out behind. A smooth, " +
      "compact silhouette with a short or sleek coat: no long loose fur or strands, nothing hanging or held."
    );
  return "";
}

/** The asset's real size as a sentence for the concept prompt (2026-11-15: the description writer rewrote the idea
 * and dropped "Real size: ...", so the size is now added to the image prompt itself, after the writer). Image models
 * follow proportions better than metres, so both are given. Empty when no size is set. */
export function sizePrompt(doc: GameAsset): string {
  const [w = 0, h = 0, d = 0] = doc.godot.size ?? [];
  const parts = [w > 0 && `${w} m wide`, h > 0 && `${h} m tall`, d > 0 && `${d} m deep`].filter(Boolean);
  if (!parts.length) return "";
  let text = `Real size: ${parts.join(", ")}.`;
  if (w > 0 && h > 0) {
    const r = w / h;
    text +=
      Math.abs(r - 1) < 0.08
        ? " It is as wide as it is tall."
        : r > 1
          ? ` It is ${r.toFixed(1)} times as wide as it is tall.`
          : ` It is ${(1 / r).toFixed(1)} times as tall as it is wide.`;
  }
  const big = Math.max(w, h);
  if (d > 0 && big > 0 && d < big / 6) text += " It is thin and flat from front to back.";
  return text + " Draw it with exactly these proportions, the whole object in view.";
}

/** A prompt with any earlier "Real size: ..." sentences taken out (decimals such as 1.2 do not end a sentence). */
export const withoutSize = (text: string) =>
  text.replace(/Real size:.*?\.(?=\s|$)\s*(?:It is .*?\.(?=\s|$)\s*)*(?:Draw it with exactly these proportions.*?\.(?=\s|$)\s*)?/g, "").trim();

/** The 3D style lock of the asset's profile (pipeline/style-lock/<profile>.json via tools/style_lock.py, B37). */
export interface StyleLock {
  profile: string;
  /** suffix and palette words, added after the writer's description and the size sentence */
  prompt: string;
  /** added to the image model's negative prompt where the model takes one */
  negative: string;
  /** chosen reference concepts (asset ids); no concept model takes style references yet */
  references: string[];
}

/** The short subject sentence that leads a concept prompt: "A single fence panel." (B46). */
export const subjectSentence = (name: string) => (name.trim() ? `A single ${name.trim().toLowerCase()}.` : "");

/** A concept prompt as subject, style lock, description (once each, however often it is re-run). SDXL reads a long
 * prompt in 77-token chunks and weighs the first most (B46): the lock last came out photographic, the lock first lost
 * the object (planks filling the frame), so a short subject sentence goes before the lock. */
export function withStyleLock(prompt: string, lock?: StyleLock, subject = ""): string {
  if (!lock?.prompt || !prompt.trim()) return prompt;
  let base = prompt.split(lock.prompt).join("").trim();
  if (subject && base.startsWith(subject)) base = base.slice(subject.length).trim();
  return [subject, lock.prompt, base].filter(Boolean).join(" ");
}

/** A negative prompt with the style lock's terms added, each term once. */
export function negativeWithLock(negative: string, lock?: StyleLock): string {
  if (!lock?.negative) return negative;
  const terms = [...negative.split(","), ...lock.negative.split(",")].map((term) => term.trim()).filter(Boolean);
  const seen = new Set<string>();
  return terms.filter((term) => !seen.has(term.toLowerCase()) && seen.add(term.toLowerCase())).join(", ");
}

/** The concept step's reference picture (asset id), if one is set. */
export function conceptReference(doc: GameAsset): string | undefined {
  return stepState(doc, "concept").reference ?? undefined;
}

export type ReferenceMode = "as-is" | "pose" | "redraw";

/** How the concept step uses its reference picture (see StepState.referenceMode). */
export function referenceMode(doc: GameAsset): ReferenceMode {
  return stepState(doc, "concept").referenceMode ?? "pose";
}

/** True when the concept is the user's own picture, used as it is: nothing is generated. */
export function conceptAsIs(doc: GameAsset): boolean {
  return !!conceptReference(doc) && referenceMode(doc) === "as-is";
}

/** A step as it runs now: with a reference picture the concept is an image
 * edit (Qwen-Image, picture + description) instead of text-to-image. */
/** Shape servers only for some kinds. Empty since 2026-12-20: "Pixal3D Views" (several views -> Pixal3D multi-view)
 * was for characters and creatures (3b, owner 2026-11-21); the owner asked for multiple angles for any picture. */
export const CHARACTER_ONLY_SERVERS: string[] = [];

export function effective(world: World, step: StepDef): StepDef {
  if (step.id === "shape" && world.doc.kind !== "character" && world.doc.kind !== "creature" && CHARACTER_ONLY_SERVERS.length)
    return { ...step, servers: step.servers.filter((id) => !CHARACTER_ONLY_SERVERS.includes(id)) };
  if (step.id !== "concept" || !conceptReference(world.doc)) return step;
  return { ...step, task: "image-to-image", servers: ["qwen-image"] };
}

export function chosen(world: World, step: StepDef) {
  const options = candidates(effective(world, step), world.servers);
  const wanted = stepState(world.doc, step.id).server;
  return options.find((option) => option.server.id === wanted) ?? options[0];
}

/** Jobs of a step, newest first. */
export function stepJobs(world: World, step: StepDef): Job[] {
  return (stepState(world.doc, step.id).jobs ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job): job is Job => job !== undefined)
    .reverse();
}

export interface Result {
  asset: Asset;
  /** The job that made it; undefined for a result added by hand. */
  job?: Job;
}

/** Live results of a step, newest first. Deleted assets are left out. */
export function results(world: World, step: StepDef): Result[] {
  const made: Result[] = stepJobs(world, step)
    .filter((job) => job.status === "succeeded")
    .flatMap((job) =>
      job.outputs.flatMap((id) => {
        const asset = world.asset(id);
        // a video output of a mesh step (the motion step before it was split into reader, video and fit) is not one of its results
        if (asset && step.produces === "mesh" && asset.mime.startsWith("video/")) return [];
        return asset && !asset.deleted_at ? [{ asset, job }] : [];
      }),
    );
  const added: Result[] = [...(stepState(world.doc, step.id).extra ?? [])]
    .reverse()
    .flatMap((id) => {
      const asset = world.asset(id);
      return asset && !asset.deleted_at ? [{ asset }] : [];
    });
  // Newest first across both lists, by asset id (time-ordered).
  return [...made, ...added].sort((a, b) => (a.asset.id < b.asset.id ? 1 : -1));
}

/** The result that feeds the next step: the one picked, else the newest. When a pick is stored but not loaded yet,
 * nothing (not the newest: that would feed, and protect, the wrong result). The newest stands in only when the pick
 * is known to be gone (deleted) or known not to be a result of this step (every job of the step is loaded). */
export function picked(world: World, step: StepDef): Result | undefined {
  const list = results(world, step);
  const state = stepState(world.doc, step.id);
  const pick = state.pick;
  if (!pick) return list[0];
  const found = list.find((item) => item.asset.id === pick);
  if (found) return found;
  const asset = world.asset(pick);
  const jobsLoaded = (state.jobs ?? []).every((id) => world.jobs.has(id));
  return asset && (asset.deleted_at || jobsLoaded) ? list[0] : undefined;
}

// ------------------------------------------------------------------ imported results (prompt x1, 2026-11-21)

/** A step's place in the pipeline (STEPS order). */
const position = (id: string) => STEPS.findIndex((step) => step.id === id);

/** The latest step (pipeline order) whose picked result was added by hand: a model or picture made outside the
 * pipeline (an upload, a Library pick, Build in Blender, Send to Studio from Blender). Undefined when none. */
export function importAnchor(world: World): StepDef | undefined {
  let anchor: StepDef | undefined;
  for (const step of STEPS) {
    if (!included(world.doc, step)) continue;
    const result = picked(world, step);
    if (result && !result.job) anchor = step;
  }
  return anchor;
}

/** True for an included step before the import anchor that has no result of its own and nothing running: it is not
 * needed, because a later step already has a result brought in from outside. It can still be run by hand. */
export function skippedFor(world: World, step: StepDef, anchor = importAnchor(world)): boolean {
  if (!anchor || anchor.id === step.id) return false;
  if (position(step.id) >= position(anchor.id)) return false;
  if (!included(world.doc, step) || picked(world, step)) return false;
  return !stepJobs(world, step).some((job) => PENDING.has(job.status));
}

/** Which earlier step feeds each input role (included steps only). Steps skipped for an import are passed over;
 * when every step a role could come from is skipped, the imported result itself feeds it, if it is the same kind
 * (a mesh role takes an imported mesh: a textured model imported at Paint is also the Clean UVs step's mesh). */
export function sources(world: World, step: StepDef): Record<string, StepDef | undefined> {
  const anchor = importAnchor(world);
  return Object.fromEntries(
    Object.entries(step.from).map(([role, ids]) => {
      const steps = ids.map(stepById).filter((source): source is StepDef => !!source);
      const found = steps.find((source) => included(world.doc, source) && !skippedFor(world, source, anchor));
      if (found) return [role, found];
      const fallback =
        anchor &&
        anchor.id !== step.id &&
        position(anchor.id) < position(step.id) &&
        steps.some((source) => skippedFor(world, source, anchor)) &&
        steps[0]?.produces === anchor.produces
          ? anchor
          : undefined;
      return [role, fallback];
    }),
  );
}

/** Pixal3D Views building from the owner's own pictures (one per view, or one picture with all the views): the
 * cut-out is not used, so the step does not wait for it (2026-12-21). */
function ownViewsOnly(world: World, step: StepDef): boolean {
  const angles = stepState(world.doc, step.id).params?.angles;
  // the Views step with your own pictures does not need the cut-out either (2026-12-21)
  if (step.id === "views") return angles === "mine" || angles === "split";
  if (chosen(world, step)?.server.id !== "pixal3d-views") return false;
  return angles === "mine" || angles === "split" || angles === "asset";
}

/** The input assets for running a step now, or the step still missing one. */
export function inputsNow(
  world: World,
  step: StepDef,
): { inputs: Record<string, string> } | { missing: StepDef | null } {
  const inputs: Record<string, string> = {};
  const ownViews = ownViewsOnly(world, step);
  for (const [role, source] of Object.entries(sources(world, step))) {
    if (ownViews && role === "image") continue;
    if (!source) return { missing: null };
    const result = picked(world, source);
    if (!result) return { missing: source };
    inputs[role] = result.asset.id;
  }
  if (step.userInput) {
    const chosen = stepState(world.doc, step.id).reference;
    if (!chosen) return { missing: null };
    inputs[step.userInput.role] = chosen;
  }
  return { inputs };
}

/** True when the picked result was made from different inputs than the
 * earlier steps now provide (an earlier pick changed or was redone). */
export function isStale(world: World, step: StepDef): boolean {
  const result = picked(world, step);
  if (!result?.job) return false;
  // A concept made from a reference is out of date when the reference changes.
  if (step.id === "concept") return (result.job.inputs.image ?? undefined) !== conceptReference(world.doc);
  const now = inputsNow(world, step);
  if (!("inputs" in now)) return false;
  const job = result.job;
  // a role the job did not have (a step that gained an input, e.g. Motion fit's video) is not a change
  return Object.entries(now.inputs).some(
    ([role, id]) => role in (job.inputs ?? {}) || role in (job.dependencies ?? {}) ? usedInput(world, job, role) !== id : false,
  );
}

/** The asset a job used for an input role. A job queued as part of a chain
 * names the earlier job's output (dependencies) rather than an asset id. */
function usedInput(world: World, job: Job, role: string): string | undefined {
  const direct = job.inputs[role];
  if (direct) return direct;
  const dep = job.dependencies?.[role];
  if (!dep) return undefined;
  return world.jobs.get(dep.job_id)?.outputs[dep.output_index ?? 0];
}

export type Status = "off" | "skipped" | "running" | "failed" | "stale" | "done" | "ready" | "blocked" | "nomodel";

export function status(world: World, step: StepDef): Status {
  if (!included(world.doc, step)) return "off";
  if (skippedFor(world, step)) return "skipped";
  const jobs = stepJobs(world, step);
  if (jobs.some((job) => PENDING.has(job.status))) return "running";
  const result = picked(world, step);
  if (result) return isStale(world, step) ? "stale" : "done";
  if (!chosen(world, step)) return "nomodel";
  if (jobs[0]?.status === "failed") return "failed";
  if (step.id === "concept") return "ready";
  return "inputs" in inputsNow(world, step) ? "ready" : "blocked";
}

/** The final model to send to Godot. */
export function finalResult(world: World): { step: StepDef; result: Result } | undefined {
  return sendable(world)[0];
}

const MOTION_STEPS: StepId[] = ["motion", "textmotion", "mocap"];

/** What Send to Godot can send, best first: every motion result (newest first: the one made last is the one you
 * want), then the newest model of the rest of the chain. */
export function sendable(world: World): { step: StepDef; result: Result }[] {
  const out: { step: StepDef; result: Result }[] = [];
  for (const id of FINAL_CHAIN) {
    const step = stepById(id);
    if (!step || !included(world.doc, step)) continue;
    const result = picked(world, step);
    if (result) out.push({ step, result });
  }
  const motions = out.filter((item) => MOTION_STEPS.includes(item.step.id));
  motions.sort((a, b) => (a.result.asset.id < b.result.asset.id ? 1 : -1));
  const rest = out.filter((item) => !MOTION_STEPS.includes(item.step.id)).slice(0, 1);
  return [...motions, ...rest];
}

/** A picture to represent the game asset: the cut-out, else the concept. */
export function coverImage(world: World): Asset | undefined {
  for (const id of ["cutout", "concept"] as const) {
    const step = stepById(id);
    const result = step && picked(world, step);
    if (result) return result.asset;
  }
  return undefined;
}

/** Settings for a step: model defaults, our overrides, then the user's. */
export function paramsFor(world: World, step: StepDef, task: Task): Record<string, unknown> {
  const schema = task.params_schema as { properties?: Record<string, { default?: unknown }> };
  const defaults = Object.fromEntries(
    Object.entries(schema.properties ?? {}).map(([name, prop]) => [name, prop.default]),
  );
  // Only names this model knows: switching models must not send foreign settings.
  const known = (values: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(values).filter(([name]) => name in defaults));
  return {
    ...defaults,
    ...known(step.params ?? {}),
    ...known(step.paramsFrom?.(world.doc) ?? {}),
    ...known(stepState(world.doc, step.id).params ?? {}),
  };
}

export function kindPurpose(kind: Kind) {
  return KINDS.find((item) => item.id === kind)?.purpose ?? "Object reference";
}
