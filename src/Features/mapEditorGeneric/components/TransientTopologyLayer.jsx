import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { lighten } from '@mui/material/styles';

import NodePolylineStatic from './NodePolylineStatic';
import NodeStripStatic from './NodeStripStatic';
import NodeCoteStatic from './NodeCoteStatic';
import NodeRulerStatic from './NodeRulerStatic';
import NodeOpeningStatic from './NodeOpeningStatic';
import NodeLinearLayoutStatic from './NodeLinearLayoutStatic';
import NodeBaseMapLinkStatic from './NodeBaseMapLinkStatic';
import NodeDiscStatic from './NodeDiscStatic';

import computeOpeningEndpointsFromHost, { buildHostCurve } from 'Features/mapEditor/utils/computeOpeningEndpointsFromHost';
import computeOpeningSegmentPlacement from 'Features/mapEditor/utils/computeOpeningSegmentPlacement';
import getOpeningHostOffsetPx from 'Features/mapEditor/utils/getOpeningHostOffsetPx';
import getSegmentLengthItems from 'Features/annotations/utils/getSegmentLengthItems';
import isOpeningAnnotation from 'Features/annotations/utils/isOpeningAnnotation';

export default function TransientTopologyLayer({
    annotations,
    movingPointId,
    originalPointIdForDuplication, // Présent si mode "Duplication"
    selectedAnnotationId,          // Présent si mode "Duplication" (ID de l'élue)
    currentPos,
    movedPointsById,               // { [pointId]: {x, y} } — multi-point drags
                                   // (angle lock, segment drag); supersedes
                                   // movingPointId/currentPos in CASE 3
    restrictToAnnotationIds,       // CASE 3 only: limit the preview to these
                                   // annotations (multi-selection shared-vertex
                                   // drag — non-restricted sharers keep their
                                   // static render at the original position)
    virtualInsertion,
    viewportScale,
    containerK,
    baseMapMeterByPx,
    openingRels, // relAnnotationOpenings rows — live reflow of glued openings
}) {

    // In "no mode" (interactionMode null) the live drag cotes follow the
    // overlay's cote toggle: hidden while it is off, exactly like the static
    // per-segment cotes. EDIT keeps its always-on behavior.
    const interactionMode = useSelector(
        (s) => s.popperMapListings?.interactionMode
    );
    const showSegmentCotes = useSelector((s) => s.mapEditor.showSegmentCotes);
    const hideTransientCotes = interactionMode == null && !showSegmentCotes;

    // CASE 3 works on a pointId → pos map: multi-point drags pass it directly,
    // the single-point drag is a one-entry map.
    const movedMap = useMemo(() => {
        if (movedPointsById && Object.keys(movedPointsById).length)
            return movedPointsById;
        if (movingPointId && currentPos)
            return { [movingPointId]: currentPos };
        return null;
    }, [movedPointsById, movingPointId, currentPos]);

    const moved = (id) => (movedMap && id != null ? movedMap[id] : undefined);
    const movedRef = (g) => moved(g.pointId) ?? moved(g.id);

    const modifiedAnnotations = useMemo(() => {
        if (!currentPos && !movedMap) return [];

        // =========================================================
        // CAS 1 : INSERTION VIRTUELLE (Split Segment)
        // =========================================================
        if (virtualInsertion) {
            const targetAnn = annotations.find(a => a.id === virtualInsertion.annotationId);
            if (!targetAnn) return [];

            // Detect whether the insertion targets the guideLine (vs the main
            // contour / a cut). The snap's segment endpoint ids unambiguously
            // identify which ring this segment belongs to.
            const sId = virtualInsertion.segmentStartId;
            const eId = virtualInsertion.segmentEndId;
            const guideLines = Array.isArray(targetAnn.guideLines) ? targetAnn.guideLines : [];
            const guideIndex = guideLines.findIndex(
                (gl) =>
                    (gl?.points?.length ?? 0) >= 2 &&
                    gl.points.some((g) => (g.pointId || g.id) === sId) &&
                    gl.points.some((g) => (g.pointId || g.id) === eId)
            );

            if (guideIndex >= 0) {
                // Insert into that guideLine. Refs use `pointId` as the id
                // field; mirror `id` so the renderer (which reads `id`) finds
                // the virtual point's x/y unchanged.
                const guide = guideLines[guideIndex].points;
                let insertAt = -1;
                for (let i = 0; i < guide.length - 1; i++) {
                    const aId = guide[i].pointId || guide[i].id;
                    const bId = guide[i + 1].pointId || guide[i + 1].id;
                    if (
                        (aId === sId && bId === eId) ||
                        (aId === eId && bId === sId)
                    ) {
                        insertAt = i + 1;
                        break;
                    }
                }
                if (insertAt < 0) return [];
                const nextG = guide[insertAt] || guide[insertAt - 1];
                const virtualGuidePoint = {
                    pointId: movingPointId,
                    id: movingPointId,
                    x: currentPos.x,
                    y: currentPos.y,
                    type: nextG?.type === 'circle' ? 'circle' : 'square',
                };
                const newGuide = [...guide];
                newGuide.splice(insertAt, 0, virtualGuidePoint);
                const newGuideLines = guideLines.map((gl, i) =>
                    i === guideIndex ? { ...gl, points: newGuide } : gl
                );
                return [{ ...targetAnn, guideLines: newGuideLines }];
            }

            // 1. Récupérer les points du contour concerné (Main ou Cut)
            const pointsRef = (typeof virtualInsertion.cutIndex === 'number')
                ? targetAnn.cuts[virtualInsertion.cutIndex].points
                : targetAnn.points;

            // 2. Déterminer le type du point à insérer
            // On regarde le point qui termine le segment cliqué
            const nextPoint = pointsRef[(virtualInsertion.segmentIndex + 1) % pointsRef.length];

            const virtualPoint = {
                id: movingPointId,
                x: currentPos.x,
                y: currentPos.y,
                // Si le point suivant est un cercle, on insère un cercle pour préserver la courbure
                type: nextPoint?.type === 'circle' ? 'circle' : 'square'
            };

            if (typeof virtualInsertion.cutIndex === 'number' && targetAnn.cuts) {
                const newCuts = targetAnn.cuts.map((cut, index) => {
                    if (index === virtualInsertion.cutIndex) {
                        const newPoints = [...cut.points];
                        newPoints.splice(virtualInsertion.segmentIndex + 1, 0, virtualPoint);
                        return { ...cut, points: newPoints };
                    }
                    return cut;
                });
                return [{ ...targetAnn, cuts: newCuts }];
            } else {
                const newPoints = [...targetAnn.points];
                newPoints.splice(virtualInsertion.segmentIndex + 1, 0, virtualPoint);
                return [{ ...targetAnn, points: newPoints }];
            }
        }

        // =========================================================
        // CAS 2 : DUPLICATION (Mode Annotation Sélectionnée)
        // =========================================================
        if (originalPointIdForDuplication && selectedAnnotationId) {

            // 1. On ne cherche QUE l'annotation sélectionnée
            // Les autres annotations connectées ne sont pas touchées (elles restent dans StaticMapContent)
            const targetAnn = annotations.find(a => a.id === selectedAnnotationId);

            if (!targetAnn) return [];

            // On clone l'objet pour modifier ses points sans muter
            const _ann = { ...targetAnn };

            // A. Mise à jour du contour principal
            if (_ann.points) {
                _ann.points = _ann.points.map(pt =>
                    pt.id === originalPointIdForDuplication
                        ? { ...pt, x: currentPos.x, y: currentPos.y, id: movingPointId } // Nouvel ID temporaire + Nouvelle Pos
                        : pt
                );
            }

            // B. Mise à jour des trous (Cuts)
            if (_ann.cuts) {
                _ann.cuts = _ann.cuts.map(cut => {
                    // Si le cut contient le point original, on le remplace par le clone déplacé
                    if (cut.points?.some(p => p.id === originalPointIdForDuplication)) {
                        const newCutPoints = cut.points.map(pt =>
                            pt.id === originalPointIdForDuplication
                                ? { ...pt, x: currentPos.x, y: currentPos.y, id: movingPointId }
                                : pt
                        );
                        return { ...cut, points: newCutPoints };
                    }
                    return cut;
                });
            }

            return [_ann];
        }

        // =========================================================
        // CAS 3 : DÉPLACEMENT STANDARD (Mode Topologique / Point Partagé)
        // =========================================================
        if (!movedMap) return [];

        // On cherche TOUTES les annotations qui contiennent un point déplacé
        // (contour, trous, ou points intérieurs Steiner)
        const restrictSet = restrictToAnnotationIds
            ? new Set(restrictToAnnotationIds)
            : null;
        const affected = annotations.filter(ann => {
            if (restrictSet && !restrictSet.has(ann.id)) return false;
            const inMain = ann.points?.some(pt => moved(pt.id));
            if (inMain) return true;
            if (ann.cuts?.some(cut => cut.points?.some(pt => moved(pt.id)))) return true;
            if (ann.innerPoints?.some(pt => moved(pt.id))) return true;
            if (ann.guideLines?.some(gl => gl?.points?.some(g => movedRef(g)))) return true;
            if (ann.isoHeightLines?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            if (ann.profileLines?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            if (ann.layoutLines?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            if (ann.heightCuts?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            if (ann.heightCutFaces?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            if (ann.innerLineFaces?.some(l => l?.points?.some(g => movedRef(g)))) return true;
            return false;
        });

        // Openings glued on a host segment whose endpoint is being dragged:
        // recompute their 2 endpoints per frame from the moved host geometry
        // (fixed distance from the reference vertex, fixed length). Openings
        // own their point rows, so they are NOT in `affected` — the anchor
        // link comes from the relAnnotationOpenings rows.
        const openingReflows = [];
        if (Array.isArray(openingRels) && baseMapMeterByPx > 0) {
            for (const rel of openingRels) {
                // Restricted preview (multi-selection shared-vertex drag): a
                // non-restricted host sharing a moved pointId does NOT move
                // (its point is forked at commit) — its opening stays static.
                if (restrictSet && !restrictSet.has(rel.hostAnnotationId)) continue;
                const anchoredOnMovingPoint =
                    Boolean(moved(rel.hostSegmentStartPointId)) ||
                    Boolean(moved(rel.hostSegmentEndPointId)) ||
                    Boolean(moved(rel.hostArcControlPointId));

                const hostAnn = annotations.find(
                    (a) => a.id === rel.hostAnnotationId
                );
                const hostContainsMovingPoint = hostAnn?.points?.some(
                    (p) => moved(p.id)
                );
                // Reflow when the dragged vertex belongs to the host wall:
                // via the stored anchor when the anchor itself moves, else via
                // projection (stale anchor — a carve re-minted the ring ids).
                if (!anchoredOnMovingPoint && !hostContainsMovingPoint) continue;

                const openingAnn = annotations.find(
                    (a) => a.id === rel.openingAnnotationId
                );
                if (!openingAnn || openingAnn.points?.length !== 2) continue;

                const widthM = Number(openingAnn.width);
                if (!(widthM > 0)) continue;
                const openingLengthPx = widthM / baseMapMeterByPx;
                // STRIP host: glue curve = band median (stored edge + width/2).
                const hostOffsetPx = getOpeningHostOffsetPx(hostAnn, baseMapMeterByPx);

                let endpoints = null;

                if (anchoredOnMovingPoint) {
                    const findPt = (id) => {
                        if (!id) return null;
                        const movedPos = moved(id);
                        if (movedPos) return movedPos;
                        const inMain = hostAnn?.points?.find((p) => p.id === id);
                        return inMain ?? null;
                    };
                    const segStartPx = findPt(rel.hostSegmentStartPointId);
                    const segEndPx = findPt(rel.hostSegmentEndPointId);
                    const arcControlPx = rel.hostArcControlPointId
                        ? findPt(rel.hostArcControlPointId)
                        : null;
                    if (segStartPx && segEndPx) {
                        endpoints = computeOpeningEndpointsFromHost({
                            segStartPx,
                            segEndPx,
                            hostDistancePx:
                                (Number(rel.hostDistanceM) || 0) / baseMapMeterByPx,
                            openingLengthPx,
                            arcControlPx,
                            hostOffsetPx,
                        });
                    }
                }

                if (!endpoints) {
                    // Stale anchor (e.g. ids re-minted by a contour carve):
                    // mirror the commit reflow — project the opening center
                    // onto the moved host contour stripped of this rel's
                    // notch points, so the ghost tracks the real wall segment.
                    const notchSet = new Set(
                        rel.carve?.mode === "CONTOUR"
                            ? rel.carve.notchPointIds ?? []
                            : []
                    );
                    const movedHostPoints = (hostAnn?.points ?? [])
                        .filter((p) => !notchSet.has(p.id))
                        .map((p) => {
                            const movedPos = moved(p.id);
                            return movedPos ? { ...p, ...movedPos } : p;
                        });
                    if (movedHostPoints.length < 2) continue;
                    const center = {
                        x: (openingAnn.points[0].x + openingAnn.points[1].x) / 2,
                        y: (openingAnn.points[0].y + openingAnn.points[1].y) / 2,
                    };
                    const placement = computeOpeningSegmentPlacement({
                        cursorPx: center,
                        annotations: [
                            { ...hostAnn, points: movedHostPoints, isOpening: false },
                        ],
                        openingLengthPx,
                        hoverThresholdPx: Infinity,
                        vertexSnapPx: 0,
                        anchorEnd: "start",
                        meterByPx: baseMapMeterByPx,
                    });
                    if (!placement) continue;
                    // Keep the opening CENTER at its projection on the found
                    // segment (placement.hostDistancePx anchors the p1
                    // endpoint at the cursor — drawing-preview semantics).
                    const segCurve = buildHostCurve(
                        placement.segStart,
                        placement.segEnd,
                        placement.arcControl,
                        placement.hostOffsetPx
                    );
                    endpoints = computeOpeningEndpointsFromHost({
                        segStartPx: placement.segStart,
                        segEndPx: placement.segEnd,
                        hostDistancePx: segCurve.project(center).s,
                        openingLengthPx,
                        arcControlPx: placement.arcControl,
                        hostOffsetPx: placement.hostOffsetPx,
                    });
                }

                if (!endpoints) continue;

                openingReflows.push({
                    ...openingAnn,
                    points: openingAnn.points.map((pt, i) => ({
                        ...pt,
                        x: i === 0 ? endpoints.p1.x : endpoints.p2.x,
                        y: i === 0 ? endpoints.p1.y : endpoints.p2.y,
                    })),
                });
            }
        }
        const mapped = affected.map(ann => {
            const _ann = { ...ann };

            const movePt = (pt) => {
                const movedPos = moved(pt.id);
                return movedPos ? { ...pt, x: movedPos.x, y: movedPos.y } : pt;
            };
            const moveRef = (g) => {
                const movedPos = movedRef(g);
                return movedPos ? { ...g, x: movedPos.x, y: movedPos.y } : g;
            };

            // A. Main Points
            if (_ann.points?.some(pt => moved(pt.id))) {
                _ann.points = _ann.points.map(movePt);
            }

            // B. Cuts
            if (_ann.cuts) {
                _ann.cuts = _ann.cuts.map(cut => {
                    if (cut.points?.some(pt => moved(pt.id))) {
                        return { ...cut, points: cut.points.map(movePt) };
                    }
                    return cut;
                });
            }

            // C. Inner Steiner Points
            if (_ann.innerPoints?.some(pt => moved(pt.id))) {
                _ann.innerPoints = _ann.innerPoints.map(movePt);
            }

            // D. guideLines (resolved refs key on `pointId` AND mirror `id`)
            if (_ann.guideLines?.some(gl => gl?.points?.some(g => movedRef(g)))) {
                _ann.guideLines = _ann.guideLines.map(gl => ({
                    ...gl,
                    points: (gl?.points || []).map(moveRef),
                }));
            }

            // E. isoHeightLines (same resolved ref shape as guideLines)
            if (_ann.isoHeightLines?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.isoHeightLines = _ann.isoHeightLines.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            // F. profileLines (same resolved ref shape as guideLines)
            if (_ann.profileLines?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.profileLines = _ann.profileLines.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            // G. layoutLines (same resolved ref shape as guideLines)
            if (_ann.layoutLines?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.layoutLines = _ann.layoutLines.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            if (_ann.heightCuts?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.heightCuts = _ann.heightCuts.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            if (_ann.heightCutFaces?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.heightCutFaces = _ann.heightCutFaces.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            if (_ann.innerLineFaces?.some(l => l?.points?.some(g => movedRef(g)))) {
                _ann.innerLineFaces = _ann.innerLineFaces.map(l => ({
                    ...l,
                    points: (l?.points || []).map(moveRef),
                }));
            }

            return _ann;
        });

        return [...mapped, ...openingReflows];

    }, [annotations, movingPointId, currentPos, movedMap, virtualInsertion, originalPointIdForDuplication, selectedAnnotationId, restrictToAnnotationIds, openingRels, baseMapMeterByPx]);

    // Transient cotes: length labels on the segments that are moving, so the
    // user reads the dimensions live during a vertex / segment drag. Main
    // contour only, straight segments only (arc halves have no meaningful
    // straight-line length).
    const transientCotes = useMemo(() => {
        if (hideTransientCotes) return [];
        if (!movedMap || !(baseMapMeterByPx > 0)) return [];
        const labels = [];
        for (const ann of modifiedAnnotations) {
            if (!["POLYGON", "POLYLINE", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK"].includes(ann.type)) continue;
            if (!ann.points?.length) continue;
            const closed = ann.closeLine || ann.type === "POLYGON";
            const items = getSegmentLengthItems({
                points: ann.points,
                closed,
                meterByPx: baseMapMeterByPx,
                unit: ann.unit ?? "M",
                decimals: ann.decimals ?? 2,
            });
            for (const it of items) {
                if (!it.isStraight) continue;
                if (!moved(it.startPointId) && !moved(it.endPointId)) continue;
                labels.push({ key: `${ann.id}-${it.index}`, ...it });
            }
        }
        return labels;
    }, [modifiedAnnotations, movedMap, baseMapMeterByPx, hideTransientCotes]);

    if (modifiedAnnotations.length === 0) return null;

    return (
        <g className="transient-layer">
            {modifiedAnnotations.map(ann => {
                const isOpeningNode = isOpeningAnnotation(ann);
                return <React.Fragment key={ann.id}>
                    {isOpeningNode && <NodeOpeningStatic
                        annotation={ann}
                        // Lighter tone than the host stroke so the moving
                        // ghost stays readable over the dragged wall preview
                        // (the static opening is hidden during the drag).
                        annotationOverride={{
                            strokeColor: (() => {
                                try {
                                    return lighten(ann.strokeColor || "#ff0000", 0.45);
                                } catch {
                                    return "#64b5f6";
                                }
                            })(),
                            strokeOpacity: 0.7,
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        isTransient={true}
                    />}

                    {!isOpeningNode && ["POLYGON", "POLYLINE"].includes(ann.type) && <NodePolylineStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            //strokeWidth: ann.strokeWidth,
                            strokeOpacity: 0.5,
                            selected: true
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        selected={true}
                        isTransient={true}
                    />}

                    {ann.type === "STRIP" && <NodeStripStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            //strokeWidth: ann.strokeWidth,
                            strokeOpacity: 0.5,
                            selected: true
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        selected={true}
                        isTransient={true}
                    />}

                    {/* DISC: one of its opening vertices is being dragged */}
                    {ann.type === "DISC" && <NodeDiscStatic
                        annotation={ann}
                        baseMapMeterByPx={baseMapMeterByPx}
                        containerK={containerK}
                        selected={true}
                    />}

                    {ann.type === "LINEAR_LAYOUT" && <NodeLinearLayoutStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            strokeOpacity: 0.5,
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        containerK={containerK}
                        selected={true}
                        isTransient={true}
                    />}

                    {ann.type === "BASE_MAP_LINK" && <NodeBaseMapLinkStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            strokeOpacity: 0.5,
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        containerK={containerK}
                        selected={true}
                        isTransient={true}
                    />}

                    {ann.type === "RULER" && <NodeRulerStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            strokeOpacity: 0.5,
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        containerK={containerK}
                        selected={true}
                        isTransient={true}
                    />}

                    {ann.type === "COTE" && <NodeCoteStatic
                        annotation={ann}
                        annotationOverride={{
                            strokeColor: "#2196f3",
                            strokeOpacity: 0.5,
                        }}
                        baseMapMeterByPx={baseMapMeterByPx}
                        containerK={containerK}
                        selected={true}
                        isTransient={true}
                    />}
                </React.Fragment>
            })}

            {/* Cotes transientes: longueurs des segments en mouvement */}
            {transientCotes.map((it) => {
                const textW = it.text.length * 7.2;
                return (
                    <g
                        key={`transient-cote-${it.key}`}
                        transform={`translate(${it.mid.x}, ${it.mid.y})`}
                        pointerEvents="none"
                    >
                        <g
                            style={{
                                transform: `scale(calc(1 / (var(--map-zoom, 1) * ${containerK || 1})))`,
                            }}
                        >
                            <rect
                                x={-textW / 2 - 4}
                                y={-10}
                                width={textW + 8}
                                height={20}
                                rx={4}
                                fill="white"
                                fillOpacity={0.8}
                            />
                            <text
                                x={0}
                                y={0}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={13}
                                fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                                fill="#2196f3"
                            >
                                {it.text}
                            </text>
                        </g>
                    </g>
                );
            })}

            {/* Le Point sous la souris (Feedback visuel) */}
            {currentPos && (
                <circle
                    cx={currentPos.x}
                    cy={currentPos.y}
                    r={6 / viewportScale}
                    fill="transparent"
                    stroke="#2196f3"
                    strokeWidth={2 / viewportScale}
                    strokeOpacity={0.5}
                    style={{ cursor: 'crosshair', pointerEvents: 'none' }}
                />
            )}
        </g>
    );
}