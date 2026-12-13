import type { ControlledDocument, DocumentScopeMatch } from "../../services/controlledDocumentsService";

export function compareRevisionScope(
  document: ControlledDocument,
  selected: DocumentScopeMatch,
) {
  if (
    document.controlStatus !== "effective" ||
    !["cleared", "released"].includes(document.securityStatus)
  ) {
    return "This revision has no effective, security-cleared mapping.";
  }
  if (document.componentId && document.installationMatches !== true) {
    return "The recorded component installation cannot be confirmed.";
  }
  if (!document.siteId && !document.assetId && !document.componentId) {
    return "This revision has no registered equipment scope.";
  }
  if (
    (document.siteId && document.siteId !== selected.site_id) ||
    (document.assetId && document.assetId !== selected.asset_id) ||
    (document.componentId && document.componentId !== selected.component_id)
  ) {
    return "The recorded scope does not match your selection.";
  }
  if (
    (selected.component_id && !document.componentId) ||
    (selected.asset_id && !document.assetId)
  ) {
    return "The approved revision names a broader scope. Applicability to your selection needs review.";
  }
  return "The approved revision matches the selected equipment scope.";
}
