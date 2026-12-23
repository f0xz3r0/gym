// Queue (what is running and waiting) and Models (which model servers are up).
import { useEffect, useState } from "preact/hooks";

import { type BuilderJob, type BuilderModel, type BuilderStatus, blenderBuilder } from "../api/blenderBuilder";
import type { Job } from "../api/client";
import { taskLabel } from "../format";
import { jobs, servers } from "../state/store";
import { act, cancelJob, docs } from "./state";
import { PENDING, stepById } from "./steps";
import { clock, ConfirmButton, Dot, JOB_TEXT, useElapsed } from "./ui";

/** Which game asset and step a job belongs to, if any. */
function owners() {
  const map = new Map<string, { doc: string; name: string; step: string }>();
  for (const doc of docs.value.values())
    for (const [stepId, state] of Object.entries(doc.steps))
      for (const id of state.jobs ?? [])
        map.set(id, {
          doc: doc.id,
          name: doc.name,
          step: stepId === "prompt" ? "Description" : (stepById(stepId)?.title ?? stepId),
        });
  return map;
}

function JobRow({ job, owner }: { job: Job; owner: { doc: string; name: string; step: string } | undefined }) {
  const live = PENDING.has(job.status);
  const seconds = useElapsed(job.created_at, live);
  const server = servers.value.find((item) => item.id === job.server);
  return (
    <tr class={`job-${job.status}`}>
      <td>
        {owner ? (
          <a href={`#/a/${owner.doc}`}>
            <b>{owner.name}</b> · {owner.step}
          </a>
        ) : (
          <span>{taskLabel(job.task)}</span>
        )}
        <div class="muted small">{server?.title ?? job.server}</div>
      </td>
      <td>
        <span class={`chip job-chip-${job.status}`}>{JOB_TEXT[job.status] ?? job.status}</span>
        {job.status === "failed" && job.error_message && <div class="small error-text">{job.error_message}</div>}
      </td>
      <td class="muted">{live ? clock(seconds) : new Date(job.created_at).toLocaleString()}</td>
      <td>
        {live && (
          <button class="button small ghost" onClick={() => void act(() => cancelJob(job))}>
            Cancel
          </button>
        )}
      </td>
    </tr>
  );
}

export function QueuePage() {
  const all = [...jobs.value.values()].filter((job) => !job.deleted_at).sort((a, b) => (a.id < b.id ? 1 : -1));
  const active = all.filter((job) => PENDING.has(job.status)).reverse();
  const recent = all.filter((job) => !PENDING.has(job.status)).slice(0, 30);
  const owner = owners();
  return (
    <div class="page">
      <header class="page-head">
        <div>
          <h1>Queue</h1>
          <p class="muted">
            Heavy models (image, shape, detail, paint) run one at a time so Windows memory never runs out. The rest
            wait their turn as “Waiting its turn”.
          </p>
        </div>
      </header>
      <h2>Now</h2>
      {active.length === 0 ? (
        <p class="muted">Nothing is running.</p>
      ) : (
        <table class="table">
          <tbody>
            {active.map((job) => (
              <JobRow key={job.id} job={job} owner={owner.get(job.id)} />
            ))}
          </tbody>
        </table>
      )}
      <h2>Recently finished</h2>
      <table class="table">
        <tbody>
          {recent.map((job) => (
            <JobRow key={job.id} job={job} owner={owner.get(job.id)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATE_TEXT: Record<string, string> = {
  ready: "Ready",
  busy: "Working",
  loading: "Starting",
  error: "Error",
  unavailable: "Not running",
};

const failureText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The language models Ollama holds: what is installed, and buttons to delete one or download it again. */
function LanguageModels() {
  const [status, setStatus] = useState<BuilderStatus>();
  const [builds, setBuilds] = useState<BuilderJob[]>([]);
  const [asking, setAsking] = useState("");
  const [problem, setProblem] = useState<{ model: string; text: string }>();
  const [offline, setOffline] = useState("");

  useEffect(() => {
    let mounted = true;
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const [next, list] = await Promise.all([blenderBuilder.status(), blenderBuilder.jobs()]);
        if (!mounted) return;
        setStatus(next);
        setBuilds(list.jobs);
        setOffline("");
      } catch (error) {
        if (mounted) setOffline(failureText(error));
      }
      if (mounted) timer = window.setTimeout(() => void refresh(), 2000);
    };
    void refresh();
    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, []);

  const save = (job: BuilderJob) => setBuilds((current) => [job, ...current.filter((item) => item.id !== job.id)]);
  async function download(model: BuilderModel) {
    setAsking(model.id);
    setProblem(undefined);
    try {
      save(await blenderBuilder.install(model.id));
    } catch (error) {
      setProblem({ model: model.id, text: failureText(error) });
    } finally {
      setAsking("");
    }
  }
  async function remove(model: BuilderModel) {
    setAsking(model.id);
    setProblem(undefined);
    try {
      setStatus(await blenderBuilder.remove(model.id));
    } catch (error) {
      setProblem({ model: model.id, text: failureText(error) });
    } finally {
      setAsking("");
    }
  }
  async function cancel(job: BuilderJob) {
    try {
      save(await blenderBuilder.cancel(job.id));
    } catch (error) {
      setProblem({ model: job.model, text: failureText(error) });
    }
  }

  const busy = builds.some((job) => PENDING.has(job.status));
  return (
    <>
      <h2>Language models</h2>
      <p class="muted">
        Used by Blender builds, the prompt writer and scene plans.
        {status?.free_gb !== undefined && ` ${status.free_gb} GB free on this drive.`}
      </p>
      {offline && <p class="error-text">{offline}</p>}
      {status && !status.ollama && <p class="muted">Ollama is not running, so installed models cannot be listed.</p>}
      {status?.ollama && (
        <table class="table">
          <tbody>
            {status.models.map((model) => {
              const last = builds.find((job) => job.kind === "model-install" && job.model === model.id);
              const loading = last && PENDING.has(last.status) ? last : undefined;
              const needed = (model.size_gb ?? 0) + (status.headroom_gb ?? 0);
              const full = status.free_gb !== undefined && status.free_gb < needed;
              const failure =
                problem?.model === model.id ? problem.text : last?.status === "failed" ? last.message : undefined;
              return (
                <tr key={model.id}>
                  <td>
                    <b>{model.name}</b>
                    {model.size_gb !== undefined && <div class="muted small">{model.size_gb} GB</div>}
                  </td>
                  <td>
                    {loading ? loading.message : model.installed ? "Installed" : "Not installed"}
                    {!loading && model.needed_by && <div class="small muted">Needed by {model.needed_by}.</div>}
                    {!loading && model.shares_with && (
                      <div class="small muted">
                        Shares its file with {model.shares_with.join(", ")}. Space is freed only when all are deleted.
                      </div>
                    )}
                    {model.installed && problem?.model === model.id && <div class="small error-text">{problem.text}</div>}
                    {!model.installed && !loading && failure && <div class="small error-text">{failure}</div>}
                    {!model.installed && !loading && full && (
                      <div class="small muted">Free up space first: needs {Math.ceil(needed)} GB free.</div>
                    )}
                  </td>
                  <td>
                    {loading ? (
                      <button class="button small ghost" onClick={() => void cancel(loading)}>
                        Cancel
                      </button>
                    ) : model.installed ? (
                      status.can_delete &&
                      !busy &&
                      asking !== model.id && (
                        <ConfirmButton
                          class="small"
                          label="Delete"
                          confirm={
                            !model.downloadable
                              ? "Delete? It can't be downloaded here again. Click again"
                              : model.shares_with
                                ? "Delete? Frees no space on its own. Click again"
                                : `Delete${model.size_gb ? ` ${model.size_gb} GB` : ""}? Click again`
                          }
                          onConfirm={() => void remove(model)}
                        />
                      )
                    ) : (
                      model.downloadable && (
                        <button
                          class="button small"
                          disabled={full || busy || Boolean(asking)}
                          title={busy ? "Wait for the running build or download to finish" : undefined}
                          onClick={() => void download(model)}
                        >
                          Download
                        </button>
                      )
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

export function ModelsPage() {
  return (
    <div class="page">
      <header class="page-head">
        <div>
          <h1>Models</h1>
          <p class="muted">
            The local model servers behind each step. “Not running” usually means the studio was started without it
            (see OWNER-GUIDE.md) or it is still starting.
          </p>
        </div>
      </header>
      <table class="table">
        <thead>
          <tr>
            <th>Model</th>
            <th>State</th>
            <th>Does</th>
            <th>License</th>
          </tr>
        </thead>
        <tbody>
          {servers.value.map((server) => (
            <tr key={server.id}>
              <td>
                <b>{server.title}</b>
                <div class="muted small">{server.url}</div>
              </td>
              <td>
                <Dot state={server.state} /> {STATE_TEXT[server.state] ?? server.state}
                {server.message && <div class="small muted">{server.message}</div>}
              </td>
              <td class="small">{server.tasks.map((task) => taskLabel(task.task)).join(", ")}</td>
              <td class="small">
                {server.model?.license ?? "—"}
                {server.model?.source && (
                  <>
                    {" "}
                    <a href={server.model.source} target="_blank" rel="noreferrer">
                      source ↗
                    </a>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <LanguageModels />
    </div>
  );
}
