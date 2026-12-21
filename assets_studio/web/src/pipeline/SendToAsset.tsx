// Send a model made outside the pipeline (Build in Blender) to a game asset (prompt x1, 2026-11-21).
// The model becomes the chosen step's own result, picked; earlier steps without a result are then passed over.
import { useEffect, useState } from "preact/hooks";

import { pipelineApi, type ImportStep, type Kind } from "./api";
import { act, docs, loadDocs, toast } from "./state";
import { KINDS } from "./steps";
import { Modal } from "./ui";

const NEW = "__new__";
/** A build is already textured, with its own UVs, materials and named parts: it lands as the painted model, and the
 * two steps that would replace those are switched off for that asset (the owner can switch them back on). */
export const BUILD_STEP = "paint";
export const BUILD_SWITCH_OFF = ["rebake", "parts", "regen"];

export function SendToAsset({
  libraryAsset,
  name,
  kind,
  idea,
  onClose,
}: {
  libraryAsset: string;
  name: string;
  kind: Kind;
  idea: string;
  onClose: () => void;
}) {
  const [target, setTarget] = useState(NEW);
  const [title, setTitle] = useState(name);
  const [chosenKind, setKind] = useState<Kind>(kind);
  const [steps, setSteps] = useState<ImportStep[]>([]);
  const [step, setStep] = useState(BUILD_STEP);
  const [keepOwn, setKeepOwn] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void act(() => loadDocs());
    void act(() => pipelineApi.importSteps()).then((list) => setSteps(list ?? []));
  }, []);
  const existing = [...docs.value.values()].sort((a, b) => a.name.localeCompare(b.name));
  const switchOff = keepOwn ? BUILD_SWITCH_OFF : [];

  async function send() {
    setBusy(true);
    const doc = await act(() =>
      target === NEW
        ? pipelineApi.fromModel({ name: title.trim(), kind: chosenKind, idea, step, library_asset: libraryAsset,
            switch_off: switchOff })
        : pipelineApi.attach(target, { step, library_asset: libraryAsset, switch_off: switchOff }),
    );
    setBusy(false);
    if (!doc) return;
    await act(() => loadDocs());
    toast(`Sent to ${doc.name}. Earlier steps are passed over; run what is left from the asset page.`, "good");
    location.hash = `#/a/${doc.id}`;
    onClose();
  }

  const hint = steps.find((item) => item.id === step)?.hint;
  return (
    <Modal title="Send this build to a game asset" onClose={onClose}>
      <div class="form">
        <label>
          Game asset
          <select value={target} onChange={(event) => setTarget(event.currentTarget.value)}>
            <option value={NEW}>New game asset…</option>
            {existing.map((doc) => (
              <option key={doc.id} value={doc.id}>{doc.name}</option>
            ))}
          </select>
        </label>
        {target === NEW && (
          <>
            <label>
              Name
              <input value={title} maxLength={120} onInput={(event) => setTitle(event.currentTarget.value)} />
            </label>
            <label>
              Kind
              <select value={chosenKind} onChange={(event) => setKind(event.currentTarget.value as Kind)}>
                {KINDS.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          Step
          <select value={step} onChange={(event) => setStep(event.currentTarget.value)}>
            {(steps.length ? steps : [{ id: BUILD_STEP, title: "Paint textures", hint: "" }]).map((item) => (
              <option key={item.id} value={item.id}>{item.title}</option>
            ))}
          </select>
        </label>
        {hint && <p class="muted small">{hint}</p>}
        <label class="inline">
          <input type="checkbox" checked={keepOwn} onChange={(event) => setKeepOwn(event.currentTarget.checked)} />
          Keep the build's own UVs, materials and named parts (switch off Clean UVs and Split parts for this asset)
        </label>
        <div class="row">
          <button class="button primary" disabled={busy || (target === NEW && !title.trim())} onClick={() => void send()}>
            {busy ? "Sending…" : "Send"}
          </button>
          <button class="button ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
