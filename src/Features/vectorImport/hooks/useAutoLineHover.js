import { useCallback, useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { getBaseMapReferenceSize } from "Features/baseMaps/js/getBaseMapRenderScale";
import applyJoinAnnotationsService from "Features/annotations/services/applyJoinAnnotationsService";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";

import db from "App/db/db";

import {
  buildAutoLineRecords,
  writeAutoLineRecords,
} from "../services/createAutoLineAnnotationsService";
import {
  pickAutoLineEntry,
  selectAutoLineHoverOffered,
} from "../utils/autoLineHover";
import computeAutoLineJoin from "../utils/computeAutoLineJoin";
import detectAutoLines, { prepareAutoLines } from "../utils/detectAutoLines";
import getAutoLinePolygon from "../utils/getAutoLinePolygon";
import isBaseMapVectorsHidden from "../utils/isBaseMapVectorsHidden";

// Minimal reach of the hover around a wall (cm).
const HOVER_MIN_REACH_CM = 30;

const getPathLength = (points) => {
  let length = 0;
  for (let k = 1; k < points.length; k++)
    length += Math.hypot(
      points[k].x - points[k - 1].x,
      points[k].y - points[k - 1].y
    );
  return length;
};

// Hover « Ligne auto »: while a polyline / band is being drawn on a base map
// carrying vectors and the « Ligne auto » switch of the drawing helper is on
// (mapEditor.autoLineHoverEnabled, S), the wall drawn by the vectors under
// the cursor — the longest straight line lying between two parallel vector
// lines — flashes in green, and Space creates it with the armed template.
//
// - Detection: utils/detectAutoLines with `joinMode: "COLLINEAR"` on the
//   DISPLAYED vectors of the whole base map, the visible annotations being
//   the mask. Computed lazily on the first hover, in two cached stages: the
//   wall pieces of the vectors (per vectors + thickness range) and the masked
//   lines (per annotations + line type) — so creating a line only replays the
//   second one. A mouse move is then a pick among the lines.
// - Preview + Space: the `detectedSimilarStrips` window event, like the
//   AUTO_LINE command (same green layer, same Space path); MainMapEditorV3
//   routes the strips flagged `isAutoLineHover` to `commitHoverAutoLine`.
// - Commit: the rows of the new line are built in memory, the join with the
//   existing annotations (utils/computeAutoLineJoin, option
//   mapEditor.autoLineHoverJoin) is computed in memory, then everything is
//   written by ONE transaction (applyJoinAnnotationsService with
//   `pendingRecords`): one undo step, one refresh of the editor.
//
// `enabled`: only the active 2D editor runs the detection. Returns
// { handleAutoLineHover(localPos), commitHoverAutoLine(strips) }.
export default function useAutoLineHover({
  baseMap,
  annotations,
  vectorPicker,
  enabled = true,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const switchedOn = useSelector(
    (s) => s.mapEditor.autoLineHoverEnabled && selectAutoLineHoverOffered(s)
  );
  const type = useSelector((s) =>
    s.annotations.newAnnotation?.type === "STRIP" ? "STRIP" : "POLYLINE"
  );
  const minCm = useSelector((s) => s.mapEditor.autoLineMinCm);
  const maxCm = useSelector((s) => s.mapEditor.autoLineMaxCm);
  const vectorsHidden = useSelector((s) =>
    isBaseMapVectorsHidden(s, baseMap?.id)
  );
  const meterByPx = baseMap?.getMeterByPx?.() ?? 0;
  const wanted = enabled && switchedOn;
  const active = wanted && Boolean(vectorPicker) && meterByPx > 0;

  // state

  const latestRef = useRef({});
  latestRef.current = {
    baseMap,
    annotations,
    vectorPicker,
    meterByPx,
    type,
    minCm,
    maxCm,
    active,
  };
  // { vectorPicker, meterByPx, minCm, maxCm, prepared }
  const preparedRef = useRef(null);
  // { prepared, annotations, type, entries }
  const linesRef = useRef(null);
  // Line currently flashing.
  const shownLineRef = useRef(null);

  // helpers

  const toast = useCallback(
    (message, isError = false) => dispatch(setToaster({ message, isError })),
    [dispatch]
  );

  const publish = useCallback((entry, type) => {
    shownLineRef.current = entry?.line ?? null;
    const strips = entry
      ? [
          {
            centerline: entry.line.points,
            polygon: entry.polygon,
            ...(entry.line.type === "STRIP" && {
              stripOrientation: entry.line.stripOrientation,
              mainLine: entry.line.points,
            }),
            autoLine: entry.line,
          },
        ]
      : [];
    window.dispatchEvent(
      new CustomEvent("detectedSimilarStrips", {
        detail: {
          strips,
          sourceAnnotation: { isAutoLine: true, isAutoLineHover: true, type },
        },
      })
    );
  }, []);

  // The candidate lines of the base map, for the current vectors, mask and
  // line type (cached).
  const getEntries = () => {
    const current = latestRef.current;
    let stage = preparedRef.current;
    if (
      !stage ||
      stage.vectorPicker !== current.vectorPicker ||
      stage.meterByPx !== current.meterByPx ||
      stage.minCm !== current.minCm ||
      stage.maxCm !== current.maxCm
    ) {
      stage = {
        vectorPicker: current.vectorPicker,
        meterByPx: current.meterByPx,
        minCm: current.minCm,
        maxCm: current.maxCm,
        prepared: prepareAutoLines({
          segments: current.vectorPicker.getSegments(null),
          meterByPx: current.meterByPx,
          minThicknessCm: current.minCm,
          maxThicknessCm: current.maxCm,
        }),
      };
      preparedRef.current = stage;
    }
    let cache = linesRef.current;
    if (
      !cache ||
      cache.prepared !== stage.prepared ||
      cache.annotations !== current.annotations ||
      cache.type !== current.type
    ) {
      const { lines } = detectAutoLines({
        prepared: stage.prepared,
        lineType: current.type,
        joinMode: "COLLINEAR",
        // Section footprints of other base maps are not annotations of this
        // plan.
        maskAnnotations: (current.annotations || []).filter(
          (a) => !a.isOverlayFootprint
        ),
      });
      const entries = [];
      for (const line of lines) {
        const polygon = getAutoLinePolygon(line, current.meterByPx);
        if (!(polygon?.length >= 3)) continue;
        const bbox = {
          minX: Infinity,
          minY: Infinity,
          maxX: -Infinity,
          maxY: -Infinity,
        };
        for (const p of polygon) {
          if (p.x < bbox.minX) bbox.minX = p.x;
          if (p.x > bbox.maxX) bbox.maxX = p.x;
          if (p.y < bbox.minY) bbox.minY = p.y;
          if (p.y > bbox.maxY) bbox.maxY = p.y;
        }
        entries.push({
          line,
          polygon,
          bbox,
          length: getPathLength(line.points),
          // Reach around the footprint of the wall: twice its thickness,
          // 30 cm at least — the cursor does not have to be between the two
          // vector lines (the nearest wall wins).
          tolerance:
            (Math.max(2 * line.strokeWidthCm, HOVER_MIN_REACH_CM) * 0.01) /
            current.meterByPx,
        });
      }
      entries.sort((a, b) => b.length - a.length);
      cache = {
        prepared: stage.prepared,
        annotations: current.annotations,
        type: current.type,
        entries,
      };
      linesRef.current = cache;
    }
    return cache.entries;
  };

  // effects

  // Leaving the mode (switch off, other tool, vectors hidden) drops the
  // flashing line.
  useEffect(() => {
    if (!active) return undefined;
    return () => {
      if (shownLineRef.current) publish(null, null);
    };
  }, [active, publish]);

  // Escape drops every flashing candidate (InteractionLayer): the line under
  // the cursor may flash again on the next move.
  useEffect(() => {
    if (!active) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") shownLineRef.current = null;
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [active]);

  // The switch is on but nothing can be read: say why.
  useEffect(() => {
    if (!wanted || active) return;
    if (!(meterByPx > 0))
      toast("Le plan n'a pas d'échelle : impossible de mesurer les murs", true);
    else if (vectorsHidden)
      toast("Affichez les vecteurs du fond de plan pour les détecter", true);
  }, [wanted, active, meterByPx, vectorsHidden, toast]);

  // handlers

  // Mouse move over the base map, `localPos` in pixels of the 2D editor.
  const handleAutoLineHover = useCallback(
    (localPos) => {
      const current = latestRef.current;
      if (!current.active || !localPos) return;
      let entry = null;
      try {
        entry = pickAutoLineEntry(getEntries(), localPos);
      } catch (err) {
        console.error("[autoLineHover] detection failed", err);
      }
      if ((entry?.line ?? null) === shownLineRef.current) return;
      publish(entry, current.type);
    },
    [publish]
  );

  // Creates the flashing line (Space) and joins it with the existing
  // annotations — one write.
  const commitHoverAutoLine = useCallback(
    async (strips) => {
      const line = strips?.[0]?.autoLine;
      const current = latestRef.current;
      const currentBaseMap = current.baseMap;
      shownLineRef.current = null;
      if (!line || !currentBaseMap?.id || !(current.meterByPx > 0)) return;
      const s = store.getState();
      try {
        const templateId =
          s.annotations.newAnnotation?.annotationTemplateId ?? null;
        const storedTemplate = templateId
          ? await db.annotationTemplates.get(templateId)
          : null;
        const template =
          storedTemplate && !storedTemplate.deletedAt ? storedTemplate : null;

        // Ids known before the write: the join pass names them.
        const draft = {
          ...line,
          id: nanoid(),
          points: line.points.map((point) => ({ ...point, id: nanoid() })),
        };

        // Join pass, in memory.
        let join = null;
        let resolved = null;
        if (s.mapEditor.autoLineHoverJoin) {
          const existing = (current.annotations || []).filter(
            (a) => !a.isOverlayFootprint && !isOpeningAnnotation(a)
          );
          const toResolved = () => ({
            id: draft.id,
            type: draft.type,
            points: draft.points,
            closeLine: false,
            strokeWidth: draft.strokeWidthCm,
            strokeWidthUnit: "CM",
            ...(draft.type === "STRIP" && {
              stripOrientation: draft.stripOrientation,
            }),
            annotationTemplateId: template?.id ?? null,
            baseMapId: currentBaseMap.id,
            projectId: currentBaseMap.projectId,
          });
          join = computeAutoLineJoin({
            line: toResolved(),
            annotations: existing,
            meterByPx: current.meterByPx,
          });
          const ownMoveById = new Map(
            join.ownMoves.map((move) => [move.pointId, move])
          );
          draft.points = draft.points.map((point) => {
            const move = ownMoveById.get(point.id);
            return move ? { ...point, x: move.x, y: move.y } : point;
          });
          resolved = toResolved();
          if (!join.moves.length && !join.merges.length) join = null;
          else join.annotations = [...existing, resolved];
        }

        const records = await buildAutoLineRecords({
          lines: [draft],
          baseMapId: currentBaseMap.id,
          projectId: currentBaseMap.projectId,
          scopeId: s.scopes.selectedScopeId ?? null,
          imageSize: getBaseMapReferenceSize(currentBaseMap),
          template,
          layerId: s.layers?.activeLayerId ?? null,
        });
        if (!records.annotations.length) return;

        // One transaction: the new rows + the joins.
        const joined = join
          ? await applyJoinAnnotationsService({
              moves: join.moves,
              merges: join.merges,
              annotations: join.annotations,
              meterByPx: current.meterByPx,
              pendingRecords: records,
            })
          : null;
        if (!joined?.pendingWritten) await writeAutoLineRecords(records);
        dispatch(triggerAnnotationsUpdate());

        // « Soustraire au contact »: the new annotation is subtracted from
        // what it touches (unless a merge absorbed it).
        const createdIds = records.annotations
          .map((a) => a.id)
          .filter((id) => !joined?.droppedIds?.includes(id));
        if (createdIds.length) requestSubtractOnContactSync(createdIds);

        const joinCount =
          (joined?.movedCount ?? 0) + (joined?.mergedCount ?? 0);
        toast(
          joinCount > 0
            ? `Ligne créée, ${joinCount} ${joinCount > 1 ? "jonctions" : "jonction"}`
            : "Ligne créée"
        );
      } catch (err) {
        console.error("[autoLineHover] commit failed", err);
        toast("La ligne n'a pas pu être créée", true);
      }
    },
    [store, dispatch, toast]
  );

  return { handleAutoLineHover, commitHoverAutoLine };
}
