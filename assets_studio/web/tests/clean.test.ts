// Clean shapes (owner 2026-12-21, "the option for all models"): off by default, after Regenerate parts, from the
// newest mesh (regenerated parts, Split parts pieces or any whole model); Send to Godot takes its result first.
import assert from "node:assert/strict";
import { test } from "node:test";

import { FINAL_CHAIN, STEPS } from "../src/pipeline/steps";

const clean = STEPS.find((step) => step.id === "clean")!;

test("off by default, after Regenerate parts, from any model", () => {
  for (const kind of ["prop", "mechanical", "character", "creature"] as const) assert.equal(clean.defaultOn(kind), false);
  assert.deepEqual(clean.from.mesh, ["regen", "parts", "cleanup", "detail", "shape"]);
  assert.ok(clean.from.mesh.includes("shape"));
  assert.ok(STEPS.indexOf(clean) === STEPS.findIndex((step) => step.id === "regen") + 1);
  assert.ok(FINAL_CHAIN.indexOf("clean") < FINAL_CHAIN.indexOf("regen"));
  assert.deepEqual(clean.servers, ["clean-shapes"]);
});
