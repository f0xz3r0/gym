// B48 (owner 2026-11-21): Split parts is on by default for vehicles only. Owner 2026-12-21 ("no texturing / painting
// until the model is in good shape"): it splits the bare shape, before Game mesh and paint; the painted model goes back
// into its parts at "Back to parts", which is what Send to Godot exports; the rig steps keep taking the whole mesh.
import assert from "node:assert/strict";
import { test } from "node:test";

import { FINAL_CHAIN, STEPS } from "../src/pipeline/steps";

const parts = STEPS.find((step) => step.id === "parts")!;
const rig = STEPS.find((step) => step.id === "rig")!;

test("on for vehicles only", () => {
  assert.equal(parts.defaultOn("mechanical"), true);
  for (const kind of ["prop", "character", "creature"] as const) assert.equal(parts.defaultOn(kind), false);
});

test("splits the bare shape before paint; Godot gets the painted parts; rigs do not", () => {
  assert.deepEqual(parts.from.mesh, ["cleanup", "detail", "shape"]);
  const order = STEPS.map((step) => step.id);
  for (const later of ["gamemesh", "paint", "rebake"]) assert.ok(order.indexOf("clean") < order.indexOf(later));
  assert.ok(order.indexOf("parts") < order.indexOf("regen") && order.indexOf("regen") < order.indexOf("clean"));
  const gamemesh = STEPS.find((step) => step.id === "gamemesh")!;
  const paint = STEPS.find((step) => step.id === "paint")!;
  assert.deepEqual(gamemesh.from.mesh.slice(0, 3), ["clean", "regen", "parts"]);
  assert.deepEqual(paint.from.mesh.slice(0, 4), ["gamemesh", "clean", "regen", "parts"]);
  const back = STEPS.find((step) => step.id === "reparts")!;
  assert.deepEqual(back.from, { mesh: ["normals", "repair", "rebake", "paint"], parts: ["clean", "regen", "parts"] });
  assert.equal(FINAL_CHAIN.indexOf("reparts"), FINAL_CHAIN.indexOf("animrig") + 1);
  assert.ok(FINAL_CHAIN.indexOf("normals") < FINAL_CHAIN.indexOf("parts"));
  assert.ok(!rig.from.mesh.includes("parts"));
});
