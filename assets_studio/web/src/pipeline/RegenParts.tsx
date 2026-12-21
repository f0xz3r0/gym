// Regenerate parts (B49, owner 2026-12-20): the panel inside the step. The owner sees the Split parts pieces with
// their numbers, makes groups (copies of one part, or one part from several pieces), looks at each group's picture
// (Retry = a new seed), sets a turn when the automatic one is wrong, and runs the step. The plan is kept in the step's
// settings ("plan"); pictures and the numbered overview are side jobs of the step, not its results.
import { useEffect, useState } from "preact/hooks";

import { api, type Asset, type Job } from "../api/client";
import { mergeJob } from "../state/store";
import type { GameAsset } from "./api";
import { act, stepOf, toast, update, worldOf } from "./state";
import { inputsNow, PENDING, picked, stepJobs, type StepDef } from "./steps";
import { JobProgress } from "./ui";
import { ViewsChooser } from "./ViewsChooser";
import { angleChoice, pictureMatches } from "./views";
import { groupKeys, parseParts, readPlan, REGEN_SERVER, type RegenGroup, type RegenPlan, TURNS } from "./regenPlan";

export { groupKeys, parseParts, readPlan, REGEN_SERVER, type RegenGroup, type RegenPlan } from "./regenPlan";

/** A list of part numbers typed as text; kept as typed until the field is left (the page refreshes while you type). */
function NumbersInput({ value, placeholder, onCommit }: { value: number[]; placeholder: string; onCommit: (parts: number[]) => void }) {
  const joined = value.join(" ");
  const [text, setText] = useState(joined);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(joined);
  }, [joined, typing]);
  function commit() {
    setTyping(false);
    const parts = parseParts(text);
    if (parts.join(" ") !== joined) onCommit(parts);
    else setText(joined);
  }
  return (
    <input
      value={text}
      placeholder={placeholder}
      onFocus={() => setTyping(true)}
      onInput={(e) => setText(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

function sideJobs(doc: GameAsset): Job[] {
  const world = worldOf(doc);
  return (doc.steps.regen?.side ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job): job is Job => Boolean(job))
    .reverse();
}

function outputsOf(doc: GameAsset, jobs: Job[]): Asset[] {
  const world = worldOf(doc);
  return jobs
    .filter((job) => job.status === "succeeded")
    .flatMap((job) => job.outputs.map((id) => world.asset(id)).filter((a): a is Asset => a !== undefined && !a.deleted_at));
}

export function RegenPanel({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const world = worldOf(doc);
  const params = (doc.steps.regen?.params ?? {});
  const [plan, setPlan] = useState<RegenPlan>(() => readPlan(params.plan));
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setPlan(readPlan(params.plan));
  }, [params.plan]);

  const now = inputsNow(world, step);
  const inputs = "inputs" in now ? now.inputs : undefined;
  const side = sideJobs(doc);
  const running = side.filter((job) => PENDING.has(job.status));
  const overview = outputsOf(doc, side.filter((job) => job.task === "3d-parts-overview" && job.inputs.mesh === inputs?.mesh))[0];
  const pictures = outputsOf(doc, side.filter((job) => job.task === "3d-regen-pictures"));
  const keys = groupKeys(plan.groups);
  const failed = side.find((job) => job.status === "failed");
  const result = picked(world, step);
  const fit = (result?.asset.meta as { fit?: FitRecord[] } | undefined)?.fit;
  const used = new Map<number, string>();
  plan.groups.forEach((group) => group.parts.forEach((part) => used.set(part, group.name)));

  async function save(next: RegenPlan) {
    setPlan(next);
    setDirty(false);
    await act(() =>
      update(doc.id, (draft) => {
        const state = stepOf(draft, "regen");
        state.params = { ...(state.params ?? {}), plan: JSON.stringify(next) };
      }),
    );
  }

  function edit(index: number, change: Partial<RegenGroup>, store = true) {
    const next = { groups: plan.groups.map((group, i) => (i === index ? { ...group, ...change } : group)) };
    if (store) void save(next);
    else {
      setPlan(next);
      setDirty(true);
    }
  }

  async function sideJob(task: string, jobInputs: Record<string, string>, jobParams: Record<string, unknown>) {
    const job = await api.createJob({
      server: REGEN_SERVER,
      task,
      count: 1,
      params: jobParams,
      inputs: jobInputs,
      dependencies: {},
    });
    mergeJob(job);
    await update(doc.id, (draft) => {
      const state = stepOf(draft, "regen");
      state.side = [...(state.side ?? []), job.id];
    });
  }

  function showNumbers() {
    if (!inputs?.mesh) {
      toast("Run Split parts first: its result is what gets numbered.", "error");
      return;
    }
    const mesh = inputs.mesh;
    void act(() => sideJob("3d-parts-overview", { mesh }, {}));
  }

  function makePictures(group?: string) {
    if (!inputs?.image || !plan.groups.length) {
      toast(inputs?.image ? "Add a group first." : "The concept picture is needed first.", "error");
      return;
    }
    const image = inputs.image;
    void act(async () => {
      if (dirty) await save(plan);
      // One job per group: a model server job gives one output per job.
      for (const key of group ? [group] : keys) {
        await sideJob("3d-regen-pictures", { image }, {
          plan: JSON.stringify(plan),
          subject: doc.name,
          group: key,
        });
      }
      toast(group ? "Making the picture again…" : "Making the pictures (about a minute each)…", "good");
    });
  }

  function pictureFor(index: number): Asset | undefined {
    const group = plan.groups[index];
    if (!group) return undefined;
    // with a sheet, the views come from the same cached sheet whatever was dropped: the newest matching picture
    return pictures.find((asset) => pictureMatches(asset.meta as Record<string, unknown>, keys[index]!, group));
  }

  return (
    <div class="regen">
      <div class="regen-bar">
        <button class="button small" onClick={showNumbers} disabled={!inputs?.mesh}>
          Show part numbers
        </button>
        <button
          class="button small"
          onClick={() =>
            void save({
              groups: [...plan.groups, { name: `Group ${plan.groups.length + 1}`, what: "", parts: [], mode: "repeat" }],
            })
          }
        >
          Add group
        </button>
        <button class="button small" onClick={() => makePictures()} disabled={!plan.groups.length}>
          Make pictures
        </button>
        {dirty && (
          <button class="button small primary" onClick={() => void save(plan)}>
            Save groups
          </button>
        )}
      </div>
      {running.map((job) => (
        <div class="job-line" key={job.id}>
          <span class="muted small">{job.task === "3d-parts-overview" ? "Part numbers" : "Pictures"}:</span>{" "}
          <JobProgress job={job} typical={job.task === "3d-parts-overview" ? "about 10 s" : "about 1 min a picture"} />
        </div>
      ))}
      {failed && running.length === 0 && failed === side[0] && (
        <p class="note error">
          <b>Last {failed.task === "3d-parts-overview" ? "numbering" : "picture"} run failed.</b>{" "}
          {failed.error_message ?? "No details were given."}
        </p>
      )}
      {overview && (
        <a href={overview.file_url} target="_blank" rel="noreferrer" title="Open full size">
          <img class="regen-overview" src={overview.file_url} alt="Split parts pieces with their numbers" />
        </a>
      )}
      {overview && (
        <p class="muted small">
          Pieces not in a group stay as they are.{" "}
          {Object.keys((overview.meta as { parts?: Record<string, number> }).parts ?? {})
            .filter((name) => !used.has(Number(name.split("-")[1])))
            .map((name) => name.split("-")[1])
            .join(" ")}{" "}
          are kept.
        </p>
      )}
      {plan.groups.map((group, index) => {
        const picture = pictureFor(index);
        const turn = group.turn ?? null;
        const record = fit?.find((item) => item.group === keys[index]);
        const choice = angleChoice(group);
        const several = choice.angles !== "one";
        const drawn = choice.images.length === 0;
        return (
          <div class="regen-group" key={index}>
            <div class="regen-picture">
              {picture && !several ? (
                <a href={picture.file_url} target="_blank" rel="noreferrer">
                  <img src={picture.file_url} alt={`${group.name} picture`} />
                </a>
              ) : (
                <span class="muted small">{several ? (picture ? "Views below" : "No views yet") : "No picture yet"}</span>
              )}
              <button
                class="button small ghost"
                title="A new seed: a different picture (and model) for this group"
                onClick={() => {
                  const seed = (group.seed ?? 101) + 1;
                  const next = { groups: plan.groups.map((g, i) => (i === index ? { ...g, seed } : g)) };
                  void act(async () => {
                    await save(next);
                    await sideJob("3d-regen-pictures", { image: inputs?.image ?? "" }, {
                      plan: JSON.stringify(next),
                      subject: doc.name,
                      group: keys[index],
                    });
                  });
                }}
                disabled={!inputs?.image}
              >
                {drawn ? (picture ? "Retry picture" : "Make picture") : picture ? "Again" : several ? "Show the views" : "Cut out"}
              </button>
            </div>
            <div class="regen-fields">
              <label>
                Name{" "}
                <input
                  value={group.name}
                  onInput={(e) => edit(index, { name: e.currentTarget.value }, false)}
                  onBlur={() => dirty && void save(plan)}
                />
              </label>
              {drawn && (
                <label class="wide">
                  What to draw{" "}
                  <input
                    value={group.what}
                    placeholder="one single wheel: the black tyre with its silver hub, standing upright, without the truck"
                    onInput={(e) => edit(index, { what: e.currentTarget.value }, false)}
                    onBlur={() => dirty && void save(plan)}
                  />
                </label>
              )}
              <div class="wide">
                <ViewsChooser
                  doc={doc}
                  value={choice}
                  onChange={(change) => edit(index, change)}
                  allowOne={true}
                  allowDrawn={true}
                  preview={several ? picture : undefined}
                  onPreview={() => makePictures(keys[index])}
                />
              </div>
              <label>
                Parts{" "}
                <NumbersInput
                  value={group.parts}
                  placeholder="11 12 14"
                  onCommit={(parts) => edit(index, { parts })}
                />
              </label>
              <label>
                <select
                  value={group.mode}
                  onChange={(e) => edit(index, { mode: e.currentTarget.value as RegenGroup["mode"] })}
                >
                  <option value="repeat">Copies of one part (one mesh)</option>
                  <option value="merge">One part from these pieces</option>
                </select>
              </label>
              {group.mode === "repeat" && (
                <>
                  <label class="inline" title="Copies on the other side are mirrored (arms); off: turned round (wheels)">
                    <input
                      type="checkbox"
                      checked={Boolean(group.mirror)}
                      onChange={(e) => edit(index, { mirror: e.currentTarget.checked })}
                    />{" "}
                    Mirror on the other side
                  </label>
                  <label title="These parts get two copies side by side (rear twin tyres)">
                    Twin{" "}
                    <NumbersInput
                      value={group.twin ?? []}
                      placeholder="none"
                      onCommit={(twin) => edit(index, { twin })}
                    />
                  </label>
                </>
              )}
              {group.mode === "merge" && (
                <label
                  class="inline"
                  title="Also put a mirrored copy on the other side, where Split parts fused that side's piece into another one"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(group.both_sides)}
                    onChange={(e) => edit(index, { both_sides: e.currentTarget.checked })}
                  />{" "}
                  Also on the other side (mirrored)
                </label>
              )}
              <label
                class="inline"
                title="Wheels: rebuild the new part as a clean, exactly circular shape (its own profile and colours), instead of the wrinkled generated surface. Spokes and tread blocks are smoothed away."
              >
                <input
                  type="checkbox"
                  checked={Boolean(group.round)}
                  onChange={(e) => edit(index, { round: e.currentTarget.checked })}
                />{" "}
                Make it round (clean wheel)
              </label>
              <label title="Uniform keeps the part's own proportions; box stretches it to the piece's box">
                Fit{" "}
                <select value={group.fit ?? "auto"} onChange={(e) => edit(index, { fit: e.currentTarget.value as "auto" | "uniform" | "box" })}>
                  <option value="auto">auto</option>
                  <option value="uniform">uniform</option>
                  <option value="box" disabled={group.mode === "repeat"}>
                    box
                  </option>
                </select>
              </label>
              <span class="regen-turn" title="Turn the new part when the automatic turn is wrong; then Run again (seconds)">
                Turn{" "}
                {(["X", "Y", "Z"] as const).map((axis, a) => (
                  <select
                    key={axis}
                    aria-label={`Turn about ${axis}`}
                    value={turn ? String(turn[a]) : "auto"}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      if (value === "auto") {
                        edit(index, { turn: null });
                        return;
                      }
                      const next: [number, number, number] = turn ? [...turn] : [0, 0, 0];
                      next[a] = Number(value);
                      edit(index, { turn: next });
                    }}
                  >
                    <option value="auto">{axis}: auto</option>
                    {TURNS.map((t) => (
                      <option key={t} value={t}>
                        {axis}: {t}°
                      </option>
                    ))}
                  </select>
                ))}
                <label class="inline">
                  <input type="checkbox" checked={Boolean(group.flip)} onChange={(e) => edit(index, { flip: e.currentTarget.checked })} />{" "}
                  Mirror the part
                </label>
              </span>
              <label hidden={!drawn}>
                Picture{" "}
                <select
                  value={group.picture ?? "klein"}
                  onChange={(e) => edit(index, { picture: e.currentTarget.value as "klein" | "qwen" })}
                >
                  <option value="klein">FLUX.2-Klein (about 1 min)</option>
                  <option value="qwen">Qwen-Image (slower)</option>
                </select>
              </label>
              <button
                class="button small ghost"
                onClick={() => void save({ groups: plan.groups.filter((_, i) => i !== index) })}
              >
                Remove group
              </button>
              {record && <FitLine record={record} />}
            </div>
          </div>
        );
      })}
      {stepJobs(world, step).length === 0 && plan.groups.length > 0 && (
        <p class="muted small">
          When the pictures look right, press Run: each group gets a TRELLIS.2 model and is fitted in place. Changing a
          turn and running again only re-fits (seconds); a new picture makes a new model.
        </p>
      )}
    </div>
  );
}

interface FitRecord {
  group: string;
  turn_by_hand: boolean;
  triangles: number;
  colour: boolean;
  spots: { replaces: string[]; objects: string[]; turn: number[]; chamfer_rel: number; mirrored: boolean;
    twin: boolean; gap_before: number | null; gap_after: number | null; nudge: number }[];
}

function FitLine({ record }: { record: FitRecord }) {
  const turns = [...new Set(record.spots.map((spot) => spot.turn.join("/")))].join(", ");
  const gaps = record.spots.map((spot) => spot.gap_after).filter((gap): gap is number => gap !== null);
  return (
    <p class="muted small regen-fit">
      Last run: {record.spots.reduce((n, spot) => n + spot.objects.length, 0)} part(s), turn {turns}°
      {record.turn_by_hand ? " (yours)" : " (automatic)"}, {record.triangles} triangles
      {gaps.length ? `, largest gap left ${Math.max(...gaps).toFixed(4)}` : ""}.
    </p>
  );
}
