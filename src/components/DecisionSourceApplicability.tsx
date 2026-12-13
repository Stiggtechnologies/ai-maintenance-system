import { compareRevisionScope } from "../lib/onboarding/compareRevisionScope";
import { DocumentScopePicker } from "./DocumentScopePicker";
import { RecordedEquipmentScope } from "./RecordedEquipmentScope";
import { useState } from "react";
import {
  getControlledDocumentRegister,
  type ControlledDocument,
  type DocumentScopeMatch,
} from "../services/controlledDocumentsService";

export function DecisionSourceApplicability({
  sourceId,
}: {
  sourceId: string;
}) {
  const [matches, setMatches] = useState<ControlledDocument[] | null>(null);
  const [selected, setSelected] = useState<DocumentScopeMatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function checkRevision() {
    setLoading(true);
    setError(false);
    setMatches(null);
    setSelected(null);
    try {
      const register = await getControlledDocumentRegister();
      setMatches(
        register.documents.filter((document) => document.sourceId === sourceId),
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-2 text-xs text-slate-300">
      <button
        type="button"
        disabled={loading}
        onClick={checkRevision}
        className="text-cyan-300 underline"
      >
        {loading
          ? "Checking revision…"
          : "Check revision and equipment applicability"}
      </button>
      {error && (
        <p role="alert">
          The revision register could not be loaded. Try again.
        </p>
      )}
      {matches?.length === 0 && (
        <p role="status">
          This source has no controlled revision in your workspace.
        </p>
      )}
      {matches && <a className="mt-2 block text-cyan-300 underline" target="_blank" rel="noopener noreferrer"
        href={`/knowledge?source=${encodeURIComponent(sourceId)}#controlled-documents-title`}>
        Open this source in document control
      </a>}
      {matches && matches.length > 0 && (
        <fieldset className="mt-2">
          <legend>Compare this source with your equipment</legend>
          <DocumentScopePicker onSelect={setSelected} />
        </fieldset>
      )}
      {matches?.map((document) => (
        <div key={document.id} className="mt-2 space-y-1">
          <p>
            {document.documentNumber} · Revision {document.revisionLabel} ·{" "}
            {document.controlStatus.replaceAll("_", " ")} ·{" "}
            {document.securityStatus}
          </p>
          <p>Recorded applicability · {document.applicability}</p>
          <RecordedEquipmentScope document={document} />
          {selected && <p>{compareRevisionScope(document, selected)}</p>}
        </div>
      ))}
    </div>
  );
}
