import { useEffect, useState } from "react";
import {
  searchDocumentScope,
  type DocumentScopeKind,
  type DocumentScopeMatch,
} from "../services/controlledDocumentsService";

export function DocumentScopePicker({
  onSelect,
}: {
  onSelect?: (scope: DocumentScopeMatch | null) => void;
} = {}) {
  const [kind, setKind] = useState<DocumentScopeKind | "">("");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<DocumentScopeMatch[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [status, setStatus] = useState("");
  const selected = matches.find((match) => match.id === selectedId);

  useEffect(() => {
    if (!kind || query.trim().length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await searchDocumentScope(kind, query);
        if (active) {
          setMatches(result);
          setStatus(
            result.length ? "" : "No matches. Try another name or asset tag.",
          );
        }
      } catch {
        if (active)
          setStatus("Search could not load. Change the search to try again.");
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, query]);

  function changeQuery(value: string) {
    onSelect?.(null);
    setQuery(value);
    setMatches([]);
    setSelectedId("");
    setStatus(value.trim().length >= 2 ? "Searching…" : "");
  }

  return (
    <div className="space-y-2 text-sm text-industrial-text">
      <label className="block">
        Registered equipment scope
        <select
          value={kind}
          className="block w-full"
          onChange={(event) => {
            setKind(event.target.value as typeof kind);
            changeQuery("");
          }}
        >
          <option value="">No registered equipment selected</option>
          <option value="site">Site</option>
          <option value="asset">Asset</option>
          <option value="component">Installed component</option>
        </select>
      </label>
      {kind && (
        <>
          <label className="block">
            Search by {kind === "site" ? "site name" : "name or asset tag"}
            <input
              className="block w-full"
              value={query}
              minLength={2}
              maxLength={160}
              required
              onChange={(event) => changeQuery(event.target.value)}
            />
          </label>
          <label className="block">
            Matching equipment
            <select
              className="block w-full"
              required
              value={selectedId}
              onChange={(event) => {
                setSelectedId(event.target.value);
                onSelect?.(
                  matches.find((match) => match.id === event.target.value) ??
                    null,
                );
              }}
            >
              <option value="">Choose a match</option>
              {matches.map((match) => (
                <option value={match.id} key={match.id}>
                  {match.label}
                </option>
              ))}
            </select>
          </label>
          {status && <p role="status">{status}</p>}
        </>
      )}
      <input type="hidden" name="siteId" value={selected?.site_id ?? ""} />
      <input type="hidden" name="assetId" value={selected?.asset_id ?? ""} />
      <input
        type="hidden"
        name="componentId"
        value={selected?.component_id ?? ""}
      />
    </div>
  );
}
