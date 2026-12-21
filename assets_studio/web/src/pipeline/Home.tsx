// All game assets as cards, and the dialog to start a new one.
import { useEffect, useState } from "preact/hooks";

import type { GameAsset, Kind } from "./api";
import { Thumb } from "./Preview";
import { act, allJobIds, createDoc, docs, docsLoaded, ensureJobs, worldOf } from "./state";
import { coverImage, finalResult, included, KINDS, status, STEPS } from "./steps";
import { Modal, STATUS_TEXT } from "./ui";
import { STAGES } from "./stages";

export function Home() {
  const [creating, setCreating] = useState(false);
  const list = [...docs.value.values()].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  useEffect(() => ensureJobs(list.flatMap(allJobIds)), [list.length]);
  return (
    <div class="page">
      <header class="home-hero">
        <div>
          <h1>From an idea to a model in Godot</h1>
          <p>Every asset goes through five stages. Open one to see its next step, or start a new one.</p>
          <div class="stage-chips">
            {STAGES.map((stage, index) => (
              <span key={stage.id} class="stage-chip" style={`--stage: ${stage.color}`}>
                {index + 1} {stage.name}
              </span>
            ))}
          </div>
        </div>
        <button class="button primary" onClick={() => setCreating(true)}>
          + New asset
        </button>
      </header>
      {!docsLoaded.value ? (
        <div class="center"><span class="spinner" /></div>
      ) : list.length === 0 ? (
        <div class="empty">
          <h2>Make your first game asset</h2>
          <p>
            Type a short idea such as <i>rusty wheelbarrow</i>. The studio writes a description, makes a concept
            image, turns it into a textured 3D model and sends it to Godot. You can check and redo every step.
          </p>
          <button class="button primary" onClick={() => setCreating(true)}>
            + New asset
          </button>
        </div>
      ) : (
        <div class="cards">
          {list.map((doc) => (
            <Card key={doc.id} doc={doc} />
          ))}
        </div>
      )}
      {creating && <NewAsset onClose={() => setCreating(false)} />}
    </div>
  );
}

/** Where a game asset stands, in one line, and its step dots (also shown on scene plans). */
export function assetProgress(doc: GameAsset) {
  const world = worldOf(doc);
  const steps = STEPS.filter((step) => included(doc, step));
  const states = steps.map((step) => ({ step, state: status(world, step) }));
  const running = states.find((item) => item.state === "running");
  const failed = states.find((item) => item.state === "failed");
  const next = states.find((item) => item.state !== "done" && item.state !== "skipped");
  const sent = (doc.godot.exports ?? []).at(-1);
  const line = running
    ? `${running.step.title}: working…`
    : failed
      ? `${failed.step.title} failed`
      : sent && !next
        ? `In Godot: ${sent.project_name}`
        : !next
          ? "Ready to send to Godot"
          : next.state === "stale"
            ? `${next.step.title}: needs update`
            : `Next: ${next.step.title}`;
  return { line, states, sent, running: !!running, failed: !!failed };
}

/** The asset's best picture: its final model, else its concept, else its initial. */
export function AssetCover({ doc }: { doc: GameAsset }) {
  const world = worldOf(doc);
  const final = finalResult(world);
  const cover = coverImage(world);
  return final && final.result.asset.mime === "model/gltf-binary" ? (
    <Thumb asset={final.result.asset} />
  ) : cover ? (
    <Thumb asset={cover} />
  ) : (
    <span class="card-placeholder">{doc.name.slice(0, 1).toUpperCase()}</span>
  );
}

/** The step dots under an asset's name. */
export function MiniSteps({ doc }: { doc: GameAsset }) {
  const { states, sent } = assetProgress(doc);
  return (
    <span class="mini-steps" aria-label="Step progress">
      {states.map(({ step, state }) => (
        <span key={step.id} class={`mini s-${state}`} title={`${step.title}: ${STATUS_TEXT[state]}`} />
      ))}
      <span class={`mini s-${sent ? "done" : "ready"}`} title="Godot" />
    </span>
  );
}

/** One bar per stage, filled by the share of its included steps that are done. */
export function StageBars({ doc }: { doc: GameAsset }) {
  const world = worldOf(doc);
  const sent = (doc.godot.exports ?? []).length > 0;
  return (
    <span class="stage-bars" aria-hidden="true">
      {STAGES.map((stage) => {
        const steps = stage.steps.filter((step) => included(doc, step));
        const done = steps.filter((step) => status(world, step) === "done").length;
        const share = stage.id === "godot" ? (sent ? 1 : 0) : steps.length ? done / steps.length : 0;
        return (
          <span key={stage.id} class="stage-bar" style={`--stage: ${stage.color}`}
            title={stage.id === "godot" ? (sent ? "In Godot" : "Not sent yet") : `${stage.name}: ${done} of ${steps.length} done`}>
            <span style={`width: ${share * 100}%`} />
          </span>
        );
      })}
    </span>
  );
}

function Card({ doc }: { doc: GameAsset }) {
  const { line, running, failed } = assetProgress(doc);
  return (
    <a class="card" href={`#/a/${doc.id}`}>
      <span class="card-image">
        <AssetCover doc={doc} />
      </span>
      <span class="card-body">
        <b>{doc.name}</b>
        <StageBars doc={doc} />
        <span class={`card-line${running ? " live" : failed ? " bad" : ""}`}>{line}</span>
      </span>
    </a>
  );
}

function NewAsset({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("prop");
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const doc = await act(() => createDoc(name.trim(), kind, idea.trim() || name.trim()));
    setBusy(false);
    if (doc) {
      onClose();
      window.location.hash = `#/a/${doc.id}`;
    }
  };
  return (
    <Modal title="New game asset" onClose={onClose}>
      <label class="field">
        <span>Name</span>
        <input
          value={name}
          placeholder="e.g. Rusty wheelbarrow"
          onInput={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => event.key === "Enter" && name.trim() && void create()}
        />
      </label>
      <fieldset class="kinds">
        <legend>What is it?</legend>
        {KINDS.map((item) => (
          <label key={item.id} class={`kind${kind === item.id ? " on" : ""}`}>
            <input type="radio" name="kind" checked={kind === item.id} onChange={() => setKind(item.id)} />
            <b>{item.label}</b>
            <span class="muted small">{item.hint}</span>
          </label>
        ))}
      </fieldset>
      <p class="muted small">
        Characters and creatures also get a skeleton so they can be animated. You can change any step later. Next you
        write the detailed description: the concept picture is drawn from that, never from the name alone.
      </p>
      <label class="field">
        <span>Idea (optional)</span>
        <textarea
          rows={2}
          value={idea}
          placeholder="A few words. Leave empty to use the name."
          onInput={(event) => setIdea(event.currentTarget.value)}
        />
      </label>
      <footer class="modal-actions">
        <button class="button ghost" onClick={onClose}>
          Cancel
        </button>
        <button class="button primary" disabled={!name.trim() || busy} onClick={() => void create()}>
          {busy ? "Creating…" : "Create"}
        </button>
      </footer>
    </Modal>
  );
}
