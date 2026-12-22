// One pipeline step: what it does, its model and settings, its results, and
// buttons that start work right here.
import { useEffect, useState } from "preact/hooks";

import { api, type Asset, type Server } from "../api/client";
import { putAsset } from "../state/store";
import { countFields, ParamsForm, type Texts } from "../components/ParamsForm";
import { explain } from "./explain";
import type { GameAsset } from "./api";
import { RealSizeFields } from "./GodotCard";
import { Picker } from "./Picker";
import { RegenPanel } from "./RegenParts";
import { CleanPanel } from "./CleanShapes";
import { ShapeViews } from "./ViewsChooser";
import { PartsStep, ViewsStep } from "./ImageStages";
import { Thumb } from "./Preview";
import {
  act,
  addExisting,
  assetText,
  cancelJob,
  ensureDescription,
  retryJob,
  runStep,
  setIncluded,
  setParams,
  setReference,
  setReferenceMode,
  setRigReady,
  setServer,
  toast,
  update,
  upload,
  usePrompt,
  worldOf,
  writePrompt,
  WRITER,
} from "./state";
import {
  candidates,
  chosen,
  conceptAsIs,
  conceptReference,
  effective,
  referenceMode,
  type ReferenceMode,
  rigPose,
  rigReady,
  inputsNow,
  sizePrompt,
  paramsFor,
  PENDING,
  picked,
  results,
  importAnchor,
  sources,
  status,
  stepJobs,
  type StepDef,
} from "./steps";
import { ConfirmButton, Dot, JobProgress, RunningChip, StatusChip } from "./ui";
import { deleteResults, describeOutcome, megabytes, protectedFor } from "./cleanup";

/** Descriptions typed but maybe not saved yet, by game asset. */
const promptDrafts = new Map<string, string>();

export interface Selection {
  step: string;
  asset: string;
}

export function StepCard({
  doc,
  step,
  number,
  selected,
  onSelect,
}: {
  doc: GameAsset;
  step: StepDef;
  number: number;
  selected: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  const world = worldOf(doc);
  const state = status(world, step);
  const jobs = stepJobs(world, step);
  const running = jobs.filter((job) => PENDING.has(job.status));
  const latest = jobs[0];
  const list = results(world, step);
  const current = picked(world, step);
  const options = candidates(effective(world, step), world.servers);
  const choice = chosen(world, step);
  const [texts, setTexts] = useState<Texts>({});
  const [adding, setAdding] = useState(false);
  const [variations, setVariations] = useState(1);
  const [starting, setStarting] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [chosenIds, setChosenIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const locked = protectedFor(world);   // also what other game assets and scene plans use (finding 18)

  if (state === "off")
    return (
      <section class="step off" id={`step-${step.id}`}>
        <header class="step-head">
          <span class="step-number">{number}</span>
          <div class="step-title">
            <h3>{step.title} <span class="chip">Optional, not included</span></h3>
            <p class="step-lead">{step.blurb}</p>
            <p class="muted small">This step is not part of this asset's plan yet. Include it to run it, try its models
              and change its settings.</p>
          </div>
          <button class="button primary" onClick={() => void act(() => setIncluded(doc, step, true))}>
            Include this step
          </button>
        </header>
      </section>
    );

  const now = inputsNow(world, step);
  const missing = "missing" in now ? now.missing : undefined;
  // the Picture stage's Views and Parts steps: their own panel holds the choices and the one main button (2026-12-21)
  const custom = step.id === "views" || step.id === "imgparts";
  const failedJob = latest?.status === "failed" ? latest : undefined;

  async function run() {
    setStarting(true);
    const started = await act(async () => {
      // A description typed but not yet saved is saved first, so the run uses it.
      const draft = promptDrafts.get(doc.id);
      const latest =
        step.id === "concept" && draft !== undefined && draft !== doc.prompt
          ? await update(doc.id, (next) => void (next.prompt = draft))
          : doc;
      // never draw a concept from the short idea alone: write the detailed description first (not needed with a
      // reference picture: "pose" has its own fixed prompt, "as is" generates nothing)
      const ready =
        step.id === "concept" && !conceptReference(latest)
          ? await ensureDescription(latest, (text) => toast(text, "good"))
          : latest;
      return runStep(ready, step, step.id === "concept" ? variations : 1);
    });
    setStarting(false);
    if (started && started.length === 0) toast(`${step.title}: your picture is used as it is.`, "good");
    else if (started) toast(`${step.title}: started. You can keep working; it runs in the background.`, "good");
  }

  return (
    <section class={`step state-${state}`} id={`step-${step.id}`}>
      <header class="step-head">
        <span class="step-number">{state === "done" ? "✓" : number}</span>
        <div class="step-title">
          <h3>
            {step.title}{" "}
            {/* the Views and Parts panels show their own bar with a better estimate: one number on screen */}
            {state === "running" && running[0] && !custom ? (
              <RunningChip job={running.find((job) => job.status === "running") ?? running[0]} typical={step.typical} />
            ) : (
              <StatusChip status={state} />
            )}
          </h3>
          <p class="step-lead">{step.blurb}</p>
          <p class="step-facts">
            {Object.values(sources(world, step)).some(Boolean) && (
              <span>Starts from: <b>{Object.values(sources(world, step)).flatMap((source) => (source ? [source.title] : [])).join(", ")}</b></span>
            )}
            {step.userInput && <span>Starts from: <b>{step.userInput.label.toLowerCase()}</b></span>}
            <span>Makes: <b>{MAKES[step.produces]}</b></span>
            <span>Takes: <b>{step.typical}</b></span>
          </p>
        </div>
        {step.optional && (
          <button
            class="button small ghost"
            title="Leave this optional step out of this asset's plan (you can include it again)"
            onClick={() => void act(() => setIncluded(doc, step, false))}
          >
            Leave out
          </button>
        )}
      </header>

      {step.id === "concept" && <ConceptPrompt doc={doc} />}
      {step.userInput && <UserInput doc={doc} step={step} />}
      {step.id === "views" && <ViewsStep doc={doc} step={step} />}
      {step.id === "imgparts" && <PartsStep doc={doc} step={step} />}
      {!custom && options.length > 1 && choice && (
        <ModelCards
          options={options}
          current={choice.server.id}
          onPick={(id) => void act(() => setServer(doc, step, id))}
        />
      )}

      {step.id === "regen" && <RegenPanel doc={doc} step={step} />}
      {step.id === "clean" && <CleanPanel doc={doc} step={step} />}
      {step.id === "shape" && <ShapeViews doc={doc} step={step} />}


      {choice && (choice.server.state === "unavailable" || choice.server.state === "error") && state !== "done" && (
        <p class="muted small">
          {choice.server.title} is not running right now. Jobs you start wait until it is (start it with Assets Studio.vbs).
        </p>
      )}

      {choice && !custom && (
        <Settings
          step={step}
          server={choice.server.id}
          modelTitle={modelName(choice.server.title)}
          values={paramsFor(world, step, choice.task)}
          schema={choice.task.params_schema}
          texts={texts}
          onChange={(values, nextTexts) => {
            setTexts(nextTexts);
            void act(() => setParams(doc, step, values));
          }}
          onReset={() => {
            setTexts({});
            void act(() => setParams(doc, step, {}));
          }}
          sourcesText={Object.entries(sources(world, step))
            .map(([role, source]) => `${role} ← ${source?.title ?? "nothing"}`)
            .join(" · ")}
        />
      )}

      {!custom && running.map((job) => (
        <div class="job-line" key={job.id}>
          <JobProgress job={job} typical={step.typical} />
          <button class="button small ghost" onClick={() => void act(() => cancelJob(job))}>
            Cancel
          </button>
        </div>
      ))}

      {state === "stale" && (
        <p class="note warn">
          This result was made from an older version of an earlier step. Run it again to bring it up to date, or keep it as it is.
        </p>
      )}
      {failedJob && running.length === 0 && !custom && (
        <div class="note error">
          <b>Last run failed.</b> {failedJob.error_message ?? "No details were given."}
          <div class="note-actions">
            <button class="button small" onClick={() => void act(() => retryJob(doc, step, failedJob))}>
              Try again
            </button>
          </div>
        </div>
      )}
      {state === "skipped" && (
        <p class="note">
          Not needed: <b>{importAnchor(world)?.title}</b> already has a model you brought in, so this step is passed over.
          You can still run it by hand.
        </p>
      )}
      {state === "blocked" && !custom && (
        <p class="note">
          {missing ? <>Needs a result from <b>{missing.title}</b> first.</> : "Turn on an earlier step that this one can build from."}
        </p>
      )}
      {state === "nomodel" && (
        <p class="note warn">
          The model for this step is not set up. See OWNER-GUIDE.md, section 3.
        </p>
      )}

      {!custom && <footer class="step-actions">
        <button
          class="button primary"
          disabled={starting || state === "blocked" || state === "nomodel" || (state === "running" && step.id !== "concept")}
          title={state === "running" && step.id !== "concept" ? "Already running" : undefined}
          onClick={() => void run()}
        >
          {starting
            ? "Starting…"
            : step.id === "concept" && conceptAsIs(doc)
              ? "Use my picture"
              : list.length || jobs.length
                ? `Run ${step.title} again`
                : `Run ${step.title}`}
        </button>
        {step.id === "concept" && (
          <label class="inline">
            <select value={variations} onChange={(event) => setVariations(Number(event.currentTarget.value))}>
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  {value === 1 ? "1 image" : `${value} images`}
                </option>
              ))}
            </select>
          </label>
        )}
        {choice && options.length <= 1 && (
          <span class="inline muted model-name">
            <Dot state={choice.server.state} /> {modelName(choice.server.title)}
          </span>
        )}
        <span class="spacer" />
        {list.length > 1 && !selecting && (
          <button class="button small ghost" title="Choose results to delete" onClick={() => setSelecting(true)}>
            Delete results…
          </button>
        )}
        {(step.produces === "image" || step.produces === "mesh") && (
          <button class="button small ghost" title={step.produces === "mesh"
              ? "Use a model made outside the pipeline (.glb, .gltf, .fbx, .obj or .blend; from the Library or a file). " +
                "Earlier steps without a result are then passed over."
              : undefined} onClick={() => setAdding(true)}>
            Use my own file…
          </button>
        )}
      </footer>}

      {list.length > 0 && <h4 class="results-head">Results <span class="muted small">(click one to see it; the ringed one goes on to the next step)</span></h4>}
      {list.length > 0 && (
        <div class="results" role="list" aria-label={`${step.title} results`}>
          {list.map(({ asset }) => {
            const isPick = current?.asset.id === asset.id;
            const isSelected = selected?.asset === asset.id;
            const isLocked = locked.has(asset.id);
            const isChosen = chosenIds.has(asset.id);
            return (
              <button
                key={asset.id}
                role="listitem"
                class={`result${isPick ? " picked" : ""}${isSelected && !selecting ? " selected" : ""}${
                  selecting ? (isLocked ? " locked" : isChosen ? " chosen" : " choosable") : ""}`}
                title={selecting
                  ? isLocked ? "In use: this result or one made from it is picked, so it stays" : "Click to mark for deletion"
                  : isPick ? "Used for the next step" : "Click to preview"}
                onClick={() => {
                  if (!selecting) return onSelect({ step: step.id, asset: asset.id });
                  if (isLocked) return;
                  setChosenIds((now) => {
                    const next = new Set(now);
                    if (next.has(asset.id)) next.delete(asset.id);
                    else next.add(asset.id);
                    return next;
                  });
                }}
              >
                <span class="thumb">
                  <Thumb asset={asset} />
                </span>
                {isPick && <span class="pick-badge">Using</span>}
                {selecting && !isLocked && <span class={`select-box${isChosen ? " on" : ""}`}>{isChosen ? "✓" : ""}</span>}
                {selecting && isLocked && <span class="select-lock" aria-label="In use">🔒</span>}
              </button>
            );
          })}
        </div>
      )}
      {selecting && (
        <div class="select-bar">
          <button class="button small" onClick={() =>
            setChosenIds(new Set(list.filter((r) => !locked.has(r.asset.id)).map((r) => r.asset.id)))}>
            Select all not in use
          </button>
          {chosenIds.size > 0 && (
            <button class="button small ghost" onClick={() => setChosenIds(new Set())}>Clear</button>
          )}
          <span class="spacer" />
          <span class="muted small">
            {chosenIds.size} selected · {megabytes(list.filter((r) => chosenIds.has(r.asset.id))).toFixed(0)} MB
          </span>
          <ConfirmButton
            class="small"
            label={deleting ? "Deleting…" : `Delete ${chosenIds.size}`}
            confirm={`Delete ${chosenIds.size} for good? Click again`}
            onConfirm={() => {
              if (!chosenIds.size || deleting) return;
              setDeleting(true);
              void act(async () => {
                const items = list.filter((r) => chosenIds.has(r.asset.id)).map((r) => ({ step, asset: r.asset }));
                const outcome = await deleteResults(doc, items);
                toast(describeOutcome(outcome, `from ${step.title}`), outcome.failed.length ? "error" : "good");
              }).finally(() => {
                setDeleting(false);
                setChosenIds(new Set());
                setSelecting(false);
              });
            }}
          />
          <button class="button small ghost" onClick={() => { setSelecting(false); setChosenIds(new Set()); }}>Done</button>
        </div>
      )}

      {adding && (
        <Picker
          kind={step.produces}
          title={`Use your own ${step.produces === "image" ? "image" : "3D model"} for “${step.title}”`}
          onPick={(asset: Asset) => {
            void act(() => addExisting(doc, step, asset));
            onSelect({ step: step.id, asset: asset.id });
          }}
          onUpload={(file) => upload(doc, step, file)}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}

function Settings({
  step,
  server,
  modelTitle,
  schema,
  values,
  texts,
  onChange,
  onReset,
  sourcesText,
}: {
  step: StepDef;
  server: string;
  modelTitle: string;
  schema: Record<string, unknown>;
  values: Record<string, unknown>;
  texts: Texts;
  onChange: (values: Record<string, unknown>, texts: Texts) => void;
  onReset: () => void;
  sourcesText: string;
}) {
  const [more, setMore] = useState(false);
  const info = (name: string) => explain(server, name);
  const front = countFields(schema, values, true, info);
  const rest = countFields(schema, values, false, info);
  return (
    <div class="settings">
      <div class="settings-head">
        <h4>Settings for {modelTitle}</h4>
        <span class="muted small">The recommended values are set. Change one only to test something.</span>
        <span class="spacer" />
        <button class="button small" onClick={onReset}>
          Reset to recommended
        </button>
      </div>
      {front + rest === 0 && <p class="muted">This model has no settings to change. Press Run.</p>}
      <div class="settings-list">
        <ParamsForm schema={schema} values={values} texts={texts} primary={true} onChange={onChange} explain={info} />
        {more && (
          <ParamsForm schema={schema} values={values} texts={texts} primary={false} onChange={onChange} explain={info} />
        )}
      </div>
      {rest > 0 && (
        <button class="button small more-toggle" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "Fewer settings" : `More settings (${rest})`}
        </button>
      )}
      {sourcesText && <p class="muted small">Uses: {sourcesText}</p>}
      {step.heavy && <p class="muted small">Heavy step: it waits for other heavy steps to finish, so memory never runs out.</p>}
    </div>
  );
}

const MAKES: Record<StepDef["produces"], string> = { image: "a picture", mesh: "a 3D model", video: "a video" };

/** "TRELLIS.2 · recommended textured shapes" -> "TRELLIS.2". */
export function modelName(title: string) {
  return title.split(" · ")[0] ?? title;
}

function modelTag(title: string, index: number) {
  const text = title.toLowerCase();
  if (index === 0 || /recommended/.test(text)) return { label: "Recommended", tone: "good" };
  if (/fast/.test(text)) return { label: "Fast", tone: "info" };
  if (/trial/.test(text)) return { label: "Trial", tone: "warn" };
  return { label: "Alternative", tone: "plain" };
}

/** The models a step can use, as cards: each is a different AI, so the choice is laid out, not hidden in a list. */
function ModelCards({
  options,
  current,
  onPick,
}: {
  options: { server: Server }[];
  current: string;
  onPick: (id: string) => void;
}) {
  return (
    <div class="models">
      <div class="models-head">
        <h4>Which model</h4>
        <span class="muted small">Each one is a different AI. Every run is kept, so you can try several and compare.</span>
      </div>
      <div class="model-grid" role="radiogroup" aria-label="Model">
        {options.map(({ server }, index) => {
          const [name, ...rest] = server.title.split(" · ");
          const tag = modelTag(server.title, index);
          const down = server.state === "unavailable" || server.state === "error";
          const blurb = rest.join(" · ").replace(/\s*\((recommended|alternative)\)\s*/i, " ").trim();
          return (
            <button
              key={server.id}
              type="button"
              role="radio"
              aria-checked={server.id === current}
              class={`model-card${server.id === current ? " on" : ""}`}
              onClick={() => onPick(server.id)}
            >
              <span class="model-top">
                <Dot state={server.state} />
                <b>{name}</b>
                <span class={`model-tag tone-${tag.tone}`}>{tag.label}</span>
              </span>
              {blurb && <span class="model-blurb">{blurb.charAt(0).toUpperCase() + blurb.slice(1)}</span>}
              {down && <span class="model-down">Not running now: a job waits until it starts</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The description for the concept image, with the local prompt writer. */
function ConceptPrompt({ doc }: { doc: GameAsset }) {
  const world = worldOf(doc);
  const [text, setText] = useState(doc.prompt || doc.idea);
  const [idea, setIdea] = useState(doc.idea);
  const [written, setWritten] = useState<{ id: string; text: string } | null>(null);
  const writer = world.servers.find((server) => server.id === WRITER);
  const writerJobs = (doc.steps.prompt?.jobs ?? [])
    .map((id) => world.jobs.get(id))
    .filter((job) => job !== undefined)
    .reverse();
  const pending = writerJobs.find((job) => PENDING.has(job.status));
  const done = writerJobs.find((job) => job.status === "succeeded");
  const failed = writerJobs[0]?.status === "failed" ? writerJobs[0] : undefined;
  const writtenAsset = done?.outputs[0] ? world.asset(done.outputs[0]) : undefined;

  useEffect(() => setText(doc.prompt || doc.idea), [doc.prompt]);
  useEffect(() => {
    if (!writtenAsset) return;
    void assetText(writtenAsset).then((value) => setWritten({ id: writtenAsset.id, text: value.trim() }));
  }, [writtenAsset?.id]);

  const save = () => {
    if (text !== (doc.prompt || doc.idea)) void act(() => update(doc.id, (next) => void (next.prompt = text)));
  };

  return (
    <div class="concept">
      {writer && (
        <div class="writer">
          <label class="field grow">
            <span>Short idea</span>
            <input
              value={idea}
              placeholder="e.g. rusty wheelbarrow"
              onInput={(event) => setIdea(event.currentTarget.value)}
              onBlur={() => idea !== doc.idea && void act(() => update(doc.id, (next) => void (next.idea = idea)))}
            />
          </label>
          <button
            class="button"
            disabled={!!pending || !idea.trim()}
            title="The local writer turns a short idea into a detailed image description"
            onClick={() =>
              void act(async () => {
                const saved = idea === doc.idea ? doc : await update(doc.id, (next) => void (next.idea = idea));
                await writePrompt(saved);
              })
            }
          >
            {pending ? "Writing…" : "✨ Write a detailed description"}
          </button>
        </div>
      )}
      {pending && <JobProgress job={pending} typical="about 30 s" />}
      {failed && !pending && <p class="note error">The prompt writer failed: {failed.error_message}</p>}
      {written && written.text !== text && !pending && (
        <div class="note suggestion">
          <b>Suggested description</b>
          <p>{written.text}</p>
          <div class="note-actions">
            <button
              class="button small primary"
              onClick={() => void act(() => usePrompt(doc, written.text)).then(() => setText(written.text))}
            >
              Use this description
            </button>
          </div>
        </div>
      )}
      <label class="field">
        <span>Image description</span>
        <textarea
          rows={4}
          value={text}
          placeholder="Describe one object: its parts, materials and shape."
          onInput={(event) => {
            setText(event.currentTarget.value);
            promptDrafts.set(doc.id, event.currentTarget.value);
          }}
          onBlur={save}
        />
      </label>
      <RealSizeFields doc={doc} />
      {sizePrompt(doc) && (
        <p class="muted small size-note">
          Added to the end of the concept prompt every time (the description writer cannot drop it): <i>{sizePrompt(doc)}</i>
        </p>
      )}
      <ReferencePicture doc={doc} />
      {(doc.kind === "character" || doc.kind === "creature") && (
        <label class="check rig-ready" title={rigPose(doc.kind).trim()}>
          <input type="checkbox" checked={rigReady(doc)}
            onChange={(event) => void act(() => setRigReady(doc, event.currentTarget.checked))} />
          Rig-ready pose for animation{" "}
          <span class="muted small">
            ({doc.kind === "character" ? "front view, A-pose, empty hands" : "side view, legs apart, tail back, smooth coat"})
          </span>
        </label>
      )}
    </div>
  );
}

const REFERENCE_MODES: { id: ReferenceMode; label: string; hint: string }[] = [
  { id: "as-is", label: "Use as is", hint: "Nothing is generated: this picture is the concept image." },
  {
    id: "pose",
    label: "Pose it for 3D",
    hint: "Keeps the picture exactly as it is and only changes the pose, camera and background for 3D modelling. No description needed.",
  },
  { id: "redraw", label: "Redraw from description", hint: "Redraws the picture following the image description above." },
];

/** How the concept uses the reference picture. */
function ReferenceModes({ doc }: { doc: GameAsset }) {
  const mode = referenceMode(doc);
  return (
    <div class="reference-modes" role="radiogroup" aria-label="How to use this picture">
      {REFERENCE_MODES.map((item) => (
        <label key={item.id} class="check" title={item.hint}>
          <input type="radio" name={`reference-mode-${doc.id}`} checked={mode === item.id}
            onChange={() => void act(() => setReferenceMode(doc, item.id))} />
          {item.label}
        </label>
      ))}
      <span class="muted small reference-hint">{REFERENCE_MODES.find((item) => item.id === mode)?.hint}</span>
    </div>
  );
}

/** Optional picture the concept is drawn from (Qwen-Image edit: picture + description). */
function ReferencePicture({ doc }: { doc: GameAsset }) {
  const world = worldOf(doc);
  const id = conceptReference(doc);
  const asset = id ? world.asset(id) : undefined;
  const [choosing, setChoosing] = useState(false);
  return (
    <div class="reference">
      <span class="reference-label">Reference picture</span>
      {id ? (
        <span class="thumb reference-thumb" title="Your reference picture">
          {asset ? <Thumb asset={asset} /> : "…"}
        </span>
      ) : (
        <span class="muted small">
          Optional: your own photo, sketch or drawing. Then choose: use it as is, pose it for 3D, or redraw it.
        </span>
      )}
      <span class="spacer" />
      <button class="button small" onClick={() => setChoosing(true)}>
        {id ? "Change…" : "Add a reference…"}
      </button>
      {id && (
        <button class="button small ghost" onClick={() => void act(() => setReference(doc, null))}>
          Remove
        </button>
      )}
      {id && <ReferenceModes doc={doc} />}
      {choosing && (
        <Picker
          kind="image"
          title="Reference picture for the concept image"
          onPick={(picked: Asset) => {
            void act(() => setReference(doc, picked.id));
            setChoosing(false);
          }}
          onUpload={async (file) => {
            const uploaded = await api.upload(file, `${doc.name} · reference`);
            putAsset(uploaded);
            await setReference(doc, uploaded.id);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}


/** The input a step takes from the user (a video for motion capture): pick from the library or upload. */
function UserInput({ doc, step }: { doc: GameAsset; step: StepDef }) {
  const spec = step.userInput!;
  const world = worldOf(doc);
  const id = doc.steps[step.id]?.reference ?? undefined;
  const asset = id ? world.asset(id) : undefined;
  const [choosing, setChoosing] = useState(false);
  const set = (value: string | null) =>
    update(doc.id, (next) => {
      next.steps[step.id] = { ...(next.steps[step.id] ?? {}), reference: value };
    });
  return (
    <div class="reference">
      <span class="reference-label">{spec.label}</span>
      {id ? (
        <span class="thumb reference-thumb">{asset ? <Thumb asset={asset} /> : "…"}</span>
      ) : (
        <span class="muted small">Needed: pick one from the library or upload it.</span>
      )}
      <span class="spacer" />
      <button class={`button small${id ? "" : " primary"}`} onClick={() => setChoosing(true)}>
        {id ? "Change…" : "Pick a video…"}
      </button>
      {choosing && (
        <Picker
          kind={spec.kind}
          title={`${spec.label} for “${step.title}”`}
          onPick={(picked: Asset) => {
            void act(() => set(picked.id));
            setChoosing(false);
          }}
          onUpload={async (file) => {
            const uploaded = await api.upload(file, `${doc.name} · ${spec.label}`);
            putAsset(uploaded);
            await set(uploaded.id);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}
