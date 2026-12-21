// Clean shapes (owner 2026-12-21: "i need the option for all models"): the panel inside the step. "Look at the pieces"
// runs a side job that guesses each piece's shape (round, box or flatten) and draws the model with pieces coloured by
// guess; the owner can change any piece, or keep it as it is. Choices are kept in the step's settings ("choices").
import { useState } from "preact/hooks";

import { api, type Asset, type Job } from "../api/client";
import { mergeJob } from "../state/store";
import type { GameAsset } from "./api";
import { act, stepOf, toast, update, worldOf } from "./state";
import { inputsNow, PENDING, type StepDef } from "./steps";
import { JobProgress } from "./ui";

export const CLEAN_SERVER = "clean-shapes";
export const SHAPE_CHOICES = ["auto", "round", "box", "flatten", "keep"] as const;
export type ShapeChoice = (typeof SHAPE_CHOICES)[number];
const LABEL: Record<ShapeChoice, string> = {
  auto: "guess",
  round: "round",
  box: "box",
  flatten: "flatten",
  keep: "keep as is",
};

export interface PieceGuess {
  name: string;
  guess: Exclude<ShapeChoice, "auto">;
  round_error?: number;
  box_error?: number;
  size?: number[];
  sibling?: boolean;
}

/** The step's choices, as stored ({"part-11": "round", ...}); anything unreadable is no choice. */
export function readChoices(text: unknown): Record<string, ShapeChoice> {
  try {
    const data = typeof text === "string" ? JSON.parse(text) : {};
    const out: Record<string, ShapeChoice> = {};
    for (const [name, value] of Object.entries(data ?? {}))
      if ((SHAPE_CHOICES as readonly string[]).includes(value as string) && value !== "auto")
        out[name] = value as ShapeChoice;
    return out;
  } catch {
    return {};
  }
}

function sideJobs(doc: GameAsset): Job[] {
  const world = worldOf(doc);
  return (doc.steps.clean?.side ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job): job is Job => Boolean(job))
    .reverse();
}

export function CleanPanel({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const world = worldOf(doc);
  const choices = readChoices(doc.steps.clean?.params?.choices);
  const [busy, setBusy] = useState(false);
  const now = inputsNow(world, step);
  const mesh = "inputs" in now ? now.inputs.mesh : undefined;
  const side = sideJobs(doc);
  const running = side.filter((job) => PENDING.has(job.status));
  const latest = side.find((job) => job.status === "succeeded" && job.inputs.mesh === mesh);
  const picture: Asset | undefined = latest
    ? latest.outputs.map((id) => world.asset(id)).find((a): a is Asset => a !== undefined && !a.deleted_at)
    : undefined;
  const pieces = ((picture?.meta as { pieces?: PieceGuess[] } | undefined)?.pieces ?? []).filter((p) => p.name);
  const failed = side[0]?.status === "failed" ? side[0] : undefined;

  async function save(next: Record<string, ShapeChoice>) {
    await act(() =>
      update(doc.id, (draft) => {
        const state = stepOf(draft, "clean");
        state.params = { ...(state.params ?? {}), choices: JSON.stringify(next) };
      }),
    );
  }

  function look() {
    if (!mesh) {
      toast("Make the model first (Split parts, or any 3D step): its pieces are what get looked at.", "error");
      return;
    }
    setBusy(true);
    void act(async () => {
      const job = await api.createJob({
        server: CLEAN_SERVER,
        task: "3d-shape-guesses",
        count: 1,
        params: {},
        inputs: { mesh },
        dependencies: {},
      });
      mergeJob(job);
      await update(doc.id, (draft) => {
        const state = stepOf(draft, "clean");
        state.side = [...(state.side ?? []), job.id];
      });
    }).finally(() => setBusy(false));
  }

  const counts = pieces.reduce<Record<string, number>>((all, p) => {
    const shape = choices[p.name] ?? p.guess;
    all[shape] = (all[shape] ?? 0) + 1;
    return all;
  }, {});

  return (
    <div class="regen">
      <div class="regen-bar">
        <button class="button small" onClick={look} disabled={!mesh || busy || running.length > 0}>
          Look at the pieces
        </button>
        {Object.keys(choices).length > 0 && (
          <button class="button small ghost" onClick={() => void save({})} title="Every piece back to its guess">
            Use the guesses
          </button>
        )}
      </div>
      {running.map((job) => (
        <div class="job-line" key={job.id}>
          <span class="muted small">Looking at the pieces:</span> <JobProgress job={job} typical="about 10 s" />
        </div>
      ))}
      {failed && running.length === 0 && (
        <p class="note error">
          <b>Looking at the pieces failed.</b> {failed.error_message ?? "No details were given."}
        </p>
      )}
      {!picture && running.length === 0 && (
        <p class="muted small">
          Without a look first, every piece takes its guess when the step runs. Orange = round, blue = box, grey =
          flatten.
        </p>
      )}
      {picture && (
        <a href={picture.file_url} target="_blank" rel="noreferrer" title="Open full size">
          <img class="regen-overview" src={picture.file_url} alt="Pieces coloured by their shape guess" />
        </a>
      )}
      {pieces.length > 0 && (
        <>
          <p class="muted small">
            Orange = round, blue = box, grey = flatten (shape kept, flat areas made flat).{" "}
            {Object.entries(counts)
              .map(([shape, n]) => `${n} ${LABEL[shape as ShapeChoice] ?? shape}`)
              .join(", ")}
            .
          </p>
          <div class="clean-pieces">
            {pieces.map((p) => (
              <label key={p.name} title={`round fit ${p.round_error ?? "?"}, box fit ${p.box_error ?? "?"} (lower is closer)`}>
                <span>{p.name.replace("part-", "")}</span>
                <select
                  value={choices[p.name] ?? "auto"}
                  onChange={(e) => {
                    const value = e.currentTarget.value as ShapeChoice;
                    const next = { ...choices };
                    if (value === "auto") delete next[p.name];
                    else next[p.name] = value;
                    void save(next);
                  }}
                >
                  {SHAPE_CHOICES.map((c) => (
                    <option key={c} value={c}>
                      {c === "auto" ? `guess: ${LABEL[p.guess]}` : LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
