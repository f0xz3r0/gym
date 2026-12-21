// Prompt x1 (2026-11-21): a model made outside the pipeline, added to a step by hand, becomes that step's result;
// earlier steps without a result are passed over ("skipped"), and later steps build on the import.
import assert from "node:assert/strict";
import { test } from "node:test";

import { importAnchor, inputsNow, sendable, sources, status, STEPS, type StepDef } from "../src/pipeline/steps";
import { planRemaining } from "../src/pipeline/state";
import { asset, doc, job, world } from "./fixtures";

const step = (id: string): StepDef => STEPS.find((item) => item.id === id)!;
const glb = (id: string) => asset(id, { mime: "model/gltf-binary" });

test("nothing imported: nothing is skipped (today's behaviour)", () => {
  const w = world(doc("a", {}), [], []);
  assert.equal(importAnchor(w), undefined);
  // the fixture has no model servers: steps that are not skipped report "nomodel"
  for (const id of ["concept", "shape", "gamemesh", "paint"]) assert.equal(status(w, step(id)), "nomodel", id);
});

test("a textured model imported at Paint: earlier steps are skipped, Clean UVs builds on it", () => {
  const d = doc("truck", { paint: { extra: ["m1"], pick: "m1" } }, "mechanical");
  const w = world(d, [], [glb("m1")]);
  assert.equal(importAnchor(w)?.id, "paint");
  for (const id of ["concept", "cutout", "shape", "gamemesh"]) assert.equal(status(w, step(id)), "skipped", id);
  assert.equal(status(w, step("paint")), "done");
  // Clean UVs: its mesh would come from the game mesh, which is skipped, so the import feeds both roles
  const rebake = sources(w, step("rebake"));
  assert.equal(rebake.mesh?.id, "paint");
  assert.equal(rebake.painted?.id, "paint");
  assert.deepEqual(inputsNow(w, step("rebake")), { inputs: { mesh: "m1", painted: "m1" } });
  // Send to Godot offers it
  assert.equal(sendable(w)[0]?.result.asset.id, "m1");
});

test("Run remaining does not start skipped steps", () => {
  const d = doc("truck", { paint: { extra: ["m1"], pick: "m1" }, rebake: { include: false }, parts: { include: false } },
    "mechanical");
  // planRemaining reads the live store; with an empty store it still must not plan anything before Paint
  const plan = planRemaining(d);
  const before = new Set(["concept", "cutout", "shape", "detail", "cleanup", "gamemesh"]);
  assert.ok(!plan.run.some((item) => before.has(item.id)), plan.run.map((item) => item.id).join(","));
});

test("an earlier step that already has a result is used, not skipped", () => {
  const d = doc("barrel", {
    shape: { jobs: ["j1"] },
    gamemesh: { extra: ["g2"], pick: "g2" },
  });
  const w = world(d, [job("j1", ["s1"])], [glb("s1"), glb("g2")]);
  assert.equal(importAnchor(w)?.id, "gamemesh");
  assert.equal(status(w, step("shape")), "done");
  assert.equal(status(w, step("detail")), "off"); // optional and off by default
  // Paint takes the imported game mesh; its picture role still comes from the concept (not skipped away from images)
  assert.equal(sources(w, step("paint")).mesh?.id, "gamemesh");
  // Bake fine detail's high-poly mesh is the real shape, not the import
  assert.equal(sources(w, step("normals")).high?.id, "shape");
});

test("an image role never falls back to an imported mesh", () => {
  const d = doc("crate", { gamemesh: { extra: ["g1"], pick: "g1" } });
  const w = world(d, [], [glb("g1")]);
  assert.equal(sources(w, step("paint")).image, undefined);
  assert.deepEqual(inputsNow(w, step("paint")), { missing: null });
});

test("a later pipeline result is not an anchor (only hand-added results are)", () => {
  const d = doc("rock", { shape: { jobs: ["j1"] } });
  const w = world(d, [job("j1", ["s1"])], [glb("s1")]);
  assert.equal(importAnchor(w), undefined);
});
