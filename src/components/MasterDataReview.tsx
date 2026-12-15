import {
  mapExports,
  suggestSource,
  sourceKey,
  sourceTypes,
  type Profile,
} from "../lib/master-data/source";
import { journalHeader, recoveryDraft } from "../lib/master-data/recovery";
import { masterDraftDigest } from "../lib/master-data/digest";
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
type Session = {
  profile: Profile;
  source: Source;
  changes: Draft[];
  sample: boolean;
};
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

  return result;
}
function download(payload: unknown, name = "master-data-draft.json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function RecoveryReview({
  session,
  after,
}: {
  session: Session;
  after: Source;
}) {
  const [current, setCurrent] = useState<File[]>([]);
  const [journal, setJournal] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<{
    changes: Draft[];
    hashes: Files;
    originalDigest: string;
    journalHash: string;
  }>();
  async function prepare() {
    if (!journal || !current.length || busy) return;
    setPlan(undefined);
    setBusy(true);
    setError("");
    try {
      if (journal.size > 5000000)
        throw Error("Use a change document CSV up to 5 MB");
      const fresh = await loadFiles(current);
      fresh.files = mapExports(fresh.files, session.profile);
      const different = compareSources(after.hashes, fresh.hashes);
      if (different.length)
        throw Error(
          "Recovery on hold. The current export differs from the recorded result for " +
            different.join(", ") +
            ".",
        );
      const journalHash = await sha256File(journal);
      if (!journalHash)
        throw Error("Could not fingerprint the change documents");
      const originalDigest = await masterDraftDigest(
        session.source.hashes,
        session.changes,
        sourceKey(session.profile),
      );
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await journal.arrayBuffer(),
      );
      const changes = recoveryDraft(
        read(session.source.files, true),
        session.changes,
        read(after.files, true),
        read(fresh.files, true),
        text,
        originalDigest,
      );
      setPlan({ changes, hashes: fresh.hashes, originalDigest, journalHash });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare recovery");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="my-4 space-y-3 rounded-lg border border-amber-400/40 p-4">
      <summary className="cursor-pointer font-semibold text-amber-200">
        Prepare a separate recovery draft
      </summary>
      <p>
        Use the comparison above as the recorded batch result. Select a fresh
        export in the same order and a mapped change document CSV for one batch.
        Include one row per completed field using this header.
      </p>
      <code className="break-all">{journalHeader}</code>
      <p>
        Only matching changes can be proposed for reversal. Verify source
        authenticity, document references, timing and downstream effects
        independently. The browser cannot confirm who changed the source system.
      </p>
      <fieldset disabled={busy} className="grid gap-3">
        <label>
          Current recovery CSVs
          <input
            type="file"
            multiple
            accept=".csv"
            className="block"
            onChange={(e) => {
              setCurrent(Array.from(e.target.files ?? []));
              setError("");
              setPlan(undefined);
            }}
          />
        </label>
        <label>
          Change document CSV
          <input
            type="file"
            accept=".csv"
            className="block"
            onChange={(e) => {
              setJournal(e.target.files?.[0]);
              setError("");
              setPlan(undefined);
            }}
          />
        </label>
        <button
          type="button"
          className={control}
          disabled={!current.length || !journal}
          onClick={prepare}
        >
          Check recovery evidence
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="text-amber-300">
          {error}
        </p>
      )}
      {plan && (
        <>
          <p role="status">
            {plan.changes.length} proposed reversals · Independent review
            required
          </p>
          <div className="max-h-72 overflow-auto">
            {plan.changes.map((c, i) => (
              <p key={i} className="break-all">
                {c.site} / {c.kind} / {c.id} · Restore {c.field} to{" "}
                {JSON.stringify(c.value)} · {c.basis}
              </p>
            ))}
          </div>
          <p>
            Save the original findings first. Start a new review with the
            current recovery CSVs, restore this new draft and obtain a separate
            review. No previous decision carries over.
          </p>
          <button
            className={action}
            type="button"
            onClick={() =>
              download(
                {
                  version: 2,
                  profile: session.profile,
                  draft: true,
                  sample: false,
                  ...plan,
                },
                "master-data-recovery-draft.json",
              )
            }
          >
            Download recovery draft
          </button>
        </>
      )}
    </details>
  );
}
export function MasterDataReview({
  handoff: Handoff,
}: {
  handoff?: import("react").ComponentType<{
    source: string;
    hashes: Files;
    changes: Draft[];
  }>;
} = {}) {
  const [pending, setPending] = useState<{
    source: Source;
    options: Profile["columns"];
  }>();
  const [profile, setProfile] = useState<Profile>({
    system: "generic_cmms",
    instance: "",
    columns: {},
  });
  function start() {
    if (!pending) return;
    try {
      const files = mapExports(pending.source.files, profile);
      read(files, true);
      reset({
        source: { files, hashes: pending.source.hashes },
        profile,
        changes: [],
        sample: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the mapping");
    }
  }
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
  const proposals = useMemo(() => {
    if (!session?.changes.length || !result) return [];
    const original = new Map(
      result.baseline
        .filter((r) => r.unique)
        .map((r) => [JSON.stringify([r.row.site, r.kind, r.id]), r]),
    );
    return session.changes.map((change) => {
      const source = original.get(
        JSON.stringify([change.site, change.kind, change.id]),
      );
      if (!source) throw Error("Missing original for staged edit");
      return { change, line: source.line, before: source.row[change.field] };
    });
  }, [result, session]);
  function reset(next?: Session) {
    nonce.current++;
    setRevision((v) => v + 1);
    setSession(next);
    setPending(undefined);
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
          log.version !== 2 ||
          !log.profile ||
          sourceKey(log.profile) !== sourceKey(session.profile) ||
          !Array.isArray(log.changes) ||
          log.changes.length > 50000 ||
          !log.hashes ||
          kinds.some((k) => log.hashes[k] !== session.source.hashes[k]) ||
          session.sample
        )
          throw Error(
            "Choose a draft from these exact source files, system, installation and mapping",
          );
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
      if (mode === "source") {
        const { columns, options } = suggestSource(source.files);
        setPending({ source, options });
        setProfile((p) => ({ ...p, columns }));
      } else if (mode === "preflight" && session) {
        setPreflight({
          hashes: source.hashes,
          different: compareSources(session.source.hashes, source.hashes),
          checkedAt: new Date().toISOString(),
        });
      } else if (data && session) {
        source.files = mapExports(source.files, session.profile);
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
        Master data review · Draft
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        <p>
          Check mapped extracts across sites. Source rows stay local until
          downloaded. No source updates or register imports occur here. Use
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
                  profile: {
                    system: "other",
                    instance: "SAMPLE",
                    columns: suggestSource(example).columns,
                  },
                  changes: [],
                  sample: true,
                })
              }
            >
              Explore sample
            </button>
            <p>
              Use exports from SAP, Maximo or another CMMS, EAM, EMS or ERP.
              Name each CSV by record type below and map its column headings.
              This workflow reads files only.
            </p>
            <div className="flex flex-wrap gap-3">
              <label>
                Source system
                <select
                  className={control}
                  value={profile.system}
                  onChange={(e) =>
                    setProfile({ ...profile, system: e.target.value })
                  }
                >
                  {Object.entries(sourceTypes).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Installation code
                <input
                  className={control}
                  placeholder="e.g. PLANT-QA"
                  value={profile.instance}
                  onChange={(e) =>
                    setProfile({ ...profile, instance: e.target.value })
                  }
                />
              </label>
            </div>
            {chooser("Choose baseline CSVs", "source")}
            {pending && (
              <section className="space-y-3">
                <p>
                  Select the column for each field. Include only the columns in
                  scope. Preserve IDs and use a unique installation code without
                  credentials or customer names.
                </p>
                {kinds
                  .filter((k) => pending.options[k])
                  .map((k) => (
                    <fieldset key={k} className="flex flex-wrap gap-2">
                      <legend>{k}.csv</legend>
                      {header(k)
                        .split(",")
                        .map((field, i) => (
                          <label key={field}>
                            {field}
                            <select
                              aria-label={k + " " + field}
                              className={control}
                              value={profile.columns[k]?.[i]}
                              onChange={(e) => {
                                const next = [...profile.columns[k]!];
                                next[i] = e.target.value;
                                setProfile({
                                  ...profile,
                                  columns: { ...profile.columns, [k]: next },
                                });
                              }}
                            >
                              <option value="">Choose column</option>
                              {pending.options[k]?.map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                    </fieldset>
                  ))}
                <button className={action} onClick={start}>
                  Use mapped files
                </button>
              </section>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-amber-300">
            {error}
          </p>
        )}
        {session && result && (
          <>
            <details>
              <summary className="cursor-pointer text-teal-200">
                {
                  sourceTypes[
                    session.profile.system as keyof typeof sourceTypes
                  ]
                }{" "}
                · {session.profile.instance} · Source mapping
              </summary>
              {kinds
                .filter((k) => session.profile.columns[k])
                .map((k) => (
                  <p key={k}>
                    {k} ·{" "}
                    {session.profile.columns[k]
                      ?.map((v, i) => v + " → " + header(k).split(",")[i])
                      .join(" · ")}
                  </p>
                ))}
            </details>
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
            {proposals.length > 0 && (
              <div className="max-h-96 overflow-auto">
                <table
                  aria-label="Staged field changes"
                  className="w-full text-left"
                >
                  <thead className="sticky top-0 bg-slate-900">
                    <tr>
                      <th>Source record</th>
                      <th>Field</th>
                      <th>Original</th>
                      <th>Proposed</th>
                      <th>Evidence reference</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposals.map(({ change: c, line, before }, i) => (
                      <tr
                        className="border-t border-slate-700 align-top"
                        key={i}
                      >
                        <td className="break-all py-2">
                          {c.site} / {c.kind} / {c.id}
                          <br />
                          Data row {line}
                        </td>
                        <td>{c.field}</td>
                        <td className="whitespace-pre-wrap break-all">
                          {before || <em>Blank</em>}
                        </td>
                        <td className="whitespace-pre-wrap break-all text-teal-200">
                          {c.value.trim() || <strong>Clear field</strong>}
                        </td>
                        <td className="whitespace-pre-wrap break-all">
                          {c.basis}
                        </td>
                        <td>
                          <button
                            className={control}
                            onClick={() =>
                              update(session.changes.filter((x) => x !== c))
                            }
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p>
              Editing the draft clears the comparison. Downloads include source
              records and evidence. Keep them in approved storage. Restored
              changes remain unapproved.
            </p>
            <button
              className={action}
              onClick={() =>
                download({
                  version: 2,
                  profile: session.profile,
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
                  source connection.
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
                  source={sourceKey(session.profile)}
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
                  Matching values do not establish approval or source execution.
                  Full evidence is in the download. Showing up to 50 exceptions
                  and draft checks.
                </p>
                {!session.sample &&
                  after &&
                  !edit &&
                  result.summary.matched > 0 && (
                    <RecoveryReview session={session} after={after} />
                  )}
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
