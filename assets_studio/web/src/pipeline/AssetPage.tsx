// One game asset: every step from idea to Godot on one page, with a large
// preview beside it. Nothing here navigates away.
import { useEffect, useRef, useState } from "preact/hooks";

import { assetById } from "../state/store";
import type { GameAsset } from "./api";
import { GodotCard } from "./GodotCard";
import { facts, MotionCheck, Preview, TextureCheck, type Finding } from "./Preview";
import { StepCard, type Selection } from "./StepCard";
import {
  act,
  allJobIds,
  deleteDoc,
  docs,
  ensureJobs,
  loadDoc,
  pick,
  planRemaining,
  runStep,
  runRemaining,
  setIncluded,
  toast,
  update,
  worldOf,
} from "./state";
import { finalResult, included, KINDS, PENDING, picked, results, status, stepById, stepJobs, STEPS, type StepDef } from "./steps";
import { nextStep, STAGES, stageOf } from "./stages";
import type { Job } from "../api/client";
import { ConfirmButton, JobProgress, Modal, STATUS_TEXT } from "./ui";
import { WorkingPreview } from "./Working";
import { CleanupDialog } from "./CleanupDialog";
import { ClassProfileFields } from "./Profiles";

export function AssetPage({ id }: { id: string }) {
  const doc = docs.value.get(id);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!doc) void loadDoc(id).catch(() => setMissing(true));
  }, [id]);
  if (missing)
    return (
      <div class="page narrow">
        <h1>Not found</h1>
        <p>This game asset no longer exists.</p>
        <a class="button" href="#/">
          Back to all assets
        </a>
      </div>
    );
  if (!doc) return <div class="page center"><span class="spinner" /></div>;
  return <Loaded doc={doc} />;
}

function Loaded({ doc }: { doc: GameAsset }) {
  const world = worldOf(doc);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [confirmRun, setConfirmRun] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [checkTab, setCheckTab] = useState<"motion" | "texture">("motion");
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => ensureJobs(allJobIds(doc)), [doc.rev]);

  // The preview follows your clicks; until then it shows the newest finished step.
  const final = finalResult(world);
  const fallback = final
    ? { step: final.step.id, asset: final.result.asset.id }
    : (() => {
        for (const step of [...STEPS].reverse()) {
          const result = picked(world, step);
          if (result) return { step: step.id, asset: result.asset.id };
        }
        return null;
      })();
  const shown = selection ?? fallback;

  // A step at work takes the preview (an animation with its progress) until you click a result; a newly started
  // run takes it back.
  const active = STEPS.flatMap((step) => {
    if (!included(doc, step)) return [];
    const job = stepJobs(world, step).find((item) => PENDING.has(item.status));
    return job ? [{ step, job }] : [];
  });
  const working = selection ? undefined : (active.find((item) => item.job.status === "running") ?? active[0]);
  // the model the preview shows: a finished animation of this step made from the same rig as the running job (it
  // plays as it is), else the rig or mesh the job works on (the hologram with an idle). An animation from an older
  // rig of the same creature is not shown: it is not what this run makes.
  const workingRig = working?.job.inputs.rig;
  const workingModel = working
    ? ((["motion", "textmotion", "mocap", "animate"].includes(working.step.id) && workingRig
        ? results(world, working.step).find((result) => result.job?.inputs.rig === workingRig)?.asset.id
        : undefined) ?? workingRig ?? working.job.inputs.mesh)
    : undefined;
  const seenJobs = useRef<Set<string>>(new Set(active.map((item) => item.job.id)));
  useEffect(() => {
    const fresh = active.some((item) => !seenJobs.current.has(item.job.id));
    active.forEach((item) => seenJobs.current.add(item.job.id));
    if (fresh) setSelection(null);
  }, [active.map((item) => item.job.id).join(",")]);
  const shownAsset = shown ? assetById(shown.asset) : undefined;
  const shownStep = shown ? stepById(shown.step) : undefined;
  const shownIsPick = shownStep && shownAsset && picked(world, shownStep)?.asset.id === shownAsset.id;
  // the Tune panel refits the shown Motion fit result's own take (its job's rig and video) with the ticked fixes
  const shownJob = shownStep?.id === "motion" && shownAsset
    ? results(world, shownStep).find((result) => result.asset.id === shownAsset.id)?.job
    : undefined;
  // the motion check of the shown result, in its own column beside the preview (not while a step works)
  const shownMeta = (shownAsset?.meta ?? {}) as Record<string, unknown>;
  const checkMeta = !working && Array.isArray(shownMeta.motion_check)
    ? {
        findings: shownMeta.motion_check as Finding[],
        sheet: typeof shownMeta.contact_sheet_asset === "string" ? shownMeta.contact_sheet_asset : undefined,
        tuned: Array.isArray(shownMeta.tune) ? (shownMeta.tune as string[]) : undefined,
      }
    : undefined;
  // the texture check of a painted result (prompt 2b), a tab beside the motion check
  const textureMeta = !working && Array.isArray(shownMeta.texture_check)
    ? {
        findings: shownMeta.texture_check as Finding[],
        numbers: (shownMeta.texture_numbers ?? undefined) as Record<string, unknown> | undefined,
      }
    : undefined;
  const tabs = [checkMeta && ("motion" as const), textureMeta && ("texture" as const)].filter(
    (tab): tab is "motion" | "texture" => !!tab,
  );
  const tab = tabs.includes(checkTab) ? checkTab : tabs[0];
  const tuneHandler = shownJob && shownStep
    ? (fixes: string[]) =>
        act(async () => {
          const created = await runStep(doc, shownStep, 1, { tune: fixes.join(",") }, {
            rig: shownJob.inputs.rig as string,
            video: shownJob.inputs.video as string,
          });
          setSelection(null);
          toast("Refitting with the fixes: the new result appears in Motion fit.", "good");
          return created;
        })
    : undefined;

  const plan = planRemaining(doc);
  const rigStep = stepById("rig");
  // Test animation checks the Skeleton step's weights: it works only with that step (the Animation rig route has its
  // Rig test poses). Motion steps need the Animation rig step. Both stay in the rail and say what they need.
  const animRig = stepById("animrig");
  const needs = (step: StepDef): StepDef | undefined =>
    step.id === "animate" && rigStep && !included(doc, rigStep)
      ? rigStep
      : ["motionreader", "motionvideo", "motion", "textmotion", "mocap"].includes(step.id) && animRig && !included(doc, animRig)
        ? animRig
        : undefined;
  const usable = STEPS.filter((step) => !needs(step));
  const next = nextStep(doc, world, usable);
  const sent = (doc.godot.exports ?? []).length > 0;
  const focusId = focus ?? (next && next !== "godot" ? next.id : (active[0]?.step.id ?? (next === "godot" ? "godot" : "concept")));
  const focusStep = stepById(focusId);
  const focusStage = stageOf(focusId);
  const focusBlocker = focusStep ? needs(focusStep) : undefined;
  const order = [...STEPS.map((step) => step.id), "godot"];
  const at = order.indexOf(focusId);
  const prevId = at > 0 ? order[at - 1] : undefined;
  const nextId = at >= 0 && at < order.length - 1 ? order[at + 1] : undefined;
  const titleOf = (id: string | undefined) => (id === "godot" ? "Send to Godot" : id ? stepById(id)?.title : undefined);
  const kind = KINDS.find((item) => item.id === doc.kind);
  const doneCount = STEPS.filter((step) => included(doc, step) && status(world, step) === "done").length;
  const planCount = STEPS.filter((step) => included(doc, step)).length;
  const go = (id: string) => {
    setFocus(id);
    setSelection(null);
    document.getElementById("focus")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div class="asset-page">
      <header class="asset-head">
        <a class="back" href="#/">
          All assets
        </a>
        <div class="asset-title">
          <h1>{doc.name}</h1>
          <span class="chip">{kind?.label}</span>
          <ClassProfileFields doc={doc} />
        </div>
        <span class="spacer" />
        <span class="asset-progress" title="Steps in this asset's plan that are done">
          <span class="asset-progress-bar">
            <span style={`width: ${planCount ? (doneCount / planCount) * 100 : 0}%`} />
          </span>
          {doneCount} of {planCount} steps done
        </span>
        {plan.run.length > 0 ? (
          <button class="button" onClick={() => setConfirmRun(true)} title="Runs every step still to do, one after another">
            Run all remaining ({plan.run.length})
          </button>
        ) : (
          <span class="muted small">Every step is done or running.</span>
        )}
        <details class="menu">
          <summary class="button" aria-label="More actions">More</summary>
          <div class="menu-list">
            <button class="menu-item" onClick={() => setRenaming(true)}>Rename or change kind</button>
            <button class="menu-item" onClick={() => setCleaning(true)}>Clean up old results</button>
            <ConfirmButton
              class="menu-item danger-text"
              label="Delete this game asset"
              confirm="Click again to delete (library results are kept)"
              onConfirm={() =>
                void act(() => deleteDoc(doc.id)).then(() => {
                  window.location.hash = "#/";
                  toast(`Deleted “${doc.name}”. Its results are still in the library.`);
                })
              }
            />
          </div>
        </details>
      </header>

      {cleaning && <CleanupDialog doc={doc} onClose={() => setCleaning(false)} />}
      <div class="asset-body">
        <nav class="rail" aria-label="Steps">
          {STAGES.map((stage, index) => {
            const items = stage.steps;
            const done = items.filter((step) => status(world, step) === "done").length;
            return (
              <div class="rail-stage" key={stage.id} style={`--stage: ${stage.color}`}>
                <div class="rail-stage-head">
                  <span class="rail-num">{index + 1}</span>
                  <span class="rail-name">{stage.name}</span>
                  <span class="rail-count">
                    {stage.id === "godot" ? (sent ? "sent" : "") : `${done} of ${items.length}`}
                  </span>
                </div>
                {items.map((step) => {
                  const blocker = needs(step);
                  const state = blocker ? "off" : status(world, step);
                  const isNext = next !== null && next !== "godot" && next.id === step.id;
                  return (
                    <button
                      key={step.id}
                      data-step={step.id}
                      class={`rail-step s-${state}${focusId === step.id ? " on" : ""}`}
                      aria-current={focusId === step.id ? "step" : undefined}
                      title={blocker ? `Works after ${blocker.title}` : STATUS_TEXT[state]}
                      onClick={() => go(step.id)}
                    >
                      <span class="rail-dot" aria-hidden="true" />
                      <span class="rail-title">
                        {step.title}
                        {step.optional && state === "off" && <span class="rail-opt"> · optional</span>}
                      </span>
                      {state === "running" && <span class="rail-badge live">working</span>}
                      {state === "failed" && <span class="rail-badge bad">failed</span>}
                      {state === "stale" && <span class="rail-badge warn">update</span>}
                      {isNext && state !== "failed" && state !== "stale" && <span class="rail-badge next">next</span>}
                    </button>
                  );
                })}
                {stage.id === "godot" && (
                  <button
                    data-step="godot"
                    class={`rail-step s-${sent ? "done" : "ready"}${focusId === "godot" ? " on" : ""}`}
                    aria-current={focusId === "godot" ? "step" : undefined}
                    onClick={() => go("godot")}
                  >
                    <span class="rail-dot" aria-hidden="true" />
                    <span class="rail-title">Send to Godot</span>
                    {next === "godot" && !sent && <span class="rail-badge next">next</span>}
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        <div class="focus" id="focus" style={`--stage: ${focusStage.color}`}>
          <div class="focus-stage">
            Stage {STAGES.indexOf(focusStage) + 1} · {focusStage.name}
          </div>
          {focusId === "godot" ? (
            <GodotCard doc={doc} number={STEPS.length + 1} />
          ) : focusStep && focusBlocker ? (
            <section class="step off">
              <div class="step-title">
                <h3>{focusStep.title}</h3>
                <p class="step-lead">{focusStep.blurb}</p>
                <p class="muted">
                  This step works on the rig that <b>{focusBlocker.title}</b> makes. Include that step first.
                </p>
              </div>
              <div>
                <button class="button primary" onClick={() => go(focusBlocker.id)}>
                  Go to {focusBlocker.title}
                </button>
              </div>
            </section>
          ) : focusStep ? (
            <StepCard
              key={focusStep.id}
              doc={doc}
              step={focusStep}
              number={STEPS.indexOf(focusStep) + 1}
              selected={shown}
              onSelect={setSelection}
            />
          ) : null}
          <div class="focus-nav">
            {prevId ? (
              <button class="button ghost" onClick={() => go(prevId)}>
                Back: {titleOf(prevId)}
              </button>
            ) : <span />}
            {nextId && (
              <button class="button ghost" onClick={() => go(nextId)}>
                Then: {titleOf(nextId)}
              </button>
            )}
          </div>
        </div>

        <aside class="preview-pane">
          <div class="preview-box">
            {working ? (
              <WorkingPreview step={working.step} job={working.job} model={workingModel} />
            ) : (
              <Preview asset={shownAsset} />
            )}
          </div>
          {!working && shownAsset && shownStep && (
            <div class="preview-info">
              <div class="row">
                <b>{shownStep.title}</b>
                {shownIsPick ? (
                  <span class="chip chip-done">Used for the next step</span>
                ) : (
                  <button
                    class="button small primary"
                    onClick={() => void act(() => pick(doc, shownStep, shownAsset))}
                  >
                    Use this result
                  </button>
                )}
              </div>
              <p class="muted small">{facts(shownAsset).join(" · ")}</p>
              <div class="row">
                <a class="button small" href={shownAsset.file_url} download>
                  Download
                </a>
                <a class="button small ghost" href={`#/library/${shownAsset.id}`} target="_blank" rel="noreferrer">
                  Open in library ↗
                </a>
                {shownStep.id === "animrig" && typeof shownMeta.creature_folder === "string" && (
                  <a class="button small" href={`#/rig/${encodeURIComponent(doc.id)}/${encodeURIComponent(shownMeta.creature_folder)}`}
                    title="Move the rig's joints by hand, then rebuild the rig">
                    Edit joints
                  </a>
                )}
              </div>
            </div>
          )}
          {tab && (
            <section class="check-pane" aria-label={tab === "motion" ? "Motion check" : "Texture check"}>
              <header class="check-head">
                {tabs.length > 1 ? (
                  <div class="check-tabs" role="tablist">
                    {tabs.map((id) => (
                      <button key={id} role="tab" aria-selected={tab === id}
                        class={`button small ${tab === id ? "" : "ghost"}`} onClick={() => setCheckTab(id)}>
                        {id === "motion" ? "Motion check" : "Texture check"}
                      </button>
                    ))}
                  </div>
                ) : (
                  <b>{tab === "motion" ? "Motion check" : "Texture check"}</b>
                )}
                <span class="muted small">{shownStep?.title}</span>
              </header>
              {tab === "motion" && checkMeta && (
                <MotionCheck
                  key={shownAsset?.id}
                  findings={checkMeta.findings}
                  sheet={checkMeta.sheet}
                  tuned={checkMeta.tuned}
                  onTune={tuneHandler}
                />
              )}
              {tab === "texture" && textureMeta && (
                <TextureCheck key={shownAsset?.id} findings={textureMeta.findings} numbers={textureMeta.numbers} />
              )}
            </section>
          )}
        </aside>
      </div>

      <NextBar
        doc={doc}
        next={next}
        sent={sent}
        working={active.find((item) => item.job.status === "running") ?? active[0]}
        focusId={focusId}
        onOpen={go}
      />

      {confirmRun && (
        <Modal title="Run remaining steps" onClose={() => setConfirmRun(false)}>
          {plan.problem ? (
            <p class="note error">{plan.problem}</p>
          ) : (
            <>
              <p>These steps will run one after another, each using the result of the one before:</p>
              <ol class="plan">
                {plan.run.map((step) => (
                  <li key={step.id}>
                    <b>{step.title}</b> <span class="muted">· {step.typical}</span>
                  </li>
                ))}
              </ol>
              <p class="muted small">
                It keeps going on the studio even if you close this window. The first result of each step is used;
                you can pick a different one afterwards and run later steps again.
              </p>
            </>
          )}
          <footer class="modal-actions">
            <button class="button ghost" onClick={() => setConfirmRun(false)}>
              Cancel
            </button>
            <button
              class="button primary"
              disabled={!!plan.problem}
              onClick={() => {
                setConfirmRun(false);
                void act(() => runRemaining(doc, (text) => toast(text, "good"))).then(
                  (ran) => ran && toast(`Started ${ran.length} steps. Progress shows on each step.`, "good"),
                );
              }}
            >
              Start
            </button>
          </footer>
        </Modal>
      )}

      {renaming && <Rename doc={doc} onClose={() => setRenaming(false)} />}
    </div>
  );
}

function Rename({ doc, onClose }: { doc: GameAsset; onClose: () => void }) {
  const [name, setName] = useState(doc.name);
  const [kind, setKind] = useState(doc.kind);
  return (
    <Modal title="Rename" onClose={onClose}>
      <label class="field">
        <span>Name</span>
        <input value={name} onInput={(event) => setName(event.currentTarget.value)} />
      </label>
      <label class="field">
        <span>Kind</span>
        <select value={kind} onChange={(event) => setKind(event.currentTarget.value as GameAsset["kind"])}>
          {KINDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} — {item.hint}
            </option>
          ))}
        </select>
      </label>
      <footer class="modal-actions">
        <button class="button ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          class="button primary"
          disabled={!name.trim()}
          onClick={() =>
            void act(() =>
              update(doc.id, (next) => {
                next.name = name.trim();
                next.kind = kind;
              }),
            ).then(onClose)
          }
        >
          Save
        </button>
      </footer>
    </Modal>
  );
}


/** Always at the bottom: the one thing to do next, with a button that does it. */
function NextBar({
  doc,
  next,
  sent,
  working,
  focusId,
  onOpen,
}: {
  doc: GameAsset;
  next: StepDef | "godot" | null;
  sent: boolean;
  working: { step: StepDef; job: Job } | undefined;
  focusId: string;
  onOpen: (id: string) => void;
}) {
  const [starting, setStarting] = useState(false);
  if (next === null) {
    if (!working) return null;
    return (
      <div class="next-bar" style={`--stage: ${stageOf(working.step.id).color}`}>
        <span class="next-mark" aria-hidden="true" />
        <div class="next-text">
          <span class="next-label">Working now</span>
          <span class="next-title">{working.step.title}</span>
          <JobProgress job={working.job} typical={working.step.typical} />
        </div>
        <span class="muted small next-hint">The next step shows here when it finishes. You can close this window.</span>
        {focusId !== working.step.id && (
          <button class="button" onClick={() => onOpen(working.step.id)}>Open it</button>
        )}
      </div>
    );
  }
  if (next === "godot") {
    return (
      <div class="next-bar" style={`--stage: ${stageOf("godot").color}`}>
        <span class="next-mark" aria-hidden="true" />
        <div class="next-text">
          <span class="next-label">{sent ? "All done" : "Next step"}</span>
          <span class="next-title">{sent ? "This asset is in Godot" : "Send to Godot"}</span>
          <span class="next-what">
            {sent
              ? "Change a step and run it again, then send again to update the game."
              : "Every step in the plan is done. Check the model in the preview, then send it to your Godot project."}
          </span>
        </div>
        {focusId !== "godot" && (
          <button class="button primary next-go" onClick={() => onOpen("godot")}>
            {sent ? "Open Send to Godot" : "Go to Send to Godot"}
          </button>
        )}
      </div>
    );
  }
  const step = next;
  const world = worldOf(doc);
  const state = status(world, step);
  const concept = step.id === "concept";
  const run = () => {
    setStarting(true);
    void act(() => runStep(doc, step, 1))
      .then((started) => started && toast(`${step.title}: started. It runs in the background.`, "good"))
      .finally(() => setStarting(false));
  };
  return (
    <div class="next-bar" style={`--stage: ${stageOf(step.id).color}`}>
      <span class="next-mark" aria-hidden="true" />
      <div class="next-text">
        <span class="next-label">
          {state === "failed" ? "Last run failed: try again" : state === "stale" ? "Needs an update" : "Next step"}
        </span>
        <span class="next-title">{step.title}</span>
        <span class="next-what">
          {state === "stale"
            ? "An earlier step changed, so this result is out of date. Run it again or keep it."
            : `${step.blurb} Takes ${step.typical}.`}
        </span>
      </div>
      {focusId !== step.id && (
        <button class="button" onClick={() => onOpen(step.id)}>
          {concept ? "Open it" : "See its settings"}
        </button>
      )}
      {step.optional && (
        <button class="button ghost" title="Leave this optional step out of the plan" onClick={() => void act(() => setIncluded(doc, step, false))}>
          Leave it out
        </button>
      )}
      {concept ? (
        focusId !== step.id ? null : (
          <span class="muted small next-hint">Write or check the description above, then press Run.</span>
        )
      ) : (
        <button class="button primary next-go" disabled={starting} onClick={run}>
          {starting ? "Starting…" : `${state === "failed" ? "Try" : "Run"} ${step.title}`}
        </button>
      )}
    </div>
  );
}
