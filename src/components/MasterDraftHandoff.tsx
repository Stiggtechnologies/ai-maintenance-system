import { useState } from "react";
import { useAsyncData } from "../hooks/useAsyncData";
import {
  loadDataStewardWorkspace,
  reviewMasterDraft,
  type DraftReceipt,
} from "../services/dataStewardAgentService";
import { masterDraftDigest } from "../lib/master-data/digest";
import type { Draft, Files } from "../lib/master-data/review";
import { useAuth } from "./AuthProvider";

const control =
  "rounded border border-slate-600 bg-slate-900 px-3 py-2 text-white disabled:opacity-40";
export function MasterDraftHandoff({
  source,
  hashes,
  changes,
}: {
  source: string;
  hashes: Files;
  changes: Draft[];
}) {
  const { profile } = useAuth();
  const { data, error, loading, refetch } = useAsyncData(
    loadDataStewardWorkspace,
    [],
    { isEmpty: () => false },
  );
  const [assessment, setAssessment] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<DraftReceipt>();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = data?.assessments.find((a) => a.id === assessment);
  const author = selected?.createdBy === profile?.id;
  async function submit(action: "assign" | "accept" | "reject" | "check") {
    if (!selected || busy) return;
    setBusy(true);
    setFailure("");
    setReceipt(undefined);
    try {
      const hash = await masterDraftDigest(hashes, changes, source);
      const next = await reviewMasterDraft(
        assessment,
        action,
        hash,
        action === "assign" ? reviewer : null,
        action === "check" ? "" : note.trim(),
      );
      if (next.sha256 !== hash) throw Error("Review fingerprint mismatch");
      setReceipt(next);
      setNote("");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Review failed");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p>Loading review assignments…</p>;
  if (error || !data)
    return (
      <p role="alert">
        Review unavailable. <button onClick={refetch}>Retry</button>
      </p>
    );
  return (
    <section className="space-y-3 rounded-lg border border-teal-400/30 p-4">
      <h4 className="font-semibold">Independent draft review</h4>
      <p>
        Use a fresh Data Steward assessment for this scope. Assignment also
        allows review of its findings. Share the downloaded draft and original
        CSVs through an approved channel. The reviewer must load those CSVs,
        restore the draft and check the assignment here.
      </p>
      <p>
        Only the fingerprint, assignment and review notes go to Data Governance.
        Keep source values out of notes. Acceptance covers staged edits only. It
        never releases changes to the source system.
      </p>
      <fieldset disabled={busy} className="grid gap-3">
        <label>
          Data Steward assessment
          <select
            className={control}
            value={assessment}
            onChange={(e) => {
              setAssessment(e.target.value);
              setReceipt(undefined);
              setFailure("");
              setReviewer("");
              setNote("");
            }}
          >
            <option value="">Select an assessment</option>
            {data.assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.domainLabel} · {a.createdAt} · {a.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        <button
          className={control}
          disabled={!selected}
          onClick={() => submit("check")}
        >
          Check assignment and fingerprint
        </button>
        {receipt && (
          <div role="status" className="break-all">
            <p>
              Draft {receipt.status} · Review due {receipt.dueDate}
            </p>
            <p>SHA-256 {receipt.sha256}</p>
            <p>{receipt.assignmentNote}</p>
            <p>{receipt.note}</p>
          </div>
        )}
        {selected && author && !receipt && (
          <label>
            Independent reviewer
            <select
              className={control}
              value={reviewer}
              onChange={(e) => setReviewer(e.target.value)}
            >
              <option value="">Select a reviewer</option>
              {data.reviewers
                .filter((r) => r.id !== profile?.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || r.email || r.id} · {r.role}
                  </option>
                ))}
            </select>
          </label>
        )}
        {selected &&
          ((author && !receipt) ||
            (receipt?.status === "pending" &&
              receipt.reviewer === profile?.id)) && (
            <>
              <label>
                Review note (20–1,000 characters)
                <textarea
                  className={control}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {author ? (
                <button
                  className={control}
                  disabled={!reviewer || note.trim().length < 20}
                  onClick={() => submit("assign")}
                >
                  Assign seven-day review
                </button>
              ) : (
                <div>
                  <button
                    className={control}
                    disabled={note.trim().length < 20}
                    onClick={() => submit("accept")}
                  >
                    Accept draft
                  </button>{" "}
                  <button
                    className={control}
                    disabled={note.trim().length < 20}
                    onClick={() => submit("reject")}
                  >
                    Reject draft
                  </button>
                </div>
              )}
            </>
          )}
      </fieldset>
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}
