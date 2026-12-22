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
  type Layout,
  SPLIT_ORDER,
  type SplitChoice,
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

/** A new turnaround each time the views are made (owner, 2026-12-21: "just use a random seed every time"). */
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

type Cell = { view: string; x: number; y: number; w: number; h: number; sheet_w: number; sheet_h: number };

const viewName = (view: string) => ((VIEWS as readonly string[]).includes(view) ? VIEW_HELP[view as View] : view);

export function ViewsChooser({
  doc,
  value,
  onChange,
  allowOne,
  allowDrawn,
  allowSplit = false,
  allowAsset = false,
  preview,
  previewJob,
  onPreview,
}: {
  doc: GameAsset;
  value: AngleChoice;
  onChange: (change: Partial<AngleChoice>) => void;
  /** One picture (TRELLIS.2) is offered (Regenerate parts); the Shape step uses its other models for that. */
  allowOne: boolean;
  /** One picture of yours that shows several views can be cut into them (the Shape step's Pixal3D Views). */
  allowSplit?: boolean;
  /** The Views step's named files (views/front.png ... in the asset's folder; the Shape step, 2026-12-21). */
  allowAsset?: boolean;
  /** The picture may be drawn from the concept (Regenerate parts); the Shape step's base is its cut-out. */
  allowDrawn: boolean;
  preview?: Asset | undefined;
  previewJob?: Job | undefined;
  /** Makes (or, for your own pictures, checks) the views; a turnaround gets a new random seed each time. */
  onPreview?: (() => void) | undefined;
}) {
  const world = worldOf(doc);
  const [choosing, setChoosing] = useState(false);
  const [choosingSplit, setChoosingSplit] = useState(false);
  const split: SplitChoice = value.split ?? { image: "", layout: "auto", order: [...SPLIT_ORDER] };
  const setSplit = (change: Partial<SplitChoice>) => onChange({ split: { ...split, ...change }, drop: [] });
  const mine = value.images.length > 0;
  const add = (id: string) => {
    const used = new Set(value.images.map((image) => image.view));
    const view = VIEWS.find((v) => !used.has(v)) ?? null;
    onChange({ images: [...value.images, { asset: id, view: value.images.length ? view : "front" }] });
  };
  const meta = (preview?.meta ?? {}) as { views?: string[]; kept?: string[]; auto_dropped?: string[]; cells?: Cell[] };
  const all = meta.views ?? [];
  const kept = keptViews(all, value.drop, meta.kept ?? all);
  const problem = choiceProblem(value);
  const working = Boolean(previewJob && PENDING.has(previewJob.status));
  const toggle = (view: string) => {
    const next = kept.includes(view) ? kept.filter((v) => v !== view) : [...kept, view];
    onChange({ drop: all.filter((v) => !next.includes(v)) as View[] });
  };
  const angles: [Angles, string][] = [
    ...(allowAsset ? ([["asset", "From the Views step ★"]] as [Angles, string][]) : []),
    ...(allowOne ? ([["one", "Just this picture"]] as [Angles, string][]) : []),
    ["sheet", "AI draws them from the picture"],
    ["mine", "My own pictures"],
    ...(allowSplit ? ([["split", "One picture with all the views"]] as [Angles, string][]) : []),
  ];
  return (
    <div class="views-chooser">
      {allowDrawn && (
        <div class="pf-field">
          <span class="pf-label">Picture of this part</span>
          <span class="pf-seg" role="radiogroup" aria-label="Picture of this part">
            <button type="button" role="radio" aria-checked={!mine} class={mine ? "" : "on"}
              onClick={() => onChange({ images: [], angles: value.angles === "mine" ? "one" : value.angles })}>
              Drawn from the concept
            </button>
            <button type="button" role="radio" aria-checked={mine} class={mine ? "on" : ""} onClick={() => setChoosing(true)}>
              My own picture…
            </button>
          </span>
        </div>
      )}
      <div class="pf-field">
        <span class="pf-label">Front, back and side views</span>
        <span class="pf-help">
          Several views give the back and sides their real shape, not a guess.
        </span>
        <span class="pf-seg" role="radiogroup" aria-label="Front, back and side views">
          {angles.map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={value.angles === id} class={value.angles === id ? "on" : ""}
              onClick={() => onChange({ angles: id, drop: [], ...(id === "sheet" ? { sheet_seed: newSeed() } : {}) })}>
              {label}
            </button>
          ))}
        </span>
      </div>
      {value.angles === "sheet" && (
        <div class="pf-field">
          <span class="pf-label">Drawn by</span>
          <span class="pf-seg" role="radiogroup" aria-label="Drawn by">
            {([["klein", "FLUX.2-Klein · about 1 min"], ["qwen", "Qwen-Image · about 8 min, more faithful"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={value.sheet_model === id} class={value.sheet_model === id ? "on" : ""}
                onClick={() => onChange({ sheet_model: id, drop: [], sheet_seed: newSeed() })}>
                {label}
              </button>
            ))}
          </span>
        </div>
      )}
      {(value.angles === "mine" || (allowDrawn && mine)) && (
        <div class="pf-field">
          <span class="pf-label">{value.angles === "mine" ? "Your pictures" : "Your picture"}</span>
          {value.angles === "mine" && (
            <span class="pf-help">
              Two are enough: for a wheel, the tread from the front and the hub from the side. Pictures that are not cut
              out yet are cut out first.
            </span>
          )}
          <div class="views-row views-images">
            {value.images.map((image, index) => (
              <span class="views-image" key={`${image.asset}-${index}`}>
                <span class="thumb">
                  <Thumb asset={world.asset(image.asset)} />
                </span>
                {value.angles === "mine" && (
                  <select
                    aria-label="Which view this picture shows"
                    value={image.view ?? ""}
                    onChange={(e) => {
                      const view = (e.currentTarget.value || null) as View | null;
                      onChange({ images: value.images.map((item, i) => (i === index ? { ...item, view } : item)) });
                    }}
                  >
                    <option value="">Which view?</option>
                    {VIEWS.map((view) => (
                      <option key={view} value={view}>
                        {VIEW_HELP[view]}
                      </option>
                    ))}
                  </select>
                )}
                <button class="button small ghost" title="Remove this picture"
                  onClick={() => onChange({ images: value.images.filter((_, i) => i !== index) })}>
                  ×
                </button>
              </span>
            ))}
            <button class="button small" onClick={() => setChoosing(true)}>
              Add a picture…
            </button>
          </div>
        </div>
      )}
      {value.angles === "split" && (
        <SplitPicture doc={doc} split={split} onChange={setSplit} onPick={() => setChoosingSplit(true)} />
      )}
      {problem && <p class="note error small">{problem}</p>}
      {value.angles !== "one" && onPreview && (
        <div class="views-go">
          <button class="button primary" onClick={onPreview} disabled={Boolean(problem) || working} title={problem ?? ""}>
            {value.angles === "asset"
              ? "Check the views"
              : value.angles === "split"
              ? "Cut into views"
              : value.angles === "mine"
              ? "Check my views"
              : preview
                ? "Generate new views"
                : "Generate front, back, left and right views"}
          </button>
          {working && previewJob && (
            <JobProgress job={previewJob} typical={value.sheet_model === "qwen" ? "about 8 min" : "about 1-2 min"} />
          )}
          {!working && !preview && (
            <span class="muted small">
              {value.angles === "sheet" ? "Look at them before you build the shape." : "Shows each view cut out, before the shape is built."}
            </span>
          )}
        </div>
      )}
      {previewJob?.status === "failed" && <p class="note error">{previewJob.error_message ?? "The views failed."}</p>}
      {value.angles !== "one" && preview && all.length > 0 && (
        <div class="views-preview">
          <p class="small">
            <strong>Pick the views to build from.</strong>{" "}
            <span class="muted">
              {kept.length < 2 ? "Keep at least two views." : "Untick a view that is cut short, mirrored or wrong."}
            </span>
          </p>
          <div class="view-tiles">
            {all.map((view) => {
              const cell = meta.cells?.find((c) => c.view === view);
              const on = kept.includes(view);
              const s = cell ? 150 / cell.h : 1;
              return (
                <button key={view} type="button" class={`view-tile ${on ? "on" : "off"}`} aria-pressed={on} onClick={() => toggle(view)}
                  title={on ? `Leave the ${viewName(view)} out` : `Use the ${viewName(view)}`}>
                  {cell && (
                    <span class="view-tile-img" style={{ width: `${Math.round(cell.w * s)}px`, height: "150px" }}>
                      <img src={preview.file_url} alt="" style={{ width: `${Math.round(cell.sheet_w * s)}px`, marginLeft: `${-Math.round(cell.x * s)}px`, marginTop: `${-Math.round(cell.y * s)}px` }} />
                    </span>
                  )}
                  <span class="view-tile-name">
                    <span class="view-tick" aria-hidden="true">{on ? "✓" : ""}</span> {view}
                    {meta.auto_dropped?.includes(view) && <span class="muted small"> (size differs)</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {!meta.cells && (
            <a href={preview.file_url} target="_blank" rel="noreferrer" title="Open full size">
              <img class="views-sheet" src={preview.file_url} alt="The views" />
            </a>
          )}
        </div>
      )}
      {choosingSplit && (
        <Picker
          kind="image"
          title="A picture that shows several views"
          onPick={(picked: Asset) => {
            setSplit({ image: picked.id });
            setChoosingSplit(false);
          }}
          onUpload={async (file) => {
            const uploaded = await api.upload(file, `${doc.name} · views picture`);
            putAsset(uploaded);
            setSplit({ image: uploaded.id });
            setChoosingSplit(false);
          }}
          onClose={() => setChoosingSplit(false)}
        />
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

const LAYOUTS: [Layout, string][] = [
  ["auto", "Work it out"],
  ["grid", "2 × 2 grid"],
  ["row", "4 in a row"],
];

/** One picture with several views (owner, 2026-12-21, like Spellcast3D's "Slice into views"): the picture with a
 * view name on each of its parts, so the owner says which part is the front, back, left or right. */
function SplitPicture({ doc, split, onChange, onPick }: {
  doc: GameAsset;
  split: SplitChoice;
  onChange: (change: Partial<SplitChoice>) => void;
  onPick: () => void;
}) {
  const asset = split.image ? worldOf(doc).asset(split.image) : undefined;
  const [wide, setWide] = useState<boolean | null>(null);
  const layout = split.layout === "auto" ? (wide === null ? "grid" : wide ? "row" : "grid") : split.layout;
  return (
    <>
      <div class="pf-field">
        <span class="pf-label">The picture</span>
        <span class="pf-help">One picture that shows the object from several sides, such as a 2 × 2 turnaround.</span>
        {!asset && (
          <span>
            <button class="button" onClick={onPick}>Pick the picture…</button>
          </span>
        )}
      </div>
      {asset && (
        <>
          <div class="pf-field">
            <span class="pf-label">How the views are laid out</span>
            <span class="pf-seg" role="radiogroup" aria-label="How the views are laid out">
              {LAYOUTS.map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={split.layout === id} class={split.layout === id ? "on" : ""}
                  onClick={() => onChange({ layout: id })}>
                  {label}
                  {id === "auto" && <span class="pf-default" title="Recommended"> ★</span>}
                </button>
              ))}
            </span>
          </div>
          <div class="pf-field">
            <span class="pf-label">Which view is where</span>
            <span class="pf-help">Name each part of the picture. Set a part to "Not used" to leave it out.</span>
            <div class="split-pic">
              <img src={asset.file_url} alt="Your picture with several views"
                onLoad={(e) => setWide(e.currentTarget.naturalWidth > 2 * e.currentTarget.naturalHeight)} />
              <div class={`split-cells ${layout}`}>
                {[0, 1, 2, 3].map((index) => (
                  <span class="split-cell" key={index}>
                    <select aria-label={`View in part ${index + 1}`} value={split.order[index] ?? ""}
                      class={split.order[index] ? "" : "unused"}
                      onChange={(e) => {
                        const order = [0, 1, 2, 3].map((i) => split.order[i] ?? "");
                        order[index] = e.currentTarget.value as View | "";
                        onChange({ order });
                      }}>
                      {VIEWS.map((view) => (
                        <option key={view} value={view}>{VIEW_HELP[view].replace(/^./, (c) => c.toUpperCase())}</option>
                      ))}
                      <option value="">Not used</option>
                    </select>
                  </span>
                ))}
              </div>
            </div>
            <span>
              <button class="button small ghost" onClick={onPick}>Pick another picture…</button>
            </span>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ the Shape step with "Pixal3D Views"

export function ShapeViews({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const world = worldOf(doc);
  if (chosen(world, step)?.server.id !== VIEWS_SERVER) return null;
  // the step's own choice, else what the step fills in (From the Views step once that step has made views)
  const params = { ...(step.paramsFrom?.(doc) ?? {}), ...(doc.steps[step.id]?.params ?? {}) };
  const choice = shapeChoice(params);
  const now = inputsNow(world, step);
  const image = "inputs" in now ? now.inputs.image : undefined;
  const side = (doc.steps[step.id]?.side ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job): job is Job => job?.task === "3d-views-preview")
    .reverse();
  const matches = (job: Job) => {
    const p = job.params as Record<string, unknown>;
    const want = shapeParams(choice);
    if (choice.angles === "asset") return p.angles === "asset" && p.asset_id === doc.id;
    if (choice.angles === "split")
      return p.angles === "split" && p.split_image === want.split_image && p.split_layout === want.split_layout &&
        p.split_order === want.split_order;
    return p.angles === want.angles && (choice.angles === "mine"
      ? p.views === want.views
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
    // A new turnaround every time; the step keeps the seed, so Run builds from the views shown here.
    const next: AngleChoice = choice.angles === "sheet" ? { ...choice, sheet_seed: newSeed(), drop: [] } : { ...choice, drop: [] };
    void act(async () => {
      await update(doc.id, (draft) => {
        const state = stepOf(draft, step.id);
        state.params = { ...(state.params ?? {}), ...shapeParams(next) };
      });
      const created = await api.createJob({
        server: VIEWS_SERVER,
        task: "3d-views-preview",
        count: 1,
        params: { ...shapeParams(next), drop: "", subject: subjectOf(doc), asset_id: doc.id },
        inputs: next.angles === "sheet" && image ? { image } : {},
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
      <ViewsChooser
        doc={doc}
        value={choice}
        onChange={save}
        allowOne={false}
        allowSplit
        allowAsset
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
