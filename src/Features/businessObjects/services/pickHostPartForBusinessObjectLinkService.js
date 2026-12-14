import { setToaster } from "Features/layout/layoutSlice";

import { getHoveredHostPart } from "Features/hostParts/utils/hoveredHostPartStore";

import toggleBusinessObjectHostPartLinkService from "./toggleBusinessObjectHostPartLinkService";
import { PART_LINK_MODE } from "../utils/businessObjectPartLinks";
import { getHostPartKindOfPartType } from "../utils/businessObjectHostPartLinks";
import { selectLinkBrushPartType } from "../utils/linkToolSelectors";

const REFUSAL_LABELS = {
  ALREADY_LINKED:
    "Cette annotation est déjà liée en entier à l'ouvrage : rien à inclure",
  NOT_LINKED: "Cette annotation n'est pas liée à l'ouvrage : rien à exclure",
  NO_PART: "La partie survolée n'existe plus : survolez-la à nouveau",
  UNSTABLE_ZONE:
    "Zone délimitée par des lignes qui se croisent sans point commun : elle ne peut pas être liée",
};

// Click of the link brush in the 2D editor ("Pinceau" tool of the picking
// mode, InteractionLayer): links the zone / segment under the cursor — the
// part BusinessObjectPartLinksLayer2d outlines (hoveredHostPartStore) — to
// the armed business object, or toggles / replaces its link, and toasts a
// refusal. The caller stays in the mode (only Escape exits it).
export default async function pickHostPartForBusinessObjectLinkService({
  getState,
  dispatch,
}) {
  const state = getState();
  const partType = selectLinkBrushPartType(state);
  const businessObjectId = state.businessObjects.linkingBusinessObjectId;
  const part = getHoveredHostPart();
  if (!partType || !businessObjectId || !part) return;
  // the hover was computed for the other part type: stale
  if (part.kind !== getHostPartKindOfPartType(partType)) return;

  const warn = (message, severity = "warning") =>
    dispatch(setToaster({ message, severity }));
  if (!part.valid) {
    warn(REFUSAL_LABELS.UNSTABLE_ZONE);
    return;
  }

  try {
    const result = await toggleBusinessObjectHostPartLinkService({
      hostId: part.hostId,
      kind: part.kind,
      partKey: part.partKey,
      businessObjectId,
      mode:
        state.businessObjects.linkingMode === "EXCLUDE"
          ? PART_LINK_MODE.EXCLUDE
          : PART_LINK_MODE.INCLUDE,
      projectId: state.projects.selectedProjectId,
      scopeId: state.scopes.selectedScopeId,
      // edges: segment / continuous edges / whole annotation
      edgeScopeMode: state.mapEditor.edgeScopeMode,
    });
    if (!result.action) {
      warn(
        REFUSAL_LABELS[result.reason] ?? "Cette partie ne peut pas être liée"
      );
    }
  } catch (error) {
    console.error("[businessObjectLinkBrush] 2D link failed", error);
    warn(error?.message ?? "Échec de la liaison de la partie", "error");
  }
}
