import { compareSources, summarize } from "../lib/master-data/reconciliation";
import { useMemo, useRef, useState } from "react";
import {
  applyDraft,
  example,
  fields,
  header,
  kinds,
  read,
  reconcile,
  review,
  type Draft,
  type Files,
  type Kind,
} from "../lib/master-data/review";
import { sha256File } from "../lib/sync/attachments";

type Mode = "source" | "after" | "restore" | "preflight";
type Source = { files: Files; hashes: Files };
type Session = { source: Source; changes: Draft[]; sample: boolean };
const control =
  "rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-40";
const action =
  "rounded-md bg-teal-300 px-3 py-2 text-sm font-semibold text-slate-950";
async function loadFiles(files: File[]): Promise<Source> {
  const result: Source = { files: {}, hashes: {} };
  for (const f of files) {
    const kind = kinds.find((k) => k + ".csv" === f.name.toLowerCase());
    if (!kind || result.files[kind] !== undefined)
      throw Error("Use one CSV per listed file name");
    if (f.size > 5000000) throw Error("Each CSV must be at most 5 MB");
    const hash = await sha256File(f);
    if (!hash) throw Error("Unable to fingerprint this source");
    result.hashes[kind] = hash;
    result.files[kind] = new TextDecoder("utf-8", { fatal: true }).decode(
      await f.arrayBuffer(),
    );
  }
  read(result.files, true);
  return result;
}
function download(payload: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload)], { type: "application/json" }),
  );
  a.download = "master-data-draft.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function MasterDataReview({
  handoff: Handoff,
}: {
  handoff?: import("react").ComponentType<{ hashes: Files; changes: Draft[] }>;
} = {}) {
  const [revision, setRevision] = useState(0);
  const [session, setSession] = useState<Session>();
  const [preflight, setPreflight] = useState<{
    hashes: Files;
    different: Kind[];
    checkedAt: string;
  }>();
  const [after, setAfter] = useState<Source>();
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Draft>();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const nonce = useRef(0);
  const data = useMemo(
    () => session && read(session.source.files, true),
    [session],
  );
  const result = useMemo(() => {
    if (!data || !session) return;
    const staged = applyDraft(data, session.changes);
    const actual = after ? read(after.files, true) : undefined;
    const comparison = actual
      ? reconcile(data, actual, session.changes)
      : undefined;
    return {
      summary: comparison
        ? summarize(comparison, session.changes.length)
        : undefined,
      baseline: review(data),
      preview: review(staged),
      comparison,
    };
  }, [data, session, after]);
  function reset(next?: Session) {
    nonce.current++;
    setRevision((v) => v + 1);
    setSession(next);
    setPreflight(undefined);
    setAfter(undefined);
    setEdit(undefined);
    setPage(0);
    setQuery("");
    setError("");
  }
  async function load(files: File[], mode: Mode) {
    if (!files.length) return;
    setPreflight(undefined);
    if (mode === "source") reset();
    else {
      setAfter(undefined);
      setError("");
      setEdit(undefined);
      setPage(0);
    }
    const token = ++nonce.current;
    try {
      if (mode === "restore") {
        if (!session || !data || files[0].size > 50000000)
          throw Error("Load the original CSVs before restoring changes");
        const log = JSON.parse(await files[0].text());
        if (
          log.version !== 1 ||
          !Array.isArray(log.changes) ||
          log.changes.length > 50000 ||
          !log.hashes ||
          kinds.some((k) => log.hashes[k] !== session.source.hashes[k]) ||
          session.sample
        )
          throw Error("Choose a draft from these exact source files");
        const changes: Draft[] = log.changes.map((c: Draft) => {
          const { site, kind, id, field, value, basis } = c;
          if (
            ![site, kind, id, field, value, basis].every(
              (v) => typeof v === "string",
            )
          )
            throw Error("Invalid correction");
          return { site, kind, id, field, value, basis };
        });
        applyDraft(data, changes);
        if (token === nonce.current) reset({ ...session, changes });
        return;
      }
      const source = await loadFiles(files);
      if (token !== nonce.current) return;
      if (mode === "source") reset({ source, changes: [], sample: false });
      else if (mode === "preflight" && session) {
        setPreflight({
          hashes: source.hashes,
          different: compareSources(session.source.hashes, source.hashes),
          checkedAt: new Date().toISOString(),
        });
      } else if (data && session) {
        reconcile(data, read(source.files, true), session.changes);
        setAfter(source);
      }
    } catch (e) {
      if (token === nonce.current)
        setError(e instanceof Error ? e.message : "Could not read extracts");
    }
  }
  function chooser(label: string, mode: Mode) {
    return (
      <label className="block text-sm">
        {label}
        <input
          className="block max-w-full py-2"
          type="file"
          multiple={mode !== "restore"}
          accept={mode === "restore" ? ".json" : ".csv"}
          onChange={(e) => {
            void load(Array.from(e.target.files ?? []), mode);
            e.target.value = "";
          }}
        />
      </label>
    );
  }
  const visible =
    result?.preview.filter((r) =>
      [r.row.site, r.kind, r.id, ...r.flags]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
    ) ?? [];
  function update(changes: Draft[]) {
    if (!session || !data) return;
    try {
      applyDraft(data, changes);
      reset({ ...session, changes });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <details className="rounded-xl border border-slate-700 bg-slate-950 p-5 text-slate-200">
      <summary className="cursor-pointer font-semibold text-teal-200">
        SAP master data review · Draft
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        <p>
          Check mapped extracts across sites. Source rows stay local until
          downloaded. No SAP updates or register imports occur here. Use
          approved, de-identified extracts only.
        </p>
        <details>
          <summary className="cursor-pointer text-teal-200">
            File names and column headers
          </summary>
          <p>
            Use UTF-8 CSV, up to 5,000 rows per file. Keep keys as text. Use a
            stable site or organizational scope and a unique source ID per type
            in that scope. Map BOM lines and plan items to distinct IDs. Map
            task_code to the task ID. Use calendar_days or run_hours. Use opaque
            partner comparison keys.
          </p>
          {kinds.map((k) => (
            <p key={k} className="break-all">
              <b>{k}.csv</b> <code>{header(k)}</code>
            </p>
          ))}
          <p>
            Include locations for equipment, equipment and materials for BOMs,
            equipment and tasks for plans, and accounts for centres. References
            resolve within scope. Shared keys only suggest a review. Never merge
            records on that signal alone.
          </p>
        </details>
        {!session && (
          <>
            <button
              type="button"
              className={action}
              onClick={() =>
                reset({
                  source: { files: example, hashes: {} },
                  changes: [],
                  sample: true,
                })
              }
            >
              Explore sample
            </button>
            {chooser("Choose baseline CSVs", "source")}
          </>
        )}
        {error && (
          <p role="alert" className="text-amber-300">
            {error}
          </p>
        )}
        {session && result && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <strong>
                {session.sample ? "Synthetic sample" : "Local extracts"} ·{" "}
                {result.baseline.length} rows
              </strong>
              <span>
                {result.baseline.filter((r) => r.flags.length).length}{" "}
                originally flagged ·{" "}
                {result.preview.filter((r) => r.flags.length).length} flagged in
                draft
              </span>
              <button className={control} onClick={() => reset()}>
                Clear review
              </button>
            </div>
            <p>
              Coverage ·{" "}
              {kinds.filter((k) => session.source.files[k]).join(", ")}. All
              other domains are outside this review.
            </p>
            <input
              className={control}
              aria-label="Filter records"
              placeholder="Site, type, ID or finding"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            {edit && (
              <form
                className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-800 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  update([...session.changes, edit]);
                }}
              >
                <b>
                  {edit.site} / {edit.kind} / {edit.id}
                </b>
                <label>
                  Field
                  <select
                    className={control}
                    value={edit.field}
                    onChange={(e) =>
                      setEdit({ ...edit, field: e.target.value, value: "" })
                    }
                  >
                    {fields[edit.kind].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Proposed value
                  <input
                    className={control}
                    maxLength={512}
                    value={edit.value}
                    onChange={(e) =>
                      setEdit({ ...edit, value: e.target.value })
                    }
                  />
                </label>
                <label>
                  Evidence reference
                  <input
                    required
                    maxLength={512}
                    className={control}
                    value={edit.basis}
                    onChange={(e) =>
                      setEdit({ ...edit, basis: e.target.value })
                    }
                  />
                </label>
                <button className={action}>Stage correction</button>
                <button
                  type="button"
                  className={control}
                  onClick={() => setEdit(undefined)}
                >
                  Cancel
                </button>
              </form>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Draft findings</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(page * 25, page * 25 + 25).map((r) => (
                    <tr
                      className="border-t border-slate-700"
                      key={r.kind + r.line}
                    >
                      <td className="py-2">
                        <details>
                          <summary className="cursor-pointer">
                            {r.row.site} / {r.kind} / {r.id || "(blank)"}
                          </summary>
                          Data row {r.line}
                          <pre className="whitespace-pre-wrap break-all">
                            {JSON.stringify(r.row, null, 2)}
                          </pre>
                        </details>
                      </td>
                      <td>
                        {r.flags.join(" · ") || "No flags"}
                        {r.related.length > 0 && (
                          <p>Group sample · {r.related.join(", ")}</p>
                        )}
                      </td>
                      <td>
                        {r.unique ? (
                          <button
                            className={control}
                            onClick={() =>
                              setEdit({
                                site: r.row.site,
                                kind: r.kind,
                                id: r.id,
                                field: fields[r.kind][0],
                                value: "",
                                basis: "",
                              })
                            }
                          >
                            Review
                          </button>
                        ) : (
                          "Resolve key at source"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className={control}
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>{" "}
            {visible.length} records{" "}
            <button
              className={control}
              disabled={visible.length <= (page + 1) * 25}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
            <h3 className="font-semibold">
              Proposed changes · {session.changes.length}
            </h3>
            {session.changes.map((c, i) => (
              <p key={i}>
                {c.site} / {c.kind} / {c.id} · {c.field} →{" "}
                {c.value || "(clear)"} · {c.basis}{" "}
                <button
                  className={control}
                  onClick={() => update(session.changes.filter((x) => x !== c))}
                >
                  Remove
                </button>
              </p>
            ))}
            <p>
              Editing the draft clears the comparison. Downloads include source
              records and evidence. Keep them in approved storage. Restored
              changes remain unapproved.
            </p>
            <button
              className={action}
              onClick={() =>
                download({
                  version: 1,
                  draft: true,
                  sample: session.sample,
                  hashes: session.source.hashes,
                  changes: session.changes,
                  preflight,
                  afterHashes: after?.hashes,
                  ...result,
                })
              }
            >
              Download draft and findings
            </button>
            {!session.sample && session.changes.length > 0 && !edit && (
              <section className="rounded-lg border border-slate-600 p-4">
                <h3 className="font-semibold">
                  Recheck the source before independent review
                </h3>
                <p>
                  Select a fresh export with the same files and ordering. This
                  check compares file bytes. It cannot verify the export time or
                  SAP connection.
                </p>
                {chooser("Check current CSVs against baseline", "preflight")}
                {preflight && (
                  <p role="status">
                    {preflight.different.length
                      ? "Review on hold. Changed or missing files · " +
                        preflight.different.join(", ") +
                        ". Investigate and start a new draft if the source changed."
                      : "Selected files match the original bytes."}{" "}
                    Checked {preflight.checkedAt}
                  </p>
                )}
              </section>
            )}
            {!session.sample &&
              preflight &&
              preflight.different.length === 0 &&
              session.changes.length > 0 &&
              Handoff &&
              !edit && (
                <Handoff
                  key={revision}
                  hashes={session.source.hashes}
                  changes={session.changes}
                />
              )}
            {session.sample ? (
              <button
                className={control}
                onClick={() => setAfter(session.source)}
              >
                Compare original sample
              </button>
            ) : (
              <>
                {chooser("Restore corrections from a saved draft", "restore")}
                {chooser("Compare a later set of CSVs", "after")}
              </>
            )}
            {result.comparison && result.summary && (
              <div>
                <h3 className="text-lg font-semibold">
                  Later extract · {result.summary.result}
                </h3>
                <p>
                  {result.summary.matched} of {result.summary.requested}{" "}
                  requested fields match · {result.summary.unchanged} unchanged
                  · {result.summary.conflicts} conflicting ·{" "}
                  {result.summary.unverified} unverified
                </p>
                <p>
                  {result.summary.unexpected} unexpected field changes ·{" "}
                  {result.summary.added} added rows · {result.summary.missing}{" "}
                  missing rows · {result.summary.ambiguousRows} rows with
                  unresolved keys
                </p>
                <p>
                  {result.summary.flaggedRows} rows still have warnings,
                  including {result.summary.newFlags} new warnings. Comparison
                  covers mapped fields after whitespace trimming.
                </p>
                <p>
                  Matching values do not establish approval or SAP execution.
                  Full evidence is in the download. Showing up to 50 exceptions
                  and draft checks.
                </p>
                {result.comparison
                  .filter(
                    (c) =>
                      c.match || c.status !== "No flags" || c.deltas.length,
                  )
                  .sort(
                    (a, b) =>
                      Number(b.deltas.some((d) => d.outcome !== "Matched")) -
                      Number(a.deltas.some((d) => d.outcome !== "Matched")),
                  )
                  .slice(0, 50)
                  .map((c, i) => (
                    <p key={i}>
                      {(c.old ?? c.now)?.row.site} / {c.kind} / {c.id} ·{" "}
                      {c.status} <b>{c.match}</b> {c.now?.flags.join(" · ")}
                      {c.deltas.map((d) => (
                        <span key={d.field} className="block break-all">
                          {d.field} · {d.outcome} · Before{" "}
                          {JSON.stringify(d.before)} · Expected{" "}
                          {JSON.stringify(d.expected)} · Observed{" "}
                          {JSON.stringify(d.observed)}
                        </span>
                      ))}
                    </p>
                  ))}
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
