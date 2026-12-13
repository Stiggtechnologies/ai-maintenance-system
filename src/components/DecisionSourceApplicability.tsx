import { useState } from "react";
import { getControlledDocumentRegister, type ControlledDocument } from "../services/controlledDocumentsService";

export function DecisionSourceApplicability({ sourceId }: { sourceId: string }) {
  const [matches, setMatches] = useState<ControlledDocument[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function checkRevision() {
    setLoading(true);
    setError(false);
    setMatches(null);
    try {
      const register = await getControlledDocumentRegister();
      setMatches(register.documents.filter(document => document.sourceId === sourceId));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-2 text-xs text-slate-300">
      <button type="button" disabled={loading} onClick={checkRevision} className="text-cyan-300 underline">
        {loading ? "Checking revision…" : "Check revision and equipment applicability"}
      </button>
      {error && <p role="alert">The revision register could not be loaded. Try again.</p>}
      {matches?.length === 0 && <p role="status">This source has no controlled revision in your workspace.</p>}
      {matches?.map(document => (
        <div key={document.id} className="mt-2 space-y-1">
          <p>{document.documentNumber} · Revision {document.revisionLabel} · {document.controlStatus.replaceAll("_", " ")} · {document.securityStatus}</p>
          <p>Recorded applicability · {document.applicability}</p>
          <p>Site · {document.siteId ?? "Unspecified"}</p>
          <p>Component · {document.componentId ?? "Unspecified"}</p>
          <p>Asset · {document.assetId ?? "Unspecified"}</p>
        </div>
      ))}
    </div>
  );
}
