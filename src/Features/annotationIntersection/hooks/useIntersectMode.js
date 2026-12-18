import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";
import {
  setIntersectModeActive,
  setIntersectSummary,
} from "Features/threedEditor/threedEditorSlice";

import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import createIntersectionPreview from "../js/createIntersectionPreview";
import {
  commitAnnotationIntersections,
  planAnnotationIntersections,
} from "../services/intersectAnnotationsService";
import { setIntersectCommit } from "../services/intersectSessionStore";

const plural = (count, one, many) => (count > 1 ? many : one);

// « Intersection » armed in the 3D editor (commandsToolbar INTERSECT →
// threedEditor.intersectMode): the annotations of the mode turn see-through
// and the curve along which they go through each other blinks in fluo green
// (createIntersectionPreview). Nothing is written until Espace (or the
// « Tracer » button of the helper), which draws the curve on every mesh in
// one go and leaves the tool; Escape leaves without writing. The preview is
// worked out again when « Transformer en mesh… » is toggled.
// `annotations`: the resolved list loaded in the 3D editor.
export default function useIntersectMode({ annotations }) {
  const dispatch = useDispatch();

  // data

  const active = useSelector((s) => s.threedEditor.intersectMode.active);
  const annotationIds = useSelector(
    (s) => s.threedEditor.intersectMode.annotationIds
  );
  const convertParametric = useSelector(
    (s) => s.threedEditor.intersectMode.convertParametric
  );
  const moduleKey = useSelector((s) => s.viewers.selectedViewerKey);

  // state — the list is read when the preview is worked out, it must not
  // restart it.

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  // MAP-module-only mode: force-deactivate on module switch.
  useEffect(() => {
    if (active && moduleKey !== "MAP") dispatch(setIntersectModeActive(false));
  }, [active, moduleKey, dispatch]);

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    if (!sceneManager?.scene) {
      dispatch(setIntersectModeActive(false));
      return undefined;
    }

    const toast = (message, severity) =>
      dispatch(
        setToaster({ message, severity, isError: severity === "error" })
      );
    const preview = createIntersectionPreview({ sceneManager, annotationIds });
    let disposed = false;
    let plans = null;
    let busy = false;

    dispatch(setIntersectSummary({ status: "computing" }));
    (async () => {
      try {
        const ids = new Set(annotationIds);
        const result = await planAnnotationIntersections({
          annotations: (annotationsRef.current ?? []).filter((a) =>
            ids.has(a.id)
          ),
          editor,
          convertParametric,
        });
        if (disposed) return;
        if (result.status !== "done") {
          toast("Intersection impossible", "warning");
          dispatch(setIntersectModeActive(false));
          return;
        }
        plans = result.plans;
        preview.setCurves(result.curves);
        dispatch(
          setIntersectSummary({
            status: "ready",
            hostCount: result.plans.length,
            curveCount: result.curves.length,
            danglingCount: result.danglingCount,
            parametricCount: result.parametricCount,
            skipped: result.skipped,
          })
        );
      } catch (error) {
        console.error("[useIntersectMode] preview failed", error);
        if (disposed) return;
        toast("Intersection impossible", "error");
        dispatch(setIntersectModeActive(false));
      }
    })();

    async function commit() {
      if (busy || disposed || !plans) return;
      if (!plans.length) {
        toast("Intersection : aucune courbe à tracer", "warning");
        return;
      }
      busy = true;
      try {
        const count = await commitAnnotationIntersections({ plans, dispatch });
        if (count) {
          toast(
            `Intersection tracée sur ${count} ${plural(count, "annotation", "annotations")} (Ctrl+Z pour annuler)`,
            "success"
          );
        } else toast("Intersection impossible", "warning");
      } catch (error) {
        console.error("[useIntersectMode] write failed", error);
        toast("Intersection impossible", "error");
      } finally {
        busy = false;
        dispatch(setIntersectModeActive(false));
      }
    }
    setIntersectCommit(commit);

    const handleKeyDown = (e) => {
      const isSpace = e.code === "Space" || e.key === " ";
      if (!isSpace && e.key !== "Escape") return;
      if (isEditableTarget(e.target)) return;
      if (isEditableTarget(document.activeElement)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (isSpace) commit();
      else dispatch(setIntersectModeActive(false));
    };
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      disposed = true;
      window.removeEventListener("keydown", handleKeyDown, true);
      setIntersectCommit(null);
      preview.dispose();
    };
  }, [active, annotationIds, convertParametric, dispatch]);
}
