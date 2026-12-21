// B49 (owner 2026-12-20, "hybrid"): Regenerate parts runs after Split parts, off by default; Send to Godot takes its
// result when it has one; the panel's group keys match the service's (regen_parts_plan.key_of).
import assert from "node:assert/strict";
import { test } from "node:test";

import { groupKeys, parseParts, readPlan } from "../src/pipeline/regenPlan";
import { FINAL_CHAIN, STEPS } from "../src/pipeline/steps";
import { pictureMatches } from "../src/pipeline/views";

const regen = STEPS.find((step) => step.id === "regen")!;

test("off by default, after Split parts, from its result and the concept", () => {
  for (const kind of ["prop", "mechanical", "character", "creature"] as const) assert.equal(regen.defaultOn(kind), false);
  assert.deepEqual(regen.from, { mesh: ["parts"], image: ["concept"] });
  assert.ok(STEPS.indexOf(regen) === STEPS.findIndex((step) => step.id === "parts") + 1);
  assert.ok(FINAL_CHAIN.indexOf("regen") < FINAL_CHAIN.indexOf("parts"));
});

test("group keys and part lists", () => {
  assert.deepEqual(groupKeys([{ name: "Wheels" }, { name: "Lifter arm!" }, { name: "wheels" }].map((g) => ({
    ...g, what: "", parts: [], mode: "repeat" as const }))), ["wheels", "lifter-arm", "wheels-2"]);
  assert.deepEqual(parseParts("part-11, 12 12 14"), [11, 12, 14]);
  assert.deepEqual(readPlan("not json"), { groups: [] });
  assert.equal(readPlan('{"groups":[{"name":"Cab","parts":[3,6],"mode":"merge"}]}').groups[0]?.name, "Cab");
});

test("a group's picture is found again only for the same seed, angles and picture", () => {
  const group = { name: "Wheels", what: "", parts: [1, 2], mode: "repeat" as const };
  assert.ok(pictureMatches({ group: "wheels", seed: 101 }, "wheels", group));
  assert.ok(!pictureMatches({ group: "wheels", seed: 102 }, "wheels", group));
  const mine = { ...group, images: [{ asset: "tyre", view: null }] };
  assert.ok(!pictureMatches({ group: "wheels", seed: 101 }, "wheels", mine)); // the drawn one is not yours
  assert.ok(pictureMatches({ group: "wheels", seed: 101, asset: "tyre" }, "wheels", mine));
  const sheet = { ...mine, angles: "sheet" as const, sheet_seed: 7 };
  assert.ok(pictureMatches({ group: "wheels", seed: 101, angles: "sheet", sheet_seed: 7, sheet_model: "klein" }, "wheels", sheet));
  assert.ok(!pictureMatches({ group: "wheels", seed: 101, angles: "sheet", sheet_seed: 8, sheet_model: "klein" }, "wheels", sheet));
});
