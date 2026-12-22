// Plain-language names and explanations for model settings, shown on the step settings. The model's own schema
// stays the source of what a setting is (its range, its default); this only says what it does and what moving it
// costs. A key is "server:setting" for one model, or "setting" for every model that has a setting of that name. A
// setting with no entry shows its schema text, so a new model works without one.

export interface Explain {
  /** Short name, a few words. */
  label?: string;
  /** What it does, in a sentence or two. */
  help?: string;
  /** What the low and the high end of a slider give. */
  lo?: string;
  hi?: string;
  /** A rarely used setting, shown under "More settings". */
  more?: boolean;
  /** Set somewhere else on the page (a panel, the header): not shown with the settings, so it is never shown twice. */
  hidden?: boolean;
  /** Plain names for the choices of a list setting, by value. */
  options?: Record<string, string>;
}

const QUALITY: Explain = { label: "Quality passes", help: "How many times the model refines its result. More passes: cleaner, but slower. Past the default the gain is usually small.", lo: "faster", hi: "cleaner" };
const FACES: Explain = { label: "Triangle budget", help: "How many triangles the result keeps. The Game-ready mesh step reduces it later, so more here only means a sharper starting point and a bigger file.", lo: "lighter", hi: "more detail" };
const BG: Explain = { label: "Remove background again", help: "Cuts the background out first, unless the picture is already transparent. Leave it on.", more: true };
const FORMAT: Explain = { label: "File type", help: "GLB plays in the Studio viewer and opens in Blender. FBX is for Blender and game engines.", more: true };
const SHAPE_RES: Explain = { label: "Shape detail", help: "How fine the 3D grid is. 1536 catches thin parts like claws, handles and antennae, but uses more memory and time.", options: { "512": "512 · rough", "1024": "1024 · standard", "1536": "1536 · finer, slower" } };
const MAP_SIZE: Explain = { label: "Baked map size", help: "Size of the colour picture wrapped on the shape, in pixels. Paint textures usually replaces it.", more: true, options: { "1024": "1024 px", "2048": "2048 px", "4096": "4096 px · sharper, bigger file" } };
const ROOT: Explain = { label: "Travel", help: "In place: stays on the spot facing forward (game loops). Stationary: keeps turns but no travel. World: keeps the whole path." };

export const EXPLAIN: Record<string, Explain> = {
  // ---- pictures
  steps: QUALITY,
  guidance: { label: "Follow the description", help: "How strictly the picture sticks to your words. Too high looks harsh and overcooked.", lo: "looser, more natural", hi: "stricter" },
  negative_prompt: { label: "Keep out of the picture", help: "Things the model should avoid drawing, separated by commas.", more: true },
  resolution: { label: "Picture size", help: "Square suits most objects; wide for vehicles, tall for standing characters. The bigger sizes take longer." },
  size: { label: "Picture size", help: "1K or 2K, in the source picture's proportions." },
  transparent: { label: "Transparent background", help: "Draws the object on no background, so Cut out has less to do.", more: true },
  asset_reference: { label: "Plain game-asset look", help: "Asks for one isolated object with simple matte styling, which the 3D models read best." },
  "asset-prompt-agent:purpose": { label: "Written for", help: "What the description prepares the picture for: a plain object, a body to rig, or a machine." },
  "birefnet:variant": { label: "Cut-out model", help: "dynamic: any size up to 2304 px (best default). general: 1024 px. hr: 2048 px. The matting ones keep soft edges such as hair and fur." },
  refine_foreground: { label: "Clean the edge colours", help: "Removes the old background's tint from the outline." },
  largest_only: { label: "Keep only the biggest object", help: "Drops separate bits such as a logo or a caption in a corner." },

  // ---- 3D shape
  "trellis2-shape:resolution": SHAPE_RES,
  "pixal3d:resolution": SHAPE_RES,
  "pixal3d-views:resolution": SHAPE_RES,
  "spellcast3d:resolution": { label: "Shape detail", help: "How fine Pixal3D builds the shape. 1536 gives sharper edges and takes longer." },
  max_faces: FACES,
  texture_size: { label: "Texture size", help: "Size of the texture in pixels. Bigger is sharper up close, and a bigger file.", options: { "1024": "1024 px", "2048": "2048 px", "4096": "4096 px · sharper, bigger file" } },
  "trellis2-shape:texture_size": MAP_SIZE,
  "pixal3d:texture_size": MAP_SIZE,
  "pixal3d-views:texture_size": MAP_SIZE,
  guidance_scale: { label: "Follow the picture", help: "How closely the shape copies the picture. High values can add noise and bumps.", lo: "freer", hi: "stricter" },
  octree_resolution: { label: "Surface grid", help: "Finer grid: more surface detail and more triangles.", lo: "coarser", hi: "finer" },
  octree_depth: { label: "Surface grid", help: "Each step up roughly doubles the detail and the time." },
  remove_background: BG,
  // The views panel on the step sets these: where the views come from, who draws them, which to use.
  "pixal3d-views:angles": { hidden: true },
  "pixal3d-views:subject": { hidden: true },
  "pixal3d-views:asset_id": { hidden: true },
  "pixal3d-views:views": { hidden: true },
  "pixal3d-views:drop": { hidden: true },
  "pixal3d-views:sheet_model": { hidden: true },
  "pixal3d-views:sheet_seed": { hidden: true },
  "pixal3d-views:split_image": { hidden: true },
  "pixal3d-views:split_layout": { hidden: true },
  "pixal3d-views:split_order": { hidden: true },
  "spellcast3d:clean_mesh_k": { label: "Clean mesh size", help: "How big the cleaned game mesh is, in thousands of vertices.", lo: "lighter", hi: "more detail" },
  "spellcast3d:bake_quality": { label: "Bake quality", help: "1 is fast, 2 is good, 3 is best and slowest." },
  "spellcast3d:way": { label: "How to refine", help: "Faithful keeps the shape and adds detail. Bold redraws what the picture shows more freely." },
  "spellcast3d:unseen": { label: "Parts the picture does not show", help: "Keep the back and underside as they are, or let the model redraw them." },
  "spellcast3d:faces": { label: "Triangle budget", help: "Triangles in the refined surface. The Game-ready mesh step reduces it later.", lo: "lighter", hi: "more detail" },

  // ---- extra detail
  "hi3d:resolution": { label: "Refinement passes", help: "512 is one pass, 1024 two, 1536 three. Each pass adds detail and time." },
  "hi3d:voxel_budget_percent": { label: "Memory start point", help: "Start at 55 if it ran out of memory before; it retries lower by itself.", more: true },
  keep_placement: { label: "Keep size and position", help: "Puts the result exactly where the old shape was, at the same size.", more: true },

  // ---- clean up
  remove_debris: { label: "Remove loose bits", help: "Deletes small floating pieces that are not joined to the body." },
  debris_mode: { label: "How much to remove", help: "Small: only tiny loose bits. Main: keep just the one main body." },
  min_component_percent: { label: "Smallest piece kept", help: "Loose pieces smaller than this share of the main body are removed.", lo: "keep more", hi: "remove more" },
  remove_ground: { label: "Cut off a ground slab", help: "For models that came with a floor under them. Check the result before you keep it." },
  ground_height_percent: { label: "Cut height", help: "How far up from the bottom the ground cut goes, as a share of the height.", lo: "thin slice", hi: "high cut" },
  cap_cut: { label: "Close the cut", help: "Fills the hole the ground cut leaves.", more: true },

  // ---- game-ready mesh, bakes
  "game-mesh:faces": { label: "Target size", help: "Quads or triangles to aim for. 0 uses the budget for this asset class.", lo: "auto / lighter", hi: "heavier" },
  "game-mesh:method": { label: "Method", help: "class: the usual method for this asset class. best-quads: runs QuadriFlow and AutoRemesher and keeps the one closer to the detail. decimate: triangles, fastest, best for props." },
  edge_scaling: { label: "Edge size", help: "AutoRemesher only. Bigger makes larger quads.", more: true },
  sharp_edge: { label: "Keep edges sharp above", help: "AutoRemesher only. Edges bent more than this angle stay sharp. Lower keeps more hard edges.", lo: "more sharp edges", hi: "smoother", more: true },
  smooth_normal: { label: "Smooth shading below", help: "AutoRemesher only. Angle under which shading is smoothed.", more: true },
  adaptivity: { label: "Adapt to curves", help: "AutoRemesher only. Smaller quads where the surface bends more.", lo: "even", hi: "adaptive", more: true },
  anisotropy: { label: "Stretch along curves", help: "AutoRemesher only. Quads stretched along the curvature.", lo: "square", hi: "stretched", more: true },
  // Set by the Class and Profile boxes at the top of the asset page.
  asset_class: { hidden: true },
  profile: { hidden: true },
  kind: { hidden: true },
  "game-mesh:texture_size": { label: "Texture size", help: "0 works it out from the size and style, within the class cap." },
  texel_density: { label: "Texel density", help: "Texture pixels per metre. 0 takes it from the style.", lo: "from style", hi: "denser", more: true },
  margin_px: { label: "Gap between pieces", help: "Pixels between texture pieces, so colours do not bleed across seams.", lo: "tight", hi: "safe" },
  smoothing: { label: "Merge pieces", help: "More smoothing gives fewer, larger texture pieces.", lo: "many pieces", hi: "few pieces" },
  ray_distance: { label: "Search distance", help: "How far the bake looks for the detailed surface. Raise it if the bake shows holes.", lo: "close", hi: "far" },

  // ---- split and regenerate parts
  points: { label: "Points looked at", help: "More points give finer part borders, slower.", lo: "faster", hi: "finer" },
  prompts: { label: "Part guesses", help: "More guesses find smaller parts, slower.", lo: "fewer parts", hi: "more parts" },
  min_faces: { label: "Smallest part", help: "Parts with fewer triangles than this join a neighbour.", lo: "keep tiny parts", hi: "merge them" },
  // Set by the Regenerate parts panel on the step.
  plan: { hidden: true },
  subject: { hidden: true },
  group: { hidden: true },
  // Set by the Clean shapes panel on the step.
  choices: { hidden: true },
  tolerance: { label: "Snap gap", help: "How close a remade part sits to its neighbours, as a share of the model's length.", lo: "tight", hi: "loose" },
  "regen-parts:resolution": { label: "Shape detail", help: "TRELLIS.2 shape resolution for each part." },

  // ---- paint
  "hunyuan-paint21:views": { label: "Camera angles", help: "Angles painted and baked. More angles leave fewer blurry gaps and use more memory.", lo: "faster", hi: "fewer gaps" },
  view_size: { label: "Detail per angle", help: "Size of each painted angle. 768 is the sweet spot; 512 is faster; 1024 is a trial." },
  reference: { label: "How the picture is given", help: "view: the full picture at the angle size (default). 512: the original model's way. upscaled: enlarged first, came out softer in tests.", more: true },
  min_roughness: { label: "Least roughness", help: "Stops skin, bone and highlights looking wet or mirror-like. 0 keeps the paint as it is.", lo: "as painted", hi: "fully matte" },
  max_metallic: { label: "Most metal", help: "Lower it if things look like chrome. 1 keeps the paint as it is.", lo: "no metal", hi: "as painted", more: true },
  "ultratex:resolution": { label: "Detail per angle", help: "2048 is what UltraTex was trained on. 1024 is about four times faster and softer." },

  // ---- texture repair
  editor: { label: "Fix it in", help: "Blender with StableGen repaints bad areas with AI. Substance Painter is for hand painting and smart materials." },
  "texture-repair:resolution": { label: "Texture size", help: "Substance Painter only. 4096 makes 35 to 50 MB models." },
  auto_detail: { label: "Automatic wear", help: "Substance Painter only. Adds dirt in creases, depth in shadows and worn edges." },
  detail_strength: { label: "Wear strength", help: "Substance Painter only. 100 is the preset as it is, 0 turns it off.", lo: "none", hi: "heavy" },
  micro_strength: { label: "Fine grain", help: "Substance Painter only. Lower it if the result looks stony.", lo: "smooth", hi: "grainy" },
  surface: { label: "Surface type", help: "Substance Painter only. Organic for skin, scales and plants; hard for metal, wood and stone." },
  auto_send: { label: "Send back by itself", help: "Substance Painter only. Sends the result back when the automatic wear is done, without waiting for you." },
  max_hours: { label: "Remind me after", help: "Hours before a reminder, because an open editor makes other heavy jobs wait. Nothing is closed.", lo: "soon", hi: "later", more: true },

  // ---- skeleton and test animation
  num_beams: { label: "Search width", help: "A wider search finds better skeletons and uses more GPU memory.", lo: "faster", hi: "better rigs" },
  temperature: { label: "Variety", help: "Higher gives more varied skeletons on each try.", lo: "predictable", hi: "varied", more: true },
  smooth_skin: { label: "Smooth the skin weights", help: "An extra pass that evens out how the skin follows the bones.", more: true },
  rigid_weights: { label: "Rigid parts", help: "Each point follows only one bone. For props with hard moving parts." },
  output_format: FORMAT,
  "unirig:faces": { label: "Working copy size", help: "Triangles of the copy the skeleton is worked out on. Your model keeps its own.", lo: "faster", hi: "more exact" },
  preset: { label: "Test", help: "Turntable spins the whole model. Weight check bends joints to show bad skinning. Articulated part moves named joints, such as a wheel or lid." },
  seconds: { label: "Length", help: "Length of the clip in seconds.", lo: "short", hi: "long" },
  fps: { label: "Frames per second", help: "30 suits most games.", more: true },
  bend_degrees: { label: "Bend", help: "How far each joint bends. Small values make bad weights easier to spot.", lo: "small", hi: "big" },
  bone_names: { label: "Joints to move", help: "Exact joint names, separated by commas. Open Bone names on your rig to find them." },
  axis: { label: "Turn around", help: "The joint's own axis to turn around." },
  movement: { label: "Movement", help: "Spin keeps turning (wheels). Hinge opens and closes (lids, doors)." },
  degrees: { label: "Angle", help: "Total spin, or how far a hinge opens. 360 for a looping wheel, 90 for a lid." },
  skeleton: { label: "Skeleton type", help: "Humanoid moves body motion between different human rigs. Matched needs the very same skeleton." },
  root_motion: ROOT,
  method: { label: "Transfer method", help: "Auto keeps full rotations and twist. Positions copies joint directions." },
  background_removed: { label: "Background already removed", help: "Tick if the video is already cut out on white, to skip a second cut-out." },

  // ---- animation rig and motion
  creature: { label: "Creature", help: "The name or a short description the rig and the video use." },
  expect: { label: "Body type", help: "What the auto-rig should find. Auto skips the check." },
  facing: { label: "Facing", help: "Which way the model faces. Auto works it out from the shape.", more: true },
  "video2rig:views": { label: "Camera pair", help: "Front and side for upright bodies. Side and top for long, low creatures such as raptors or lizards." },
  relax_arms: { label: "Lower raised arms", help: "Degrees the arms are lowered for the start pose. 0 keeps the modelled pose.", lo: "as modelled", hi: "arms down" },
  joints: { hidden: true }, // set by the Edit joints page
  "video2rig:steps": { label: "Training length", help: "Better up to about 9000 steps, about 20 minutes on this PC. Skipped if this rig already has a reader.", lo: "quick", hi: "thorough" },
  move: { label: "The move", help: "What the body does, on the spot: \"a relaxed walk\", \"a brisk trot\"." },
  tries: { label: "Tries", help: "Videos to make until one passes the two-view check.", lo: "one", hi: "more" },
  close_browser: { label: "Close the browser while it films", help: "Frees memory for the video model. Your tabs come back afterwards." },
  tune: { hidden: true }, // set by the Tune panel of the motion check

  // ---- motion from text
  "kimodo:steps": { ...QUALITY, more: true },
  fix_feet: { label: "Stop foot sliding", help: "A clean-up pass that keeps feet planted." },
  frames: { label: "Key frames", help: "Frame numbers of the key poses, separated by commas, such as 1,40,95." },
  loop: { label: "Loop", help: "Ends where it begins, for a hold loop." },
  hold_hands: { label: "Hold the hands", help: "Keeps both hands where the first key has them, such as a held sword." },
  hold_feet: { label: "Hold the feet", help: "Keeps both feet where the first key has them, a planted stance." },
  hold_keys: { label: "Hold points", help: "How many in-between frames get the hand and foot holds.", more: true },
  clip: { label: "Keep", help: "Auto makes a seamless loop when the move repeats, else keeps the whole clip." },
};

export function explain(server: string | undefined, name: string): Explain {
  return (server && EXPLAIN[`${server}:${name}`]) || EXPLAIN[name] || {};
}
