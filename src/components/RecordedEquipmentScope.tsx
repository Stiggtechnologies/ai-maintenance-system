import type { ControlledDocument } from "../services/controlledDocumentsService";

export function RecordedEquipmentScope({
  document,
}: {
  document: ControlledDocument;
}) {
  const asset = [document.assetName, document.assetTag]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="mt-1 space-y-1 text-xs">
      <p>Site · {document.siteName || document.siteId || "Unspecified"}</p>
      <p>Asset · {asset || document.assetId || "Unspecified"}</p>
      <p>
        Component ·{" "}
        {document.componentName || document.componentId || "Unspecified"}
      </p>
      {document.installationMatches === false && (
        <p role="status" className="text-amber-300">
          The current component installation differs from this revision’s
          recorded scope. Review applicability before relying on it.
        </p>
      )}
    </div>
  );
}
