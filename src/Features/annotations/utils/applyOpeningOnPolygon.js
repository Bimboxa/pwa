import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import resolvePoints from "Features/annotations/utils/resolvePoints";
import resolveCuts from "Features/annotations/utils/resolveCuts";
import projectPointOnSegment from "Features/annotations/utils/projectPointOnSegment";
import { pointInPolygon } from "Features/smartDetect/utils/detectPolygonFromAnnotations";
import cutPolygonPoints from "Features/geometry/utils/cutPolygonPoints";
import reconcileCuts from "Features/geometry/utils/reconcileCuts";
import collapseArcsInPolyline from "Features/geometry/utils/collapseArcsInPolyline";
import {
    expandArcsInPath,
    extractArcCircles,
    arcUnitsToTypedPoints,
} from "Features/geometry/utils/arcSampling";
import {
    SEGMENT_FLAG_FIELDS,
    getRingSegmentFlagPointIds,
    segmentPointIdsToIdx,
    segmentIdxToPointIds,
} from "Features/annotations/utils/segmentFlags";

// Host fields a separated piece does not copy: identity, audit stamps, and
// everything holding point ids of the host (they stay on the main piece).
const PIECE_DROPPED_FIELDS = [
    "id",
    "entityId",
    "createdAt",
    "updatedAt",
    "deletedAt",
    "createdByUserIdMaster",
    "updatedByUserIdMaster",
    "innerPoints",
    "innerLines",
    "innerLineFaces",
    "guideLines",
    "isoHeightLines",
    "profileLines",
    "layoutLines",
    "heightCuts",
    "heightCutFaces",
];

const BOUNDARY_EPSILON = 1.5; // pixels — distance under which a point is "on the boundary"
const ARC_SAMPLES = 12; // chords per arc half when polygonizing before the cut

/**
 * Apply an "opening" polygon on a host polygon annotation:
 *   - When the opening sits strictly inside the host's outer ring, return
 *     { handled: false } so the caller can keep its current behavior (e.g.
 *     append the opening as an inner-ring cut, or leave an existing cut as-is).
 *   - When the opening touches or exits the outer ring, run a boolean
 *     difference (outer + other cuts) - opening and return an updated
 *     annotation with the carved outer contour and the surviving cuts.
 *
 * Used by:
 *   - useHandleCommitDrawing.js (rectangle/click drawing tools for CUT)
 *   - handlePointMoveCommit (vertex drag on a cut)
 *
 * @param {object} args
 * @param {object} args.host                Polygon annotation (raw, with point refs).
 * @param {Array<{x:number,y:number}>} args.openingPointsPx
 *                                          Opening polygon in pixel space (>=3 points).
 * @param {{width:number,height:number}} args.imageSize
 * @param {string} args.baseMapId
 * @param {string} args.projectId
 * @param {string} args.listingId
 * @param {string} [args.excludeCutId]      If provided, this cut is filtered out
 *                                          of the host before computing the
 *                                          difference. Used when reflowing a cut
 *                                          whose vertices were just dragged.
 * @param {boolean} [args.allowSplit]     When the opening separates the host
 *                                          into several pieces: true → the
 *                                          largest piece stays the host and
 *                                          the others come back as
 *                                          `extraAnnotations` (full rows with
 *                                          a new id, for the caller to
 *                                          create); false → nothing is applied.
 *                                          A host of glued openings or of
 *                                          subtractions is never split.
 * @returns {Promise<{handled:boolean, updatedAnnotation?:object, extraAnnotations?:object[]}>}
 */
export default async function applyOpeningOnPolygon({
    host,
    openingPointsPx,
    imageSize,
    baseMapId,
    projectId,
    listingId,
    excludeCutId,
    allowSplit = false,
}) {
    const { width, height } = imageSize ?? {};
    if (!host?.points || host.points.length < 3) return { handled: false };
    if (!openingPointsPx || openingPointsPx.length < 3 || !width || !height) {
        return { handled: false };
    }

    // Load all points referenced by the host annotation (outer ring + cuts).
    const hostPointIds = new Set();
    for (const p of host.points) if (p?.id) hostPointIds.add(p.id);
    for (const c of host.cuts ?? []) {
        for (const p of c.points ?? []) if (p?.id) hostPointIds.add(p.id);
    }
    const pointsArr = await db.points.bulkGet([...hostPointIds]);
    const pointsIndex = {};
    for (const p of pointsArr) if (p) pointsIndex[p.id] = p;

    const outerRingPx = resolvePoints({
        points: host.points,
        pointsIndex,
        imageSize,
    });
    if (!outerRingPx || outerRingPx.length < 3) return { handled: false };

    // If any host point failed to resolve to finite coordinates, its
    // db.points entry is missing (orphaned / soft-deleted / not synced).
    // Proceeding would feed NaN geometry to polygon-clipping and then
    // re-add existing point ids via bulkAdd (Dexie BulkError + crash).
    const unresolvedIds = host.points
        .filter((ref, i) => {
            const p = outerRingPx[i];
            return !Number.isFinite(p?.x) || !Number.isFinite(p?.y);
        })
        .map((ref) => ref?.id);
    if (unresolvedIds.length > 0) {
        console.warn(
            `[CUT] Aborted: host annotation ${host?.id} has unresolved points ` +
                `${JSON.stringify(unresolvedIds)} — opening not applied.`
        );
        return { handled: true };
    }

    const allCutsPx = resolveCuts({
        cuts: host.cuts,
        pointsIndex,
        imageSize,
    }) ?? [];
    const subjectCutsPx = excludeCutId
        ? allCutsPx.filter((c) => c.id !== excludeCutId)
        : allCutsPx;

    // Host geometry may contain S-C-S arcs. polygon-clipping is straight-line
    // only, so expand arcs into chords BEFORE the boolean op — otherwise the cut
    // runs through the chord of each arc's control points (wrong geometry) and
    // loses the curve. Arcs are recovered afterwards by collapseArcsInPolyline.
    const outerRingForCut = expandArcsInPath(outerRingPx, ARC_SAMPLES, true);
    const subjectCutsForCut = subjectCutsPx.map((c) => ({
        ...c,
        points: expandArcsInPath(c.points, ARC_SAMPLES, true),
    }));
    // The opening polygon may itself carry S-C-S arcs (e.g. a CUT_CIRCLE that
    // straddles the host boundary). Expand it to chords for the boolean op and
    // remember its arc circles so the carved edge keeps the rounding instead of
    // collapsing onto the arc control-point chords (which would leave a diamond
    // notch where the circle exits the host).
    const openingForCut = expandArcsInPath(openingPointsPx, ARC_SAMPLES, true);
    const sourceArcCircles = [
        ...extractArcCircles(outerRingPx),
        ...subjectCutsPx.flatMap((c) => extractArcCircles(c.points)),
        ...extractArcCircles(openingPointsPx),
    ];

    // Classify: are all opening corners strictly inside the (polygonized) outer
    // ring (and not within BOUNDARY_EPSILON of any outer segment)?
    const cornersFullyInside = openingForCut.every((pt) => {
        if (!pointInPolygon(pt, outerRingForCut)) return false;
        for (let i = 0; i < outerRingForCut.length; i++) {
            const a = outerRingForCut[i];
            const b = outerRingForCut[(i + 1) % outerRingForCut.length];
            const { distance } = projectPointOnSegment(pt, a, b);
            if (distance < BOUNDARY_EPSILON) return false;
        }
        return true;
    });

    if (cornersFullyInside) {
        return { handled: false };
    }

    const result = cutPolygonPoints(
        { points: outerRingForCut, cuts: subjectCutsForCut },
        openingForCut,
        {
            splitMode:
                allowSplit && !(await isOpeningOrSubtractionHost(host.id))
                    ? "all"
                    : "abort",
        }
    );

    if (result.error) {
        console.warn(
            `[CUT] Aborted: host annotation ${host?.id} has invalid/unresolved ` +
                `geometry — opening not applied.`
        );
        return { handled: true };
    }
    if (result.aborted) {
        console.warn(
            "[CUT] Aborted: opening would split the polygon into multiple pieces."
        );
        return { handled: true };
    }
    if (!result.points || result.points.length < 3) {
        console.warn("[CUT] Aborted: opening leaves an empty polygon.");
        return { handled: true };
    }

    // Normalize each cut's segment flags to effective indices before the
    // reconcile carry (id-keyed field wins — the raw row may already be
    // migrated off the legacy index arrays, see segmentFlags.js).
    const subjectCutsPxNorm = subjectCutsPx.map((c) => {
        const next = { ...c };
        for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
            const ids = getRingSegmentFlagPointIds(c, idxField, idField, c.points, {
                closed: true,
            });
            if (ids != null)
                next[idxField] = segmentPointIdsToIdx(ids, c.points, { closed: true });
            delete next[idField];
        }
        return next;
    });
    // One reconcile over the cuts of every piece: an old cut is matched once.
    const pieces = result.pieces ?? [{ points: result.points, cuts: result.cuts ?? [] }];
    const reconciledAll = reconcileCuts(
        subjectCutsPxNorm,
        pieces.flatMap((piece) => piece.cuts ?? [])
    );
    let cutCursor = 0;
    const reconciledCutsByPiece = pieces.map((piece) => {
        const count = piece.cuts?.length ?? 0;
        const slice = reconciledAll.slice(cutCursor, cutCursor + count);
        cutCursor += count;
        return slice;
    });

    // Recover S-C-S arcs from the dense straight rings the boolean op produced,
    // then build the new db.points entries (normalized). Each ring is a closed
    // loop; collapseArcsInPolyline scans it as a polyline, so an arc straddling
    // the (arbitrary) ring seam stays faceted — acceptable for cut contours.
    const newDbPoints = [];
    // px position of every minted ring point, keyed by its new id — lets the
    // caller re-derive geometry-based anchors (openings) on the carved ring
    // without re-reading db.points.
    const newPointsPxById = {};
    const pushRef = (p) => {
        const id = nanoid();
        newDbPoints.push({
            id,
            x: p.x / width,
            y: p.y / height,
            baseMapId,
            projectId,
            listingId,
        });
        newPointsPxById[id] = { x: p.x, y: p.y };
        return p.type === "circle" ? { id, type: "circle" } : { id };
    };
    const buildRingRefs = (pointsPx) => {
        // Only attempt arc recovery when the host actually had arcs, and require
        // each recovered run to be concentric with a known source arc. Otherwise
        // a straight opening corner (4+ vertices that happen to fit a circle)
        // would be mis-detected as a spurious arc.
        if (sourceArcCircles.length === 0) {
            return pointsPx.map(pushRef);
        }
        const units = collapseArcsInPolyline(pointsPx, {
            sourceArcCircles,
            requireSourceMatch: true,
        });
        return arcUnitsToTypedPoints(units).map(pushRef);
    };
    const buildCutEntries = (reconciledCuts) => reconciledCuts.map((c) => {
        const entry = { id: c.id, points: buildRingRefs(c.points) };
        if (c.label != null) entry.label = c.label;
        if (c.type != null) entry.type = c.type;
        // Positional carry converted to start-point ids on the rebuilt ring
        // (1:1 when no arcs were recovered; best-effort otherwise, as before).
        for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
            if (c[idxField] != null)
                entry[idField] = segmentIdxToPointIds(c[idxField], entry.points, {
                    closed: true,
                });
        }
        return entry;
    });
    const newOuterPointRefs = buildRingRefs(pieces[0].points);
    const newCutEntries = buildCutEntries(reconciledCutsByPiece[0]);

    // The outer ring is fully re-minted (fresh point ids): the host's
    // segment flags cannot follow it — reset both representations.
    const resetSegmentFlags = Object.fromEntries(
        SEGMENT_FLAG_FIELDS.flatMap(({ idxField, idField }) => [
            [idxField, undefined],
            [idField, undefined],
        ])
    );

    // Pieces the opening separated from the host: one annotation each, with
    // the host's fields but its identity and what is tied to its point ids.
    const extraAnnotations = pieces.slice(1).map((piece, i) => {
        const props = { ...host };
        for (const key of PIECE_DROPPED_FIELDS) delete props[key];
        return {
            ...props,
            ...resetSegmentFlags,
            id: nanoid(),
            points: buildRingRefs(piece.points),
            cuts: buildCutEntries(reconciledCutsByPiece[i + 1]),
        };
    });

    if (newDbPoints.length > 0) {
        await db.points.bulkAdd(newDbPoints);
    }

    return {
        handled: true,
        newPointsPxById,
        updatedAnnotation: {
            ...host,
            points: newOuterPointRefs,
            cuts: newCutEntries,
            ...resetSegmentFlags,
        },
        ...(extraAnnotations.length > 0 ? { extraAnnotations } : {}),
    };
}

// A split would leave the openings glued on the host and the subtractions
// it takes part in pointing at one piece only (same rule as « Couper une
// surface »).
async function isOpeningOrSubtractionHost(annotationId) {
    if (!annotationId) return false;
    const [openings, asSource, asTarget] = await Promise.all([
        db.relAnnotationOpenings
            .where("hostAnnotationId")
            .equals(annotationId)
            .toArray(),
        db.relAnnotationSubtractions
            .where("sourceAnnotationId")
            .equals(annotationId)
            .toArray(),
        db.relAnnotationSubtractions
            .where("targetAnnotationId")
            .equals(annotationId)
            .toArray(),
    ]);
    return [...openings, ...asSource, ...asTarget].some((rel) => !rel.deletedAt);
}
