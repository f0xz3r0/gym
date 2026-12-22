// The Picture stage's Views and Parts steps (owner, 2026-12-21: "Picture -> Views -> Parts"). Each step is one panel
// with one main button. Views: where the views come from, then a tile per view (tick to keep, Redo this view). Parts:
// the part marker: click a few points per part on the big front view, the outline appears after each click (SAM 2.1);
// the Studio finds the parts on the other views; pick what happens to each part; redraw only the picked ones.
// The files are the truth: views/<view>.png and parts/<part>/... in the asset's folder (stageFiles.ts).
import { useEffect, useRef, useState } from "preact/hooks";

import { api, type Asset, type Job } from "../api/client";
import { mergeJob, putAsset } from "../state/store";
import type { GameAsset } from "./api";
import { Picker } from "./Picker";
import { Thumb } from "./Preview";
import { act, runStep, stepOf, toast, update, worldOf } from "./state";
import { inputsNow, PENDING, type StepDef } from "./steps";
import { JobProgress } from "./ui";
import {
  ALL_VIEWS,
  angleNote,
  CHOICES,
  copyTargets,
  fileUrl,
  needsCarry,
  newPart,
  outlineWord,
  type Part,
  type PartsDoc,
  partsProblem,
  type Point,
  redrawable,
  renamed,
  SHOW_ORDER,
  type Stages,
  stagesApi,
  STAGES_SERVER,
  VIEW_LABEL,
  type ViewFile,
  type ViewName,
  viewsButton,
  withPoint,
} from "./stageFiles";

// ------------------------------------------------------------------ shared

/** The asset's stage files, loaded again when `key` changes (a job finished). */
function useStages(docId: string, key: string) {
  const [stages, setStages] = useState<Stages | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    stagesApi
      .get(docId)
      .then((value) => live && (setStages(value), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [docId, key]);
  return { stages, setStages, error };
}

const jobsOf = (doc: GameAsset, _step: StepDef, ids: string[] | undefined) => {
  const world = worldOf(doc);
  return (ids ?? []).map((id) => world.jobs.get(id)).filter((job): job is Job => !!job).reverse();
};

/** A key that changes when any of these jobs changes state (so the files are read again when one finishes). */
const jobsKey = (jobs: Job[]) => jobs.map((job) => `${job.id}:${job.status}`).join(",");

function Failed({ job }: { job: Job | undefined }) {
  if (job?.status !== "failed") return null;
  return <p class="note error">{job.error_message ?? "It failed without a message."}</p>;
}

// ------------------------------------------------------------------ Views

type Source = "sheet" | "mine" | "split";
const SOURCES: [Source, string][] = [
  ["sheet", "AI draws them from the picture"],
  ["mine", "My own pictures"],
  ["split", "One picture with all the views"],
];

export function ViewsStep({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const world = worldOf(doc);
  const params = doc.steps[step.id]?.params ?? {};
  const source = (params.angles as Source) ?? "sheet";
  const model = (params.sheet_model as string) ?? "klein";
  const quarter = Boolean(params.quarter_turns);
  const mine = parseMine(params.views);
  const jobs = jobsOf(doc, step, doc.steps[step.id]?.jobs);
  const running = jobs.find((job) => PENDING.has(job.status));
  const { stages, setStages } = useStages(doc.id, jobsKey(jobs));
  const checkAngles = params.check_angles !== false;
  useEffect(() => {   // what the job is doing now ("Drawing the back-left view (try 1 of 3)")
    if (!running) return;
    const timer = setInterval(() => void stagesApi.get(doc.id).then(setStages).catch(() => undefined), 3000);
    return () => clearInterval(timer);
  }, [doc.id, running?.id]);
  const doing = running ? stages?.progress : null;
  const views = stages?.views.views ?? [];
  const [choosing, setChoosing] = useState<"mine" | "split" | null>(null);
  const now = inputsNow(world, step);
  const hasCutout = "inputs" in now && Boolean(now.inputs.image);
  const problem =
    source === "sheet" && !hasCutout
      ? "Run Cut out background first: the views are drawn from the cut-out."
      : source === "mine" && Object.keys(mine).length < 1
        ? "Add your pictures, each with the view it shows."
        : source === "split" && !params.split_image
          ? "Pick the picture that shows the views."
          : null;

  const set = (change: Record<string, unknown>) =>
    void act(() =>
      update(doc.id, (draft) => {
        const state = stepOf(draft, step.id);
        state.params = { ...(state.params ?? {}), ...change };
      }),
    );

  function generate(only = "") {
    void act(async () => {
      await runStep(doc, step, 1, { only });
      toast(only ? `Redrawing the ${VIEW_LABEL[only as ViewName].toLowerCase()} view.` : "Making the views. You can keep working.", "good");
    });
  }

  const toggle = (view: ViewFile) => {
    const kept = views.filter((v) => (v.view === view.view ? !v.kept : v.kept)).map((v) => v.view);
    void act(async () => setStages(await stagesApi.kept(doc.id, kept)));
  };

  return (
    <div class="stage-panel views-step">
      <div class="pf-field">
        <span class="pf-label">Where the views come from</span>
        <span class="pf-seg" role="radiogroup" aria-label="Where the views come from">
          {SOURCES.map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={source === id} class={source === id ? "on" : ""}
              onClick={() => set({ angles: id })}>
              {label}
            </button>
          ))}
        </span>
      </div>

      {source === "sheet" && (
        <>
          <div class="pf-field">
            <span class="pf-label">Drawn by</span>
            <span class="pf-seg" role="radiogroup" aria-label="Drawn by">
              {([["klein", "FLUX.2-Klein · about 1 min"], ["qwen", "Qwen-Image · about 8 min, more faithful"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={model === id} class={model === id ? "on" : ""}
                  onClick={() => set({ sheet_model: id })}>
                  {label}
                </button>
              ))}
            </span>
          </div>
          <label class="check stage-check">
            <input type="checkbox" checked={quarter} onChange={(e) => set({ quarter_turns: e.currentTarget.checked })} />
            Add quarter turns <span class="muted small">front-left, front-right, back-left and back-right too (about 9 min in all)</span>
          </label>
        </>
      )}

      <label class="check stage-check">
        <input type="checkbox" checked={checkAngles} onChange={(e) => set({ check_angles: e.currentTarget.checked })} />
        Check the angles{" "}
        <span class="muted small">
          {source === "sheet"
            ? "measures which way each view faces and draws a wrong one again (up to 3 tries)"
            : "measures which way each picture faces and tells you when one is not the view you named it (about 2 min)"}
        </span>
      </label>

      {source === "mine" && (
        <div class="pf-field">
          <span class="pf-label">Your pictures</span>
          <span class="pf-help">Say which view each one shows. Pictures that are not cut out yet are cut out first.</span>
          <div class="views-row views-images">
            {Object.entries(mine).map(([view, id]) => (
              <span class="views-image" key={view}>
                <span class="thumb"><Thumb asset={world.asset(id)} /></span>
                <select aria-label="Which view this picture shows" value={view}
                  onChange={(e) => {
                    const next = { ...mine };
                    delete next[view];
                    next[e.currentTarget.value] = id;
                    set({ views: JSON.stringify(next) });
                  }}>
                  {ALL_VIEWS.map((v) => (
                    <option key={v} value={v} disabled={v !== view && v in mine}>{VIEW_LABEL[v]}</option>
                  ))}
                </select>
                <button class="button small ghost" title="Remove this picture" onClick={() => {
                  const next = { ...mine };
                  delete next[view];
                  set({ views: JSON.stringify(next) });
                }}>×</button>
              </span>
            ))}
            <button class="button small" onClick={() => setChoosing("mine")}>Add a picture…</button>
          </div>
        </div>
      )}

      {source === "split" && <SplitChooser doc={doc} params={params} set={set} onPick={() => setChoosing("split")} />}

      <div class="stage-go">
        <button class="button primary big" disabled={Boolean(problem) || Boolean(running)} title={problem ?? ""}
          onClick={() => generate()}>
          {viewsButton(source, quarter, views.length > 0)}
        </button>
        {running && <JobProgress job={running} typical={model === "qwen" ? "about 8 min" : quarter ? "about 7 min" : checkAngles ? "about 4 min" : "about 2 min"} />}
        {doing && (
          <span class="stage-doing small" role="status">
            <progress max={1} value={doing.share} aria-label="Views done so far" /> {doing.text}
          </span>
        )}
        {!running && problem && <span class="muted small">{problem}</span>}
        {!running && !problem && !views.length && <span class="muted small">A new random seed every time.</span>}
      </div>
      <Failed job={jobs[0]} />

      {views.length > 0 && (
        <div class="stage-views">
          <p class="small">
            <strong>{views.filter((v) => v.kept).length} of {views.length} views kept.</strong>{" "}
            <span class="muted">Untick a view that is cut short, mirrored or wrong. Each is saved as views/&lt;name&gt;.png.</span>
          </p>
          <div class="stage-tiles">
            {views.map((view) => (
              <div key={view.view} class={`stage-tile ${view.kept ? "on" : "off"}`}>
                <button type="button" class="stage-tile-pic" aria-pressed={view.kept} onClick={() => toggle(view)}
                  title={view.kept ? "Leave this view out" : "Use this view"}>
                  <img src={fileUrl(doc.id, view.file, view.mtime)} alt={VIEW_LABEL[view.view]} />
                  <span class="stage-tick" aria-hidden="true">{view.kept ? "✓" : ""}</span>
                </button>
                <span class="stage-tile-name">
                  {VIEW_LABEL[view.view]}
                  {view.redrawn && <span class="muted small"> · parts redrawn</span>}
                </span>
                <AngleLine view={view} />
                {source === "sheet" && hasCutout && (
                  <button class="button small ghost" disabled={Boolean(running)} onClick={() => generate(view.view)}
                    title="Draw only this view again, with a new random seed">
                    Redo this view
                  </button>
                )}
              </div>
            ))}
          </div>
          <button class="button small ghost" onClick={() => void act(() => stagesApi.reveal(doc.id))}>Open the folder</button>
        </div>
      )}

      {choosing && (
        <Picker
          kind="image"
          title={choosing === "mine" ? "Your picture of one view" : "A picture that shows several views"}
          onPick={(picked: Asset) => {
            pickInto(picked.id);
            setChoosing(null);
          }}
          onUpload={async (file) => {
            const uploaded = await api.upload(file, `${doc.name} · ${choosing === "mine" ? "view" : "views picture"}`);
            putAsset(uploaded);
            pickInto(uploaded.id);
            setChoosing(null);
          }}
          onClose={() => setChoosing(null)}
        />
      )}
    </div>
  );

  function pickInto(id: string) {
    if (choosing === "split") return set({ split_image: id });
    const free = SHOW_ORDER.find((v) => !(v in mine)) ?? "front";
    set({ views: JSON.stringify({ ...mine, [free]: id }) });
  }
}

/** A view's measured angle under its tile, or a warning when it does not face the way it is named. */
function AngleLine({ view }: { view: ViewFile }) {
  const note = angleNote(view);
  if (!note) return null;
  return <span class={`stage-angle small${note.bad ? " bad" : " muted"}`} title={note.title}>{note.bad ? "⚠ " : ""}{note.text}</span>;
}

function parseMine(value: unknown): Record<string, string> {
  try {
    const data = JSON.parse(String(value || "{}")) as Record<string, string>;
    return typeof data === "object" && data ? data : {};
  } catch {
    return {};
  }
}

function SplitChooser({ doc, params, set, onPick }: {
  doc: GameAsset;
  params: Record<string, unknown>;
  set: (change: Record<string, unknown>) => void;
  onPick: () => void;
}) {
  const asset = params.split_image ? worldOf(doc).asset(String(params.split_image)) : undefined;
  const layout = (params.split_layout as string) ?? "auto";
  const order = String(params.split_order ?? "front,back,left,right").split(",").map((v) => v.trim());
  while (order.length < 4) order.push("");
  return (
    <div class="pf-field">
      <span class="pf-label">The picture</span>
      <span class="pf-help">One picture that shows the object from several sides, such as a 2 × 2 turnaround.</span>
      {asset ? (
        <div class="split-choose">
          <span class="thumb"><Thumb asset={asset} /></span>
          <div>
            <span class="pf-seg" role="radiogroup" aria-label="How the views are laid out">
              {([["auto", "Work it out ★"], ["grid", "2 × 2 grid"], ["row", "4 in a row"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={layout === id} class={layout === id ? "on" : ""}
                  onClick={() => set({ split_layout: id })}>{label}</button>
              ))}
            </span>
            <div class="split-order">
              {order.slice(0, 4).map((view, index) => (
                <label key={index}>
                  <span class="muted small">Part {index + 1}</span>
                  <select value={view} onChange={(e) => {
                    const next = [...order];
                    next[index] = e.currentTarget.value;
                    set({ split_order: next.slice(0, 4).join(",") });
                  }}>
                    {ALL_VIEWS.map((v) => <option key={v} value={v}>{VIEW_LABEL[v]}</option>)}
                    <option value="">Not used</option>
                  </select>
                </label>
              ))}
            </div>
            <button class="button small ghost" onClick={onPick}>Pick another picture…</button>
          </div>
        </div>
      ) : (
        <span><button class="button" onClick={onPick}>Pick the picture…</button></span>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Parts

/** Mask pictures, loaded once per file version. */
const masks = new Map<string, HTMLImageElement>();
function maskImage(url: string, onLoad: () => void): HTMLImageElement | null {
  const found = masks.get(url);
  if (found) return found.complete ? found : null;
  const image = new Image();
  image.onload = onLoad;
  image.src = url;
  masks.set(url, image);
  return null;
}

/** Each part's outline on a view, tinted in its colour (the active one stronger, with its edge). */
function drawOutlines(canvas: HTMLCanvasElement, assetId: string, parts: Part[], view: ViewName, active: string | null,
  width: number, height: number, again: () => void, points = true) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const s = scratch.getContext("2d")!;
  for (const part of parts) {
    const stamp = part.files?.[view]?.mask;
    if (!stamp) continue;
    const image = maskImage(fileUrl(assetId, `parts/${part.key}/mask-${view}.png`, stamp), again);
    if (!image) continue;
    // the mask is white on black: keep the white as the part's colour
    s.clearRect(0, 0, width, height);
    s.globalCompositeOperation = "source-over";
    s.drawImage(image, 0, 0, width, height);
    const data = s.getImageData(0, 0, width, height);
    const [r, g, b] = hex(part.color);
    const on = part.key === active;
    const inside = new Uint8Array(width * height);
    for (let i = 0; i < inside.length; i++) inside[i] = data.data[i * 4]! > 127 ? 1 : 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const k = i * 4;
        // the edge (an inside pixel next to an outside one) is solid, so even an orange part on an orange body shows
        const edge = inside[i] && (x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
          !inside[i - 1] || !inside[i + 1] || !inside[i - width] || !inside[i + width]);
        data.data[k] = r;
        data.data[k + 1] = g;
        data.data[k + 2] = b;
        data.data[k + 3] = edge ? 255 : inside[i] ? (on ? 110 : 70) : 0;
      }
    s.putImageData(data, 0, 0);
    ctx.drawImage(scratch, 0, 0);
  }
  if (!points) return;
  const part = parts.find((p) => p.key === active);
  for (const [x, y, positive] of part?.points[view] ?? []) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, width / 90), 0, Math.PI * 2);
    ctx.fillStyle = positive ? "#ffffff" : "#1a1f29";
    ctx.fill();
    ctx.lineWidth = Math.max(2, width / 300);
    ctx.strokeStyle = positive ? part!.color : "#ff5a4f";
    ctx.stroke();
    ctx.fillStyle = positive ? part!.color : "#ffffff";
    ctx.font = `bold ${Math.max(9, width / 55)}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(positive ? "+" : "–", x, y + 0.5);
  }
}

const hex = (colour: string): [number, number, number] => {
  const n = parseInt(colour.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function PartsStep({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const stepJobs = jobsOf(doc, step, doc.steps[step.id]?.jobs);
  const side = jobsOf(doc, step, doc.steps[step.id]?.side).filter((job) => job.task === "image-parts-carry");
  const redrawing = stepJobs.find((job) => PENDING.has(job.status));
  const carrying = side.find((job) => PENDING.has(job.status));
  const { stages, setStages, error } = useStages(doc.id, jobsKey([...stepJobs, ...side]));
  const [active, setActive] = useState<string | null>(null);
  const [view, setView] = useState<ViewName | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const views = stages?.views.views ?? [];
  const parts = stages?.parts.parts ?? [];
  const source = stages?.parts.source_view ?? "front";
  const shown = view && views.some((v) => v.view === view) ? view : views.some((v) => v.view === source) ? source : views[0]?.view;
  const current = views.find((v) => v.view === shown);
  const activePart = parts.find((p) => p.key === active) ?? parts[0];
  const problem = partsProblem(parts);

  if (error) return <p class="note error">{error}</p>;
  if (!stages) return <p class="muted">Reading the views…</p>;
  if (!views.length)
    return <p class="note">Make the views first (the step before this one): the parts are marked on the front view.</p>;

  async function save(next: Part[], extra: Partial<PartsDoc> = {}) {
    const doc2: PartsDoc = { ...stages!.parts, ...extra, parts: next };
    setStages({ ...stages!, parts: doc2 });
    const problem2 = partsProblem(next);
    if (problem2) return; // shown under the list; saved once it is fixed
    setStages(await stagesApi.saveParts(doc.id, doc2));
  }

  function addPart() {
    const part = newPart(parts);
    setActive(part.key);
    void act(() => save([...parts, part]));
  }

  async function click(point: Point) {
    if (!shown) return;
    let list = parts;
    let part = activePart;
    if (!part) {
      part = newPart(parts);
      list = [...parts, part];
      setActive(part.key);
    }
    const before = part.points[shown] ?? [];
    const next = withPoint(part, shown, point);
    const changed = list.map((p) => (p.key === part!.key ? next : p));
    setStages({ ...stages!, parts: { ...stages!.parts, parts: changed } });
    setBusy(masksReady.has(doc.id) ? "Drawing the outline…" : "Starting the outline model (first click only, a few seconds)…");
    await act(async () => {
      await stagesApi.saveParts(doc.id, { ...stages!.parts, parts: changed });
      const answer = await stagesApi.outline(doc.id, {
        view: shown!,
        part: next.key,
        points: next.points[shown!] ?? [],
        use_box: shown !== source && (before.length > 0 || Boolean(part!.files?.[shown!]?.mask)),
      });
      masksReady.add(doc.id);
      setStages(answer);
    });
    setBusy(null);
  }

  function carry() {
    void act(async () => {
      const created = await api.createJob({
        server: STAGES_SERVER, task: "image-parts-carry", count: 1, params: { asset_id: doc.id }, inputs: {}, dependencies: {},
      });
      mergeJob(created);
      await update(doc.id, (draft) => {
        const state = stepOf(draft, step.id);
        state.side = [...(state.side ?? []), created.id];
      });
    });
  }

  function redraw(only = "") {
    void act(async () => {
      await runStep(doc, step, 1, { only });
      toast(only ? "Redrawing that part again with a new seed." : "Redrawing the picked parts. You can keep working.", "good");
    });
  }

  const toCarry = needsCarry(stages.parts, views.map((v) => v.view));
  const picked = redrawable(stages.parts);
  const marked = parts.filter((p) => p.files?.[source]?.mask).length;

  return (
    <div class="stage-panel parts-step">
      <ol class="parts-how">
        <li class={marked ? "done" : "now"}><span>Click on a part of the {VIEW_LABEL[source].toLowerCase()} view. A few clicks per part; shift-click or right-click where it is <i>not</i>.</span></li>
        <li class={toCarry || !marked ? (marked ? "now" : "") : "done"}>Find the parts on the other views, and fix any view by clicking on it.</li>
        <li class={picked.length ? "now" : ""}>Choose what happens to each part, then redraw the picked ones.</li>
      </ol>

      <div class="marker">
        <div class="marker-main">
          {current && (
            <Marker
              doc={doc}
              view={current}
              parts={parts}
              active={activePart?.key ?? null}
              onClick={(p) => void click(p)}
              redraw={() => setTick((t) => t + 1)}
            />
          )}
          <p class="marker-status small" aria-live="polite">
            {busy ?? (shown === source
              ? activePart ? <>Marking <b style={{ color: activePart.color }}>{activePart.name}</b> on the {VIEW_LABEL[source].toLowerCase()} view. Click again on a dot to remove it.</> : "Click on the picture to start the first part."
              : activePart ? <>Fixing <b style={{ color: activePart.color }}>{activePart.name}</b> on the {VIEW_LABEL[shown!].toLowerCase()} view: {activePart.files?.[shown!]?.mask ? "your clicks replace the found outline." : activePart.outlines[shown!] === "hidden" ? "it can't be seen from here. If you do see it, click on it." : "it was not found here. Click on it to add it."}</> : "Pick a part to fix on this view.")}
          </p>
          <div class="marker-strip" role="tablist" aria-label="Views">
            {views.map((v) => (
              <ViewThumb key={v.view} doc={doc} view={v} parts={parts} active={activePart ?? null} source={source}
                on={v.view === shown} onPick={() => setView(v.view)} redraw={() => setTick((t) => t + 1)} />
            ))}
          </div>
          <div class="stage-go">
            <button class={`button${toCarry ? " primary" : ""}`} disabled={!marked || Boolean(carrying) || Boolean(problem)}
              onClick={carry} title={!marked ? "Mark a part on the front view first" : ""}>
              {parts.some((p) => Object.keys(p.outlines).length > 1) ? "Find the parts on the other views again" : "Find the parts on the other views"}
            </button>
            {carrying && <JobProgress job={carrying} typical="about 15 s a view" />}
            {!carrying && stages.parts.stale_views?.length > 0 && marked > 0 && (
              <span class="note warn small">The views changed since the parts were found: find them again.</span>
            )}
          </div>
          <Failed job={side[0]} />
        </div>

        <aside class="parts-list" aria-label="Parts">
          <div class="parts-list-head">
            <h4>Parts</h4>
            <button class="button small" onClick={addPart}>+ Add a part</button>
          </div>
          {!parts.length && <p class="muted small">No parts yet. Click on the picture, or add one.</p>}
          {parts.map((part, index) => (
            <PartRow key={`${index}`} doc={doc} part={part} parts={parts} active={part.key === activePart?.key}
              onActive={() => setActive(part.key)}
              onChange={(next) => void act(() => save(parts.map((p, i) => (i === index ? next : p))))}
              onRename={(name) => {
                const next = renamed(parts, index, name);
                if (active === part.key) setActive(next[index]!.key);
                void act(() => save(next));
              }}
              onRemove={() => void act(() => save(parts.filter((_, i) => i !== index)))}
              onRetry={() => redraw(part.key)}
              onPutBack={() => void act(async () => setStages(await stagesApi.putBack(doc.id, part.key)))}
              views={views.map((v) => v.view)}
              busy={Boolean(redrawing)}
            />
          ))}
          {problem && <p class="note error small">{problem}</p>}
        </aside>
      </div>

      <div class="stage-go stage-main">
        <button class="button primary big" disabled={!picked.length || Boolean(redrawing) || Boolean(problem)}
          title={!picked.length ? 'Set a part to "Redraw it" first' : ""} onClick={() => redraw()}>
          {picked.length ? `Redraw picked parts (${picked.length})` : "Redraw picked parts"}
        </button>
        {redrawing && <JobProgress job={redrawing} typical={`about ${Math.max(1, picked.length * views.length) * 40} s`} />}
        {!redrawing && picked.length > 0 && (
          <span class="muted small">Each picked part is drawn again on every view it is on; nothing else in the pictures changes.</span>
        )}
      </div>
      <Failed job={stepJobs[0]} />
    </div>
  );
}

const masksReady = new Set<string>();

function Marker({ doc, view, parts, active, onClick, redraw }: {
  doc: GameAsset;
  view: ViewFile;
  parts: Part[];
  active: string | null;
  onClick: (point: Point) => void;
  redraw: () => void;
}) {
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (canvas.current && size) drawOutlines(canvas.current, doc.id, parts, view.view, active, size[0], size[1], redraw);
  });
  const at = (event: MouseEvent): [number, number] | null => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!size) return null;
    return [((event.clientX - box.left) / box.width) * size[0], ((event.clientY - box.top) / box.height) * size[1]];
  };
  return (
    <div class="marker-stage">
      <div class="marker-pic"
        onClick={(e) => {
          const p = at(e);
          if (p) onClick([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, !e.shiftKey]);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const p = at(e);
          if (p) onClick([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, false]);
        }}>
        <img ref={img} src={fileUrl(doc.id, view.file, view.mtime)} alt={`${VIEW_LABEL[view.view]} view`} draggable={false}
          onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
    </div>
  );
}

function ViewThumb({ doc, view, parts, active, source, on, onPick, redraw }: {
  doc: GameAsset;
  view: ViewFile;
  parts: Part[];
  active: Part | null;
  source: ViewName;
  on: boolean;
  onPick: () => void;
  redraw: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (canvas.current && size) drawOutlines(canvas.current, doc.id, parts, view.view, active?.key ?? null, size[0], size[1], redraw, false);
  });
  const word = active ? outlineWord(active, view.view, source) : "";
  const state = active && view.view !== source ? active.outlines[view.view] : undefined;
  const check = active?.checks?.[view.view];
  const why = check && (state === "unsure" || state === "placed" || state === "carried")
    ? `${check.reason}${check.confidence ? ` (${Math.round(check.confidence * 100)} % sure)` : ""}` : "";
  return (
    <button type="button" role="tab" aria-selected={on} class={`marker-thumb${on ? " on" : ""}`} onClick={onPick}
      title={view.view === source ? "The view you mark the parts on" : why ? `${active!.name}: ${why}` : "Show this view to check or fix its outlines"}>
      <span class="marker-thumb-pic">
        <img src={fileUrl(doc.id, view.file, view.mtime)} alt="" onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
        <canvas ref={canvas} aria-hidden="true" />
      </span>
      <span class="marker-thumb-name">{VIEW_LABEL[view.view]}</span>
      {active && <span class={`marker-thumb-word${state === "unsure" ? " bad" : /^(not|can't)/.test(word) ? " muted" : ""}`}>{word}</span>}
    </button>
  );
}

function PartRow({ doc, part, parts, active, onActive, onChange, onRename, onRemove, onRetry, onPutBack, views, busy }: {
  doc: GameAsset;
  part: Part;
  parts: Part[];
  active: boolean;
  onActive: () => void;
  onChange: (part: Part) => void;
  onRename: (name: string) => void;
  onRemove: () => void;
  onRetry: () => void;
  onPutBack: () => void;
  views: ViewName[];
  busy: boolean;
}) {
  const [name, setName] = useState(part.name);
  const [prompt, setPrompt] = useState(part.prompt);
  const [compare, setCompare] = useState<"after" | "before">("after");
  useEffect(() => setName(part.name), [part.name]);
  useEffect(() => setPrompt(part.prompt), [part.prompt]);
  const targets = copyTargets(parts, part);
  const on = views.filter((v) => part.files?.[v]?.mask).length;
  const redrawn = views.filter((v) => part.files?.[v]?.part && part.files?.[v]?.before);
  const clicks = Object.values(part.points).reduce((n, list) => n + (list?.length ?? 0), 0);
  return (
    <div class={`part-row${active ? " on" : ""}`} style={{ "--part": part.color }} onClick={onActive}>
      <div class="part-row-head">
        <button type="button" class="part-swatch" aria-label={`Mark ${part.name}`} aria-pressed={active} onClick={onActive} />
        <input class="part-name" value={name} aria-label="Part name" maxLength={40}
          onInput={(e) => setName(e.currentTarget.value)}
          onBlur={() => name.trim() && name !== part.name && onRename(name.trim())}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} />
        <button type="button" class="button small ghost" title="Remove this part" aria-label={`Remove ${part.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}>×</button>
      </div>
      <span class="muted small part-facts">
        {clicks ? `${clicks} click${clicks === 1 ? "" : "s"}` : "no clicks yet"} · on {on} of {views.length} views
      </span>
      <span class="pf-seg part-choice" role="radiogroup" aria-label={`What happens to ${part.name}`}>
        {CHOICES.map((choice) => (
          <button key={choice.id} type="button" role="radio" aria-checked={part.choice === choice.id} title={choice.hint}
            class={part.choice === choice.id ? "on" : ""}
            disabled={(choice.id === "same" || choice.id === "mirror") && !targets.length}
            onClick={() => onChange({ ...part, choice: choice.id, of: choice.id === "same" || choice.id === "mirror" ? part.of || targets[0]?.key || "" : "" })}>
            {choice.label}
          </button>
        ))}
      </span>
      {(part.choice === "same" || part.choice === "mirror") && (
        <label class="part-of">
          <span class="small">{part.choice === "same" ? "The same as" : "A mirror of"}</span>
          <select value={part.of} onChange={(e) => onChange({ ...part, of: e.currentTarget.value })}>
            {targets.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select>
        </label>
      )}
      {part.choice === "redraw" && (
        <label class="part-prompt">
          <span class="small">What to change <span class="muted">(optional)</span></span>
          <textarea rows={2} value={prompt} placeholder="e.g. a chunkier tyre with a silver hub"
            onInput={(e) => setPrompt(e.currentTarget.value)}
            onBlur={() => prompt !== part.prompt && onChange({ ...part, prompt })} />
        </label>
      )}
      {redrawn.length > 0 && (
        <div class="part-compare">
          <span class="pf-seg" role="radiogroup" aria-label="Before or after">
            {(["before", "after"] as const).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={compare === id} class={compare === id ? "on" : ""}
                onClick={(e) => { e.stopPropagation(); setCompare(id); }}>
                {id === "before" ? "Before" : "After"}
              </button>
            ))}
          </span>
          <div class="part-compare-pics">
            {redrawn.map((v) => (
              <figure key={v}>
                <img alt={`${part.name}, ${VIEW_LABEL[v]}, ${compare}`}
                  src={fileUrl(doc.id, `parts/${part.key}/${compare === "after" ? v : `before-${v}`}.png`, part.files?.[v]?.[compare === "after" ? "part" : "before"])} />
                <figcaption class="muted small">{VIEW_LABEL[v]}</figcaption>
              </figure>
            ))}
          </div>
          <div class="part-compare-actions">
            {part.choice === "redraw" && (
              <button class="button small" disabled={busy} onClick={(e) => { e.stopPropagation(); onRetry(); }}
                title="Draw this part again with a new seed, from the original">
                Retry
              </button>
            )}
            <button class="button small ghost" onClick={(e) => { e.stopPropagation(); onPutBack(); }}>Put the original back</button>
          </div>
        </div>
      )}
    </div>
  );
}
