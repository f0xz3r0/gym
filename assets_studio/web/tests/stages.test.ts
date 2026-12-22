// The image stages' page rules (src/pipeline/stageFiles.ts): parts, clicks, copies and the main button's words.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  copyTargets,
  needsCarry,
  newPart,
  outlineWord,
  type Part,
  type PartsDoc,
  partsProblem,
  renamed,
  viewsButton,
  withPoint,
} from "../src/pipeline/stageFiles";

const part = (name: string, extra: Partial<Part> = {}): Part => ({
  ...newPart([]),
  name,
  key: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  ...extra,
});

test("a new part gets the next free name and an unused colour", () => {
  const first = newPart([]);
  const second = newPart([first]);
  assert.equal(first.name, "part 1");
  assert.equal(second.name, "part 2");
  assert.notEqual(first.color, second.color);
});

test("a click adds a point; a click on the same point takes it away", () => {
  let p = part("cab");
  p = withPoint(p, "front", [100, 100, true]);
  p = withPoint(p, "front", [200, 50, false]);
  assert.deepEqual(p.points.front, [[100, 100, true], [200, 50, false]]);
  p = withPoint(p, "front", [102, 99, true]);
  assert.deepEqual(p.points.front, [[200, 50, false]]);
});

test("renaming a part keeps the copies pointing at it", () => {
  const parts = [part("wheel"), part("wheel 2", { choice: "mirror", of: "wheel" })];
  const next = renamed(parts, 0, "Front wheel");
  assert.equal(next[0]!.key, "front-wheel");
  assert.equal(next[1]!.of, "front-wheel");
  assert.equal(next[0]!.was, "wheel"); // its outline folder moves with it
});

test("parts problems are said in plain words", () => {
  assert.equal(partsProblem([part("cab"), part("wheel")]), null);
  assert.match(partsProblem([part("cab"), part("Cab")])!, /Two parts/);
  assert.match(partsProblem([part("wheel 2", { choice: "same", of: "" })])!, /Pick which part/);
  const chain = [part("a"), part("b", { choice: "same", of: "a" }), part("c", { choice: "same", of: "b" })];
  assert.match(partsProblem(chain)!, /itself a copy/);
  assert.deepEqual(copyTargets(chain, chain[2]!).map((p) => p.key), ["a"]);
});

test("the parts need carrying when the front has outlines the other views lack, or the views changed", () => {
  const marked = part("cab", { files: { front: { mask: 1, part: null, before: null } }, outlines: {} });
  const doc: PartsDoc = { parts: [marked], source_view: "front", stale_views: [] };
  assert.equal(needsCarry(doc, ["front", "back"]), true);
  const carried = { ...marked, outlines: { front: "marked", back: "carried" } };
  assert.equal(needsCarry({ ...doc, parts: [carried] }, ["front", "back"]), false);
  assert.equal(needsCarry({ ...doc, parts: [carried], stale_views: ["back"] }, ["front", "back"]), true);
  assert.equal(outlineWord(carried, "back", "front"), "not seen");
});

test("the views button says what it makes", () => {
  assert.equal(viewsButton("sheet", false, false), "Generate front, back, left and right views");
  assert.equal(viewsButton("sheet", true, true), "Generate new front, back, side and quarter-turn views");
  assert.equal(viewsButton("split", false, false), "Cut into views");
});
