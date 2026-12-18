import { setToaster } from "Features/layout/layoutSlice";

import IconIntersect from "Features/icons/IconIntersect";

import intersectAnnotationsService, {
  isIntersectable,
} from "Features/annotationIntersection/services/intersectAnnotationsService";

import { EDITOR_3D } from "../../constants/commandEditors";
import { getSelectionGate } from "../../utils/selectionCommandState";

const SELECTION_REASON =
  "Sélectionnez au moins deux annotations (surfaces, lignes ou mailles 3D)";

const plural = (count, one, many) => (count > 1 ? many : one);

function getSkippedMessages(skipped, danglingCount) {
  const { NOT_EDITABLE, HOST, FAILED } = skipped;
  const messages = [];
  if (danglingCount) {
    messages.push(
      `${danglingCount} ${plural(danglingCount, "tracé ignoré", "tracés ignorés")} : l'intersection s'arrête au milieu d'une face`
    );
  }
  if (NOT_EDITABLE) {
    messages.push(
      `${NOT_EDITABLE} ${plural(NOT_EDITABLE, "annotation non modifiée", "annotations non modifiées")} : faces non éditables (révolution, profil…)`
    );
  }
  if (HOST) {
    messages.push(
      `${HOST} ${plural(HOST, "annotation ignorée", "annotations ignorées")} : ouvertures ou soustractions en cours`
    );
  }
  if (FAILED) {
    messages.push(
      `${FAILED} ${plural(FAILED, "annotation non traitée", "annotations non traitées")} (géométrie non exploitable)`
    );
  }
  return messages;
}

// One run at a time: the reads are async, a second run must not start from
// the rows the first one is about to rewrite.
let isRunning = false;

// « Intersection » (3D — Features/annotationIntersection): every selected
// annotation gets, as edges of its mesh, the curve along which it goes
// through the other selected ones. Each annotation stays one annotation (an
// `isMesh3d` mesh); the part of a face on each side of the curve can then be
// selected and deleted. One Ctrl+Z undoes the whole command.
export default {
  key: "INTERSECT",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Intersection",
  Icon: IconIntersect,
  editors: [EDITOR_3D],
  getState(ctx) {
    const gate = getSelectionGate(ctx, { min: 2 });
    if (gate) return gate;
    if (ctx.selectedAnnotations.filter(isIntersectable).length < 2) {
      return { enabled: false, reason: SELECTION_REASON };
    }
    return { enabled: true };
  },
  async run(ctx, { dispatch, getThreedEditor }) {
    if (isRunning) return;
    isRunning = true;
    const toast = (message, severity) =>
      dispatch(
        setToaster({ message, severity, isError: severity === "error" })
      );
    try {
      const result = await intersectAnnotationsService({
        annotations: ctx.selectedAnnotations,
        editor: getThreedEditor?.(),
        dispatch,
      });
      if (result.status !== "done") {
        toast("Intersection impossible", "warning");
        return;
      }
      const skippedMessages = getSkippedMessages(
        result.skipped,
        result.danglingCount
      );
      if (result.modifiedCount) {
        const done = `Intersection tracée sur ${result.modifiedCount} ${plural(result.modifiedCount, "annotation", "annotations")} (Ctrl+Z pour annuler)`;
        toast(
          [done, ...skippedMessages].join(" — "),
          skippedMessages.length ? "warning" : "success"
        );
        return;
      }
      toast(
        [
          "Intersection : les annotations sélectionnées ne se traversent pas",
          ...skippedMessages,
        ].join(" — "),
        "warning"
      );
    } catch (error) {
      console.error("[commandsToolbar] intersect failed", error);
      toast("Intersection impossible", "error");
    } finally {
      isRunning = false;
    }
  },
};
