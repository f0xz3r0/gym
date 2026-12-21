// Pixal3D Views (several views -> Pixal3D multi-view): characters and creatures since 3b (owner 2026-11-21), every
// kind since 2026-12-20 (owner: "multiple angle option for any image"). TRELLIS.2 stays the default shape server.
import assert from "node:assert/strict";
import { test } from "node:test";

import { effective, STEPS } from "../src/pipeline/steps";
import { keptViews, shapeChoice, shapeParams, choiceProblem, type View } from "../src/pipeline/views";
import { doc, world } from "./fixtures";

const shape = STEPS.find((step) => step.id === "shape")!;

test("every kind gets the Views server, after TRELLIS.2", () => {
  for (const kind of ["character", "creature", "prop", "mechanical"]) {
    const servers = effective(world(doc("a", {}, kind), [], []), shape).servers;
    assert.ok(servers.includes("pixal3d-views"));
    assert.equal(servers[0], "trellis2-shape");
  }
});

test("the turnaround names the object; characters keep 3b's prompt", () => {
  assert.deepEqual(shape.paramsFrom!(doc("Wheel (test)", {}, "mechanical")), { subject: "Wheel (test)" });
  assert.deepEqual(shape.paramsFrom!(doc("Garbage man", {}, "character")), { subject: "character" });
});

test("shape params round trip and two labelled views are enough", () => {
  const choice = { images: [{ asset: "a1", view: "front" as const }, { asset: "a2", view: "left" as const }],
    angles: "mine" as const, drop: ["back" as const], sheet_model: "klein" as const, sheet_seed: 8,
    split: { image: "", layout: "auto" as const, order: ["front", "back", "left", "right"] as View[] } };
  const params = shapeParams(choice);
  assert.deepEqual(params, { angles: "mine", views: '{"front":"a1","left":"a2"}', drop: "back", sheet_model: "klein",
    sheet_seed: 8, split_image: "", split_layout: "auto", split_order: "front,back,left,right" });
  assert.deepEqual(shapeChoice(params), choice);
  assert.equal(choiceProblem(choice), null);
  assert.match(choiceProblem({ ...choice, images: [choice.images[0]!] }) ?? "", /two or more/);
  assert.match(choiceProblem({ ...choice, images: [choice.images[0]!, { asset: "a3", view: null }] }) ?? "", /which view/);
  assert.equal(shapeChoice({}).sheet_model, "qwen"); // the old default (3b) when nothing is set
});

test("one picture with several views: needs the picture and two distinct named views", () => {
  const split = { image: "s1", layout: "grid" as const, order: ["front", "", "left", ""] as (View | "")[] };
  const choice = { images: [], angles: "split" as const, drop: [], sheet_model: "klein" as const, sheet_seed: 1, split };
  assert.equal(choiceProblem(choice), null);
  assert.deepEqual(shapeChoice(shapeParams(choice)).split, split);
  assert.match(choiceProblem({ ...choice, split: { ...split, image: "" } }) ?? "", /Pick the picture/);
  assert.match(choiceProblem({ ...choice, split: { ...split, order: ["front", "front", "", ""] } }) ?? "", /same view/);
});

test("the owner's drops win over the automatic ones", () => {
  assert.deepEqual(keptViews(["front", "left", "back", "right"], [], ["front", "left", "back"]), ["front", "left", "back"]);
  assert.deepEqual(keptViews(["front", "left", "back", "right"], ["back"], ["front", "left", "back"]), ["front", "left", "right"]);
});
