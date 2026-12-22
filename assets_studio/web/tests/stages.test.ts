// The image stages' page rules (src/pipeline/stageFiles.ts): parts, clicks, copies and the main button's words.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  angleNote,
  angleText,
  copyTargets,
  needsCarry,
  newPart,
  outlineWord,
  type Part,
  type PartsDoc,
  partsProblem,
  renamed,
  type ViewAngle,
  type ViewFile,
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

const viewed = (view: ViewFile["view"], angle: Partial<ViewAngle>): ViewFile => ({
  view, file: `views/${view}.png`, mtime: 1, kept: true, redrawn: false,
  angle: { state: "ok", angle: 45, want: 45, off: 0, looks_like: null, ...angle },
});

test("a view's tile says its measured angle, or what is wrong with it", () => {
  assert.equal(angleText(0), "from the front");
  assert.equal(angleText(315), "45° to the right");
  assert.deepEqual(angleNote(viewed("front-left", { angle: 41, off: -4 })), {
    text: "measured 41° to the left", bad: false, title: "It should be 45° to the left.",
  });
  assert.equal(angleNote(viewed("left", { angle: 90, best: 77, want: 90 }))!.text, "fits 90° to the left");
  const wrong = angleNote(viewed("front-left", { state: "off", angle: 14, off: -31 }))!;
  assert.equal(wrong.bad, true);
  assert.equal(wrong.text, "looks like 14° to the left, not 45° to the left");
  const other = angleNote(viewed("back-left", { state: "off", angle: 225, want: 135, off: 90, looks_like: "back-right" }))!;
  assert.equal(other.text, "looks like the back-right view");
  assert.equal(angleNote(viewed("back", { state: "unsure" }))!.bad, true);
  assert.equal(angleNote(viewed("back", { state: "unchecked", angle: null }))!.bad, false);
  assert.equal(angleNote({ ...viewed("back", {}), angle: undefined }), null); // made before angles were measured
});

test("a part that was not found on a view says so, and a hidden one says why", () => {
  const p = part("bin", {
    outlines: { back: "hidden", left: "unsure", right: "placed", "front-left": "carried" },
    files: { right: { mask: 1, part: null, before: null }, "front-left": { mask: 1, part: null, before: null } },
  });
  assert.equal(outlineWord(p, "back", "front"), "can't be seen from here");
  assert.equal(outlineWord(p, "left", "front"), "not found here: click to add");
  assert.equal(outlineWord(p, "right", "front"), "found, check it");
  assert.equal(outlineWord(p, "front-left", "front"), "found");
  // looked for everywhere: nothing left to carry
  const doc: PartsDoc = { parts: [{ ...p, files: { ...p.files, front: { mask: 1, part: null, before: null } } }], source_view: "front", stale_views: [] };
  assert.equal(needsCarry(doc, ["front", "front-left", "left", "right", "back"]), false);
});
