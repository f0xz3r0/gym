// Your own picture and multiple angles (owner, 2026-12-20: "multiple angle option for any image"). One chooser used
// twice: in a Regenerate parts group (the group's picture: drawn from the concept or yours; one picture or several
// angles) and in the Shape step when "Pixal3D Views" is the model (views from a turnaround sheet or your own
// pictures). Several angles go to Pixal3D multi-view; the views are shown first so a bad one can be left out.
import { useState } from "preact/hooks";

import { api, type Asset, type Job } from "../api/client";
import { mergeJob, putAsset } from "../state/store";
import type { GameAsset } from "./api";
import { Picker } from "./Picker";
import { Thumb } from "./Preview";
import { act, stepOf, toast, update, worldOf } from "./state";
import { chosen, inputsNow, PENDING, type StepDef } from "./steps";
import { JobProgress } from "./ui";
import {
  type AngleChoice,
  type Angles,
  choiceProblem,
  keptViews,
  shapeChoice,
  shapeParams,
  type View,
  VIEWS,
  VIEWS_SERVER,
} from "./views";

export { VIEWS, VIEWS_SERVER };

const VIEW_HELP: Record<View, string> = {
  front: "front",
  left: "left side",
  back: "back",
  right: "right side",
};

export function ViewsChooser({
  doc,
  value,
  onChange,
  allowOne,
  allowDrawn,
  preview,
  previewJob,
  onPreview,
}: {
  doc: GameAsset;
  value: AngleChoice;
  onChange: (change: Partial<AngleChoice>) => void;
  /** One picture (TRELLIS.2) is offered (Regenerate parts); the Shape step uses its other models for that. */
  allowOne: boolean;
  /** The picture may be drawn from the concept (Regenerate parts); the Shape step's base is its cut-out. */
  allowDrawn: boolean;
  preview?: Asset | undefined;
  previewJob?: Job | undefined;
  onPreview?: (() => void) | undefined;
}) {
  const world = worldOf(doc);
  const [choosing, setChoosing] = useState(false);
  const mine = value.images.length > 0;
  const add = (id: string) => {
    const used = new Set(value.images.map((image) => image.view));
    const view = VIEWS.find((v) => !used.has(v)) ?? null;
    onChange({ images: [...value.images, { asset: id, view: value.images.length ? view : "front" }] });
  };
  const meta = (preview?.meta ?? {}) as { views?: string[]; kept?: string[]; auto_dropped?: string[] };
  const all = meta.views ?? [];
  const kept = keptViews(all, value.drop, meta.kept ?? all);
  const problem = choiceProblem(value);
  return (
    <div class="views-chooser">
      {allowDrawn && (
        <div class="views-row">
          <span class="views-label">Picture</span>
          <label class="inline">
            <input type="radio" checked={!mine} onChange={() => onChange({ images: [], angles: value.angles === "mine" ? "one" : value.angles })} />{" "}
            Drawn from the concept
          </label>
          <label class="inline">
            <input type="radio" checked={mine} onChange={() => setChoosing(true)} /> My picture(s)
          </label>
        </div>
      )}
      {(mine || !allowDrawn) && (value.angles === "mine" || mine) && (
        <div class="views-row views-images">
          {value.images.map((image, index) => (
            <span class="views-image" key={`${image.asset}-${index}`}>
              <span class="thumb">
                <Thumb asset={world.asset(image.asset)} />
              </span>
              <select
                aria-label="Which view this picture shows"
                value={image.view ?? ""}
                onChange={(e) => {
                  const view = (e.currentTarget.value || null) as View | null;
                  onChange({ images: value.images.map((item, i) => (i === index ? { ...item, view } : item)) });
                }}
              >
                <option value="">view?</option>
                {VIEWS.map((view) => (
                  <option key={view} value={view}>
                    {VIEW_HELP[view]}
                  </option>
                ))}
              </select>
              <button
                class="button small ghost"
                title="Remove this picture"
                onClick={() => onChange({ images: value.images.filter((_, i) => i !== index) })}
              >
                ×
              </button>
            </span>
          ))}
          <button class="button small" onClick={() => setChoosing(true)}>
            Add a picture…
          </button>
        </div>
      )}
      <div class="views-row">
        <span class="views-label">Angles</span>
        <select
          value={value.angles}
          onChange={(e) => onChange({ angles: e.currentTarget.value as Angles, drop: [] })}
        >
          {allowOne && <option value="one">One picture (TRELLIS.2)</option>}
          <option value="sheet">Several angles, made from one picture (turnaround sheet)</option>
          <option value="mine">Several angles: my own pictures, one per view</option>
        </select>
        {value.angles === "sheet" && (
          <>
            <label>
              made by{" "}
              <select
                value={value.sheet_model}
                onChange={(e) => onChange({ sheet_model: e.currentTarget.value as "klein" | "qwen" })}
              >
                <option value="klein">FLUX.2-Klein (about 1 min)</option>
                <option value="qwen">Qwen-Image (about 8 min)</option>
              </select>
            </label>
            <button
              class="button small ghost"
              title="A new seed: a different turnaround sheet"
              onClick={() => onChange({ sheet_seed: value.sheet_seed + 1, drop: [] })}
            >
              New sheet
            </button>
          </>
        )}
        {value.angles !== "one" && onPreview && (
          <button class="button small" onClick={onPreview} disabled={Boolean(problem)} title={problem ?? ""}>
            Show the views
          </button>
        )}
      </div>
      {value.angles === "mine" && (
        <p class="muted small">
          Two views are enough: for a wheel, the tread from the front and the hub from the side (left). Pictures that are
          not cut out yet are cut out first.
        </p>
      )}
      {problem && <p class="note error small">{problem}</p>}
      {previewJob && PENDING.has(previewJob.status) && (
        <div class="job-line">
          <span class="muted small">Views:</span>{" "}
          <JobProgress job={previewJob} typical={value.sheet_model === "qwen" ? "about 8 min" : "about 1-2 min"} />
        </div>
      )}
      {previewJob?.status === "failed" && <p class="note error">{previewJob.error_message ?? "The views failed."}</p>}
      {value.angles !== "one" && preview && all.length > 0 && (
        <div class="views-preview">
          <a href={preview.file_url} target="_blank" rel="noreferrer" title="Open full size">
            <img src={preview.file_url} alt="The views" />
          </a>
          <div class="views-row">
            <span class="views-label">Use</span>
            {all.map((view) => (
              <label class="inline" key={view}>
                <input
                  type="checkbox"
                  checked={kept.includes(view)}
                  onChange={(e) => {
                    const next = e.currentTarget.checked ? [...kept, view] : kept.filter((v) => v !== view);
                    onChange({ drop: all.filter((v) => !next.includes(v)) as View[] });
                  }}
                />{" "}
                {view}
              </label>
            ))}
            <span class="muted small">
              {kept.length < 2 ? "Keep at least two views." : "Untick a view that is cut short, mirrored or wrong."}
            </span>
          </div>
        </div>
      )}
      {choosing && (
        <Picker
          kind="image"
          title="Your picture of this part"
          onPick={(picked: Asset) => {
            add(picked.id);
            setChoosing(false);
          }}
          onUpload={async (file) => {
            const uploaded = await api.upload(file, `${doc.name} · my picture`);
            putAsset(uploaded);
            add(uploaded.id);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the Shape step with "Pixal3D Views"

export function ShapeViews({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const world = worldOf(doc);
  if (chosen(world, step)?.server.id !== VIEWS_SERVER) return null;
  const params = doc.steps[step.id]?.params ?? {};
  const choice = shapeChoice(params);
  const now = inputsNow(world, step);
  const image = "inputs" in now ? now.inputs.image : undefined;
  const side = (doc.steps[step.id]?.side ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job): job is Job => Boolean(job) && job!.task === "3d-views-preview")
    .reverse();
  const matches = (job: Job) => {
    const p = job.params as Record<string, unknown>;
    return p.angles === shapeParams(choice).angles && (choice.angles === "mine"
      ? p.views === shapeParams(choice).views
      : p.sheet_model === choice.sheet_model && Number(p.sheet_seed) === choice.sheet_seed && job.inputs.image === image);
  };
  const job = side.find(matches);
  const preview = job?.status === "succeeded" ? world.asset(job.outputs[0] ?? "") : undefined;

  function save(change: Partial<AngleChoice>) {
    const next = { ...choice, ...change };
    void act(() =>
      update(doc.id, (draft) => {
        const state = stepOf(draft, step.id);
        state.params = { ...(state.params ?? {}), ...shapeParams(next) };
      }),
    );
  }

  function showViews() {
    if (choice.angles === "sheet" && !image) {
      toast("The cut-out is needed first: run the steps before this one.", "error");
      return;
    }
    void act(async () => {
      const created = await api.createJob({
        server: VIEWS_SERVER,
        task: "3d-views-preview",
        count: 1,
        params: { ...shapeParams(choice), drop: "", subject: subjectOf(doc) },
        inputs: choice.angles === "sheet" && image ? { image } : {},
        dependencies: {},
      });
      mergeJob(created);
      await update(doc.id, (draft) => {
        const state = stepOf(draft, step.id);
        state.side = [...(state.side ?? []), created.id];
      });
    });
  }

  return (
    <div class="views-shape">
      <p class="muted small">
        Pixal3D Views builds the shape from several views of the object. Make the views first and untick any that look
        wrong, then press Run.
      </p>
      <ViewsChooser
        doc={doc}
        value={choice}
        onChange={save}
        allowOne={false}
        allowDrawn={false}
        preview={preview}
        previewJob={job}
        onPreview={showViews}
      />
    </div>
  );
}

/** The word the turnaround prompt uses: characters keep 3b's prompt, anything else its own name. */
export function subjectOf(doc: GameAsset): string {
  return doc.kind === "character" || doc.kind === "creature" ? "character" : doc.name;
}
