import { setToaster } from "Features/layout/layoutSlice";

import IconCutByAnnotation from "Features/icons/IconCutByAnnotation";

import cutAnnotationsByAnnotationService, {
  CUT_REFUSED_REASONS,
} from "Features/annotationCut/services/cutAnnotationsByAnnotationService";

import { EDITOR_3D } from "../../constants/commandEditors";
import { getSingleAnnotationState } from "../../utils/selectionCommandState";

const CUTTER_TYPES = ["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"];
const CUTTER_TYPES_REASON =
  "Sélectionnez le plan, la surface ou le volume qui sert à couper";

const plural = (count, one, many) => (count > 1 ? many : one);

function getRefusedMessage(reason) {
  switch (reason) {
    case CUT_REFUSED_REASONS.CUTTER_OPEN:
      return "Couper : l'annotation sélectionnée n'a ni surface ni volume exploitable";
    case CUT_REFUSED_REASONS.CUTTER_NOT_BUILT:
      return "Couper : l'annotation sélectionnée n'est pas affichée en 3D";
    default:
      return "Découpe impossible";
  }
}

function getSkippedMessages({ NOT_CROSSED, HOST, FAILED }) {
  const messages = [];
  if (NOT_CROSSED) {
    messages.push(
      `${NOT_CROSSED} ${plural(NOT_CROSSED, "annotation non coupée", "annotations non coupées")} : la découpe ne ${plural(NOT_CROSSED, "la", "les")} traverse pas entièrement (elle doit dépasser de chaque côté)`
    );
  }
  if (HOST) {
    messages.push(
      `${HOST} ${plural(HOST, "annotation non coupée", "annotations non coupées")} : ouvertures ou soustractions en cours`
    );
  }
  if (FAILED) {
    messages.push(
      `${FAILED} ${plural(FAILED, "découpe impossible", "découpes impossibles")} (géométrie non exploitable)`
    );
  }
  return messages;
}

// One cut at a time: the booleans are async, a second « C » must not start
// from the rows the first one is about to rewrite.
let isCutting = false;

// « Couper » (C, 3D — Features/annotationCut): the selected annotation cuts
// every annotation displayed in the 3D scene that it intercepts — a plane
// or any open surface going through an annotation leaves two annotations, a
// volume splits what is inside it from what is outside, and leaves its
// imprint (edges, same annotation) on what it only touches. The cut is frozen in the geometry (no
// relation kept); one Ctrl+Z undoes it. « C » is « Copier » of the 3D
// « Déplacer » while that mode is active, and « Ligne de coupe » in the
// Maillage module: the hotkey yields.
export default {
  key: "CUT_BY_ANNOTATION",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Couper",
  Icon: IconCutByAnnotation,
  editors: [EDITOR_3D],
  hotkey: {
    key: "c",
    yieldWhen: (state, ctx) =>
      Boolean(state.threedEditor?.moveAnnotationMode?.active) ||
      ctx?.viewerKey === "MESHES",
  },
  getState: (ctx) =>
    getSingleAnnotationState(ctx, CUTTER_TYPES, CUTTER_TYPES_REASON, {
      allowMesh3d: true,
    }),
  async run(ctx, { dispatch, getThreedEditor }) {
    if (isCutting) return;
    isCutting = true;
    const toast = (message, severity) =>
      dispatch(
        setToaster({ message, severity, isError: severity === "error" })
      );
    try {
      const result = await cutAnnotationsByAnnotationService({
        cutter: ctx.selectedAnnotation,
        editor: getThreedEditor?.(),
        dispatch,
      });
      if (result.status !== "done") {
        toast(getRefusedMessage(result.reason), "warning");
        return;
      }
      const skippedMessages = getSkippedMessages(result.skipped);
      const doneMessages = [];
      if (result.cutCount) {
        doneMessages.push(
          `${result.cutCount} ${plural(result.cutCount, "annotation coupée", "annotations coupées")}`
        );
      }
      if (result.imprintCount) {
        doneMessages.push(
          `${result.imprintCount} ${plural(result.imprintCount, "empreinte tracée", "empreintes tracées")} au contact`
        );
      }
      if (doneMessages.length) {
        const done = `${doneMessages.join(", ")} (Ctrl+Z pour annuler)`;
        toast(
          [done, ...skippedMessages].join(" — "),
          skippedMessages.length ? "warning" : "success"
        );
        return;
      }
      toast(
        skippedMessages.length
          ? skippedMessages.join(" — ")
          : "Couper : aucune annotation visible n'est interceptée",
        "warning"
      );
    } catch (error) {
      console.error("[commandsToolbar] cut by annotation failed", error);
      toast("Découpe impossible", "error");
    } finally {
      isCutting = false;
    }
  },
};
