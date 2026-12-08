import { useEffect, useMemo, useRef } from "react";

import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

import { fitLayoutLineToAnnotation } from "Features/annotations/utils/fitLayoutLineToContour";

import syncPluginCalepinageService from "../services/syncPluginCalepinageService";
import { getLocalFrame } from "../utils/annotationLocalFrame";
import computePluginCalepinageLines from "../utils/computePluginCalepinageLines";

const DEBOUNCE_MS = 250;

const round = (v) => Math.round(v * 100) / 100;

// Keeps the layout lines ("Calepinage") of the annotations whose template
// carries a plugin coupling rule (`pluginCalepinage`) in step with what they
// derive from: the values of the plugin's fields, the local frame of the
// host annotation (the annotation itself when it has no host) and the
// contour. Runs whatever is displayed, like the host parts sync — a field
// edited in the properties panel or pushed by the plugin redraws the bars.
export default function usePluginCalepinageSync({ enabled = true } = {}) {
  const dispatch = useDispatch();

  // data

  const annotationTemplates = useAnnotationTemplates();
  const coupledTemplateById = useMemo(
    () =>
      new Map(
        (annotationTemplates ?? [])
          .filter((t) => t.pluginKey && t.pluginCalepinage?.lines?.length)
          .map((t) => [t.id, t])
      ),
    [annotationTemplates]
  );
  const isActive = enabled && coupledTemplateById.size > 0;

  const annotations = useAnnotationsV2({
    caller: "usePluginCalepinageSync",
    filterBySelectedScope: true,
    enabled: isActive,
  });
  const { value: baseMaps } = useBaseMaps({ includeDetails: true }) ?? {};

  // state

  const runningRef = useRef(false);

  // helpers

  const items = useMemo(() => {
    if (!isActive) return [];
    const annotationById = new Map((annotations ?? []).map((a) => [a.id, a]));
    const baseMapById = new Map((baseMaps ?? []).map((b) => [b.id, b]));
    const out = [];
    for (const annotation of annotations ?? []) {
      const template = coupledTemplateById.get(annotation.annotationTemplateId);
      if (!template || annotation.type !== "POLYGON") continue;
      const baseMap = baseMapById.get(annotation.baseMapId);
      const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
      if (!imageSize?.width || !imageSize?.height) continue;

      const host = annotationById.get(annotation.autoCreatedFrom);
      const lines = computePluginCalepinageLines({
        rule: template.pluginCalepinage,
        fields: template.pluginFields,
        props: annotation.pluginProps?.[template.pluginKey],
        angle: getLocalFrame(host ?? annotation).angle,
        points: annotation.points,
      }).map((line) => ({
        ...line,
        // both ends connected to the outer contour
        points: fitLayoutLineToAnnotation(line.points, annotation),
      }));
      // relative to the image: a rescaled base map does not redraw them
      const signature = JSON.stringify(
        lines.map((line) => [
          line.points.map((p) => [
            round((p.x / imageSize.width) * 1e4),
            round((p.y / imageSize.height) * 1e4),
          ]),
          line.spacingCm,
          line.label,
          line.color,
        ])
      );
      if (annotation.pluginCalepinageSignature === signature) continue;
      out.push({ annotationId: annotation.id, signature, imageSize, lines });
    }
    return out;
  }, [isActive, annotations, baseMaps, coupledTemplateById]);

  // effects

  useEffect(() => {
    if (!items.length) return undefined;
    const timer = setTimeout(async () => {
      if (runningRef.current) return;
      runningRef.current = true;
      try {
        const { updated } = await syncPluginCalepinageService({ items });
        if (updated) dispatch(triggerAnnotationsUpdate());
      } catch (e) {
        console.warn("[plugins] calepinage not synced", e);
      } finally {
        runningRef.current = false;
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [items, dispatch]);
}
