import { useRef } from "react";

import { nanoid } from "@reduxjs/toolkit";

import { useSelector, useDispatch } from "react-redux";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import { setNewAnnotation, triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";
import { setPendingProcedureLaunch } from "Features/annotationsAuto/annotationsAutoSlice";
import { setToaster } from "Features/layout/layoutSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import getSelectScopeRequiredMessage from "Features/scopes/utils/getSelectScopeRequiredMessage";
import getLinkedListingReadOnlyMessage from "Features/listings/utils/getLinkedListingReadOnlyMessage";
import { selectLinkedListingSourceForSelectedScope } from "Features/listings/selectors/listingsSelectors";

import db from "App/db/db";
import { beginUndoGroup, withUndoGroup } from "App/db/undoManager";
import getAnnotationTemplateFromNewAnnotation from "Features/annotations/utils/getAnnotationTemplateFromNewAnnotation";
import imageUrlToPng from "Features/images/utils/imageUrlToPng";
import useSelectedListing from "Features/listings/hooks/useSelectedListing";
import getImageAnnotationRectanglePointsFromOnePoint from "Features/imageAnnotations/utils/getImageAnnotationRectanglePointsFromOnePoint";

import resolvePoints from "Features/annotations/utils/resolvePoints";
import resolveCuts from "Features/annotations/utils/resolveCuts";
import getAnnotationBBox from "Features/annotations/utils/getAnnotationBbox";
import mergePolygonAnnotationsService from "Features/annotations/services/mergePolygonAnnotationsService";
import avoidVisibleAnnotationsService from "Features/annotations/services/avoidVisibleAnnotationsService";
import applyOpeningOnPolygon from "Features/annotations/utils/applyOpeningOnPolygon";
import getHostCutsWithMergedCut from "Features/annotations/utils/getHostCutsWithMergedCut";
import { copyMeshPaintsForSplit } from "Features/meshPaint/services/copyMeshPaintsService";
import {
    clipInnerLinesAfterCutChangeService,
    snapshotInnerLinesService,
} from "Features/innerLines/services/syncInnerLinesWithCutsService";
import { getNextLayerIndexKey } from "Features/annotations/utils/layerStackOrder";
import {
  SEGMENT_FLAG_FIELDS,
  segmentIdxToPointIds,
} from "Features/annotations/utils/segmentFlags";
import findCutHostAnnotationId from "Features/annotations/utils/findCutHostAnnotationId";
import isRevolutionHelperInScope, {
    getScopeIdByListingId,
} from "Features/annotations/utils/isRevolutionHelperInScope";
import addAnnotationOpening from "Features/annotations/services/addAnnotationOpening";
import getOpeningStrokeFromHost from "Features/mapEditor/utils/getOpeningStrokeFromHost";
import deriveOpeningContourAnchor from "Features/mapEditor/utils/deriveOpeningContourAnchor";
import getAnnotationAsPolygons from "Features/geometry/utils/getAnnotationAsPolygons";
import resolveClosedStripOrientation from "Features/annotations/utils/resolveClosedStripOrientation";
import useDrawingRevolutionAxis from "Features/revolutionAxes/hooks/useDrawingRevolutionAxis";
import { getShape3DKey, TYPES_SUPPORTING_REVOLUTION } from "Features/annotations/constants/shape3DConfig";
import {
    isRevolutionHelperType,
    isStandaloneRevolutionAxisPlacement,
} from "Features/annotations/constants/drawingShapeConfig";
import { isTemplatelessAnnotation } from "Features/annotations/utils/templatelessAnnotations";
import resyncRevolutionAxisPlacementsService from "Features/elevation/services/resyncRevolutionAxisPlacementsService";
import resyncBaseMapLinkPlacementsService from "Features/baseMapLinks/services/resyncBaseMapLinkPlacementsService";
import getBaseMapLinkWorldLengthService from "Features/baseMapLinks/services/getBaseMapLinkWorldLengthService";
import getNextBaseMapLinkLabel from "Features/baseMapLinks/utils/getNextBaseMapLinkLabel";
import {
    isBaseMapLinkInScope,
    isBaseMapLinkSource,
} from "Features/baseMapLinks/utils/baseMapLinkPredicates";
import {
    isBaseMapLinkDraft,
    isBaseMapLinkLocateDraft,
} from "Features/baseMapLinks/utils/startBaseMapLinkTools";
import {
    isOffsetZone,
    isOffsetZoneDraft,
} from "Features/offsetZones/utils/offsetZonePredicates";
import buildOffsetZoneRings from "Features/offsetZones/utils/buildOffsetZoneRings";
import getNextOffsetZoneLabel from "Features/offsetZones/utils/getNextOffsetZoneLabel";
import { isLevelPlane, isLevelPlaneDraft } from "Features/levelPlanes/utils/levelPlanePredicates";
import getNextLevelPlaneLabelService from "Features/levelPlanes/services/getNextLevelPlaneLabelService";
import resolveOffsetZoneId from "Features/offsetZones/utils/resolveOffsetZoneId";
import createDefaultTable, {
    cloneTableWithNewIds,
} from "Features/tableAnnotations/utils/createDefaultTable";
import { computeKeepScaleClonePoints } from "Features/baseMaps/js/computeBaseMapLinkCloneGeometry";
import {
    HEIGHT_CUT_SIDE_BOTTOM,
    HEIGHT_CUT_SIDE_TOP,
} from "Features/heightCuts/constants/heightCutConstants";

// Module-level cache of the per-listing annotationTemplates query (ÉTAPE 2.5
// below): the query ran on EVERY drawing commit (~30ms of IDB on slow
// machines) for a table that rarely changes. Invalidated by the Dexie hooks
// (same pattern and same same-tab-only limitation as _listingsCache in
// useAnnotationsV2).
const _templatesByListingCache = new Map(); // listingId -> Promise<templates[]>
{
    const _clearTemplatesCache = () => _templatesByListingCache.clear();
    db.annotationTemplates.hook("creating", _clearTemplatesCache);
    db.annotationTemplates.hook("updating", _clearTemplatesCache);
    db.annotationTemplates.hook("deleting", _clearTemplatesCache);
}
const getTemplatesForListing = (listingId) => {
    let p = _templatesByListingCache.get(listingId);
    if (!p) {
        p = db.annotationTemplates
            .where("listingId")
            .equals(listingId)
            .toArray()
            .catch((e) => {
                _templatesByListingCache.delete(listingId);
                throw e;
            });
        _templatesByListingCache.set(listingId, p);
    }
    return p;
};

export default function useHandleCommitDrawing({ annotations } = {}) {

    // dispatch

    const dispatch = useDispatch();

    const appConfig = useAppConfig();

    // data

    const baseMapId = useSelector(s => s.mapEditor.selectedBaseMapId);
    const projectId = useSelector(s => s.projects.selectedProjectId);
    const selectedListingId = useSelector(s => s.listings.selectedListingId);
    const selectedScopeId = useSelector(s => s.scopes.selectedScopeId);
    // Listings linked from another scope are read-only here (see
    // assertNotLinkedListingContent in App/db/db.js).
    const linkedListingSourceByListingId = useSelector(selectLinkedListingSourceForSelectedScope);
    const newAnnotationInState = useSelector(s => s.annotations.newAnnotation);
    const openedPanel = useSelector(s => s.listings.openedPanel);
    const viewerKey = useSelector(s => s.viewers.selectedViewerKey);
    const selectedNodeId = useSelector(s => s.selection.selectedItems[0]?.nodeId ?? null);
    const autoMergeOnCommit = useSelector(s => s.mapEditor.autoMergeOnCommit);
    const heightCutOnCommit = useSelector(s => s.mapEditor.heightCutOnCommit);
    const heightCutDelta = useSelector(s => s.mapEditor.heightCutDelta);
    const heightCutSide = useSelector(s => s.mapEditor.heightCutSide);
    const autoOffsetsOnCommit = useSelector(s => s.mapEditor.autoOffsetsOnCommit);
    const avoidVisibleAnnotationsOnCommit = useSelector(s => s.mapEditor.avoidVisibleAnnotationsOnCommit);
    // « Révolution » switch of the drawing helper: the axis placed on the
    // base map, when the switch is on (null otherwise).
    const { axis: drawingRevolutionAxis, enabled: revolutionOnCommit } = useDrawingRevolutionAxis();
    const revolutionOnCommitAxisId = revolutionOnCommit ? (drawingRevolutionAxis?.id ?? null) : null;
    // Section mark located on a vertical base map: « Adapter l'échelle ».
    const baseMapLinkAdaptScale = useSelector(s => s.mapEditor.baseMapLinkAdaptScale);
    const enabledDrawingMode = useSelector(s => s.mapEditor.enabledDrawingMode);

    // Visible annotations come from useAnnotationsV2 in the caller — that's
    // the single source of truth for what "visible" means (soft-delete,
    // layer/template/listing visibility, zone solo, baseMap filter).
    // The avoid-visible-annotations feature only adds an annotationTemplateId
    // filter on top.
    const annotationsRef = useRef(annotations);
    annotationsRef.current = annotations;
    // Vertical offset set from the 3D editor's basemap-position panel and
    // synced across tabs by syncTabsMiddleware. Applied to the new annotation
    // unless the auto-offsets pass already computed a value (which wins so
    // POLYGON_CLICK ramps over existing 3D geometry stay continuous).
    const drawingOffset = useSelector(s => s.threedEditor?.drawingOffset ?? 0);


    const updateAnnotation = useUpdateAnnotation();
    const createAnnotation = useCreateAnnotation();

    const baseMap = useMainBaseMap();
    const activeLayerId = useSelector(s => s.layers?.activeLayerId);
    const { value: selectedListing } = useSelectedListing();

    // helpers

    const isBaseMapDetailPanelOpen = openedPanel === "BASE_MAP_DETAIL";


    // main

    const handleDrawingCommit = async (rawPoints, options) => {

        let _newAnnotation; // created at the end.
        let bboxSiblingRows = []; // batch of bbox annotations (fill zone)
        let _updatedAnnotation;

        // options

        const closeLine = options?.closeLine;
        const cutHostId = options?.cutHostId;
        let drawRectangle = options?.drawRectangle;
        const skipTemplateCreation = options?.skipTemplateCreation;
        const detectedCuts = options?.detectedCuts; // from polygon auto-detection

        // STRIP closed on its first point (closing marker): the draft band was
        // previewed with the OPEN-line side convention, the closed renderer
        // uses another one — the committed orientation is remapped so the
        // band stays on the side it was drawn (resolveClosedStripOrientation).
        // Opt-in: shape commits (rectangle, detection) have no open preview.
        const keepDrawnStripSide = Boolean(options?.keepDrawnStripSide);
        const getCommittedStripOrientation = (draft, points) => {
            const first = points?.[0];
            const last = points?.[points.length - 1];
            const isImplicitlyClosed = !closeLine
                && points?.length >= 4
                && first.x === last.x
                && first.y === last.y;
            if (!(closeLine && keepDrawnStripSide) && !isImplicitlyClosed) {
                return draft?.stripOrientation;
            }
            return resolveClosedStripOrientation(
                isImplicitlyClosed ? points.slice(0, -1) : points,
                draft?.stripOrientation
            );
        };

        // newAnnotation

        const newAnnotation = options?.newAnnotation ?? newAnnotationInState

        // Section marks ("trait de coupe", Fonds de plan module): scope-bound
        // helpers, never "base map annotations" — even though they are drawn
        // with the base map detail panel open.
        const isSectionMarkDraft = isBaseMapLinkDraft(newAnnotation);
        const isSectionMarkLocate = isBaseMapLinkLocateDraft(newAnnotation);
        const isScopeBoundSectionMark = isSectionMarkDraft
            && !newAnnotation?.annotationTemplateId;
        // Offset zone ("zone décalée", Features/offsetZones): a POLYGON mask
        // of the base map image — no template, no listing, no scope. An
        // opening drawn on a zone (cutHostId) is not a zone draft.
        const isZoneDraft = isOffsetZoneDraft(newAnnotation)
            && !newAnnotation?.annotationTemplateId
            && !newAnnotation?.isOpening
            && !cutHostId;
        const isZoneCutHost = Boolean(cutHostId) && isOffsetZone(
            annotationsRef.current?.find((a) => a.id === cutHostId)
        );
        const isBaseMapAnnotation = isBaseMapDetailPanelOpen
            && !isSectionMarkDraft
            && !isZoneDraft;

        // Templateless draw ("Dessin" tool, hotkey D): no annotation template.
        // No listing either — the annotation belongs to the base map + the
        // scope only (its points carry no listingId either) — unless the
        // draft carries one: locate mode of a business-objects module, the
        // annotation is written in the object's listing (startTemplatelessDraw).
        const isTemplateless = isTemplatelessAnnotation(newAnnotation)
            && !newAnnotation?.annotationTemplateId;
        const templatelessListingId = isTemplateless
            ? (newAnnotation?.listingId || null)
            : null;
        // Revolution axes / placements drawn from the "Axe de révolution"
        // tool carry no template: they belong to the base map + the scope
        // too, never to the selected listing.
        const isScopeBoundRevolutionHelper =
            isRevolutionHelperType(newAnnotation?.type)
            && !newAnnotation?.annotationTemplateId;
        const listingId = isTemplateless
            ? (templatelessListingId ?? undefined)
            : isScopeBoundRevolutionHelper || isScopeBoundSectionMark || isZoneDraft
                ? undefined
                // Source of a system instance (armed from a SYSTEM template,
                // Features/systems): stored in the system listing its
                // template belongs to, not in the selected listing.
                : (newAnnotation?.systemTemplateId && newAnnotation?.listingId)
                    || selectedListingId;

        // Section mark: its two points are its own — no vertex shared with
        // (or inserted into) another annotation, so moving the mark can
        // never drag a wall along. Locating one on a vertical base map
        // WITHOUT adapting the scale keeps only the anchor (1st click) and
        // the side (2nd click): the far point is recomputed, horizontal, at
        // the mark's true length at the base map scale.
        let sectionMarkAdaptScale = null;
        if (isSectionMarkDraft && rawPoints?.length === 2) {
            rawPoints = rawPoints.map((p) => ({ x: p.x, y: p.y }));
            if (isSectionMarkLocate) {
                if (baseMap?.orientation !== "VERTICAL") {
                    dispatch(setToaster({ message: "Un trait de coupe se repère sur un fond de plan vertical (coupe / élévation).", isError: true }));
                    return;
                }
                const lengthM = await getBaseMapLinkWorldLengthService(
                    newAnnotation.sourceLinkAnnotationId
                );
                if (!lengthM) {
                    dispatch(setToaster({ message: "Trait de coupe introuvable, ou son plan d'origine n'a pas d'échelle.", isError: true }));
                    return;
                }
                const elevationMeterByPx = baseMap?.getMeterByPx?.();
                // Without a scale there is nothing to keep: adapt it.
                sectionMarkAdaptScale =
                    Boolean(baseMapLinkAdaptScale) || !(elevationMeterByPx > 0);
                if (!sectionMarkAdaptScale) {
                    const kept = computeKeepScaleClonePoints({
                        anchorPx: rawPoints[0],
                        directionPx: rawPoints[1],
                        lengthM,
                        meterByPx: elevationMeterByPx,
                    });
                    if (!kept) return;
                    rawPoints = [kept.anchorPx, kept.farPx];
                }
            }
        }

        // IMAGE one-click placement: the click is the image centre; the two
        // corners feed the bbox commit below. Done here (not in the editor)
        // because the image may only arrive with the resumed deferred commit
        // (IMAGE_PICK dialog). Without a scale on either side the image gets
        // a readable default footprint.
        if (rawPoints?.length === 1 && newAnnotation?.type === "IMAGE") {
            const rectPoints = getImageAnnotationRectanglePointsFromOnePoint({
                annotation: newAnnotation,
                baseMapMeterByPx: baseMap?.getMeterByPx?.(),
                baseMapImageSize: baseMap?.getImageSize?.(),
                point: rawPoints[0],
            });
            if (!rectPoints) {
                dispatch(setToaster({ message: "Aucune image pour cette annotation.", isError: true }));
                return;
            }
            // `imageAnchorAtClick` (photo of the 3D reconstruction player):
            // the click is the ANCHOR of the photo (its numbered badge, i.e.
            // its top-left corner), not its centre.
            if (options?.imageAnchorAtClick) {
                const click = rawPoints[0];
                const dx = click.x - rectPoints[0].x;
                const dy = click.y - rectPoints[0].y;
                rawPoints = rectPoints.map((p) => ({ x: p.x + dx, y: p.y + dy }));
            } else {
                rawPoints = rectPoints;
            }
            drawRectangle = true;
        }

        // No scope selected: nothing to attach the annotation to. Bail out
        // before ANY write (cut host update, entity, template) — the Dexie
        // guard alone would leave orphan rows, and useCreateAnnotation
        // swallows its error. Base map annotations belong to the base map,
        // not to a scope. The tool stays armed (InteractionLayer already
        // cleared its local points): pick a scope and redraw.
        if (!selectedScopeId && !isBaseMapAnnotation && !newAnnotation?.isScaleSegment && !isZoneDraft && !isZoneCutHost) {
            dispatch(setToaster({ message: getSelectScopeRequiredMessage(appConfig), isError: true }));
            return;
        }
        // Linked listing ("Depuis un autre Krto"): read-only in this scope —
        // same early bail-out as above, before any write.
        if (listingId && linkedListingSourceByListingId[listingId] && !isBaseMapAnnotation) {
            dispatch(setToaster({ message: getLinkedListingReadOnlyMessage(appConfig), isError: true }));
            return;
        }

        // Revolution helpers (see REVOLUTION_HELPER_TYPES): single-point
        // annotations with no entity. Template-driven since REVOLUTION_AXIS
        // became a template-drivable shape — drafts armed from a template row
        // carry an annotationTemplateId and land in the listing like any other
        // annotation. Template-less drafts (pre-template model) keep the
        // historical scope binding instead of a listingId.
        const isRevolutionHelper = isRevolutionHelperType(newAnnotation?.type);

        // update rawPoints for rectangle
        if (drawRectangle) {
            const P2 = { x: rawPoints[1].x, y: rawPoints[0].y }
            const P4 = { x: rawPoints[0].x, y: rawPoints[1].y }
            //rawPoints = [...rawPoints, P2, P4];
        }
        // image size

        const { width, height } = baseMap?.getImageSize?.() ?? {}

        // OPENING_SEGMENT (template-driven opening placement): the 2 raw points
        // are the opening segment glued on the host wall. The host carve runs
        // in a dedicated block below, then the commit FALLS THROUGH to the
        // normal creation path so a 2-point POLYLINE opening annotation is
        // persisted and linked to its host via relAnnotationOpenings.
        const isOpeningSegmentCommit =
            enabledDrawingMode === "OPENING_SEGMENT" && rawPoints?.length === 2;

        // cuts

        if ((newAnnotation.type === "CUT" || newAnnotation.isOpening) && !isOpeningSegmentCommit) {
            // Opening-from-centerline tools (CUT_POLYLINE / CUT_STRIP …) draw a
            // POLYLINE / STRIP centerline; polygonize it into the band contour
            // (centered band for POLYLINE, one-sided offset band for STRIP) and
            // use that as the opening polygon so the rest of the CUT pipeline
            // (host detection, applyOpeningOnPolygon, inner-ring fallback) runs
            // unchanged on the band.
            if (newAnnotation.isOpening) {
                const polys = getAnnotationAsPolygons(
                    {
                        type: newAnnotation.type,
                        points: rawPoints,
                        strokeWidth: newAnnotation.strokeWidth,
                        strokeWidthUnit: newAnnotation.strokeWidthUnit,
                        stripOrientation: newAnnotation.type === "STRIP"
                            ? getCommittedStripOrientation(newAnnotation, rawPoints)
                            : newAnnotation.stripOrientation,
                        closeLine,
                    },
                    { meterByPx: baseMap?.getMeterByPx?.() }
                );
                const contour = polys?.[0]?.points;
                if (!contour || contour.length < 3) return;
                rawPoints = contour.map((p) => ({ x: p.x, y: p.y }));
            }

            // The host is normally captured by the first-click DOM hit-test in
            // InteractionLayer (cutHostId). When the user starts the rectangle
            // on the polygon border instead of inside it, that hit-test misses
            // and cutHostId stays null — resolve the host geometrically from
            // the drawn opening so the same downstream pattern still applies.
            let _cutHostId = cutHostId;
            if (!_cutHostId && rawPoints?.length >= 3) {
                _cutHostId = findCutHostAnnotationId({
                    openingPx: rawPoints,
                    annotations: annotationsRef.current,
                    meterByPx: baseMap?.getMeterByPx?.(),
                    // offset zones: the selected one, or any of them in the
                    // Fonds de plan module (nothing else to cut there)
                    allowedOffsetZoneId: selectedNodeId,
                    allowOffsetZones: viewerKey === "BASE_MAPS",
                });
            }
            _updatedAnnotation = _cutHostId
                ? { ...(await db.annotations.get(_cutHostId)) }
                : null;
            // A child of a component (Features/annotationComponents) follows
            // the contours of its source: the opening goes to the SOURCE, the
            // sync then regenerates the children on its holes.
            if (_updatedAnnotation?.componentSourceAnnotationId) {
                const componentSource = await db.annotations.get(
                    _updatedAnnotation.componentSourceAnnotationId
                );
                _updatedAnnotation =
                    componentSource && !componentSource.deletedAt
                        ? { ...componentSource }
                        : null;
            }
            // Openings only apply to POLYGON hosts — and to DISC hosts, whose
            // openings are always appended as holes (a disc has no editable
            // contour to notch).
            if (!["POLYGON", "DISC"].includes(_updatedAnnotation?.type)) return;
            // « Ne pas découper »: the shape is a height cut of a POLYGON (a
            // face with an altitude delta) — never a notch nor a hole.
            if (heightCutOnCommit && _updatedAnnotation?.type !== "POLYGON") return;

            // When the drawn opening touches or exits the host polygon's outer
            // boundary, we modify the outer contour (carving a notch) instead
            // of appending a hole. See [annotations] issue #224.
            if (
                !heightCutOnCommit &&
                _updatedAnnotation?.type === "POLYGON" &&
                _updatedAnnotation?.id &&
                rawPoints?.length >= 3
            ) {
                // The notch re-mints the contour ids: the inner lines are
                // captured first, then clipped / re-attached to the new
                // contour (one undo step with the notch).
                const hostId = _updatedAnnotation.id;
                const innerLinesBefore = await snapshotInnerLinesService(hostId);
                let notched = false;
                await withUndoGroup(async () => {
                    const contourResult = await applyOpeningOnPolygon({
                        host: _updatedAnnotation,
                        // Keep the arc `type` so a circular opening (CUT_CIRCLE) that
                        // exits the host carves a rounded edge instead of a diamond.
                        openingPointsPx: rawPoints.map((p) =>
                            p.type
                                ? { x: p.x, y: p.y, type: p.type }
                                : { x: p.x, y: p.y }
                        ),
                        imageSize: { width, height },
                        baseMapId,
                        projectId,
                        listingId,
                        // an opening running across the host cuts it in
                        // several annotations
                        allowSplit: true,
                    });
                    if (!contourResult?.handled) return;
                    notched = true;
                    if (contourResult.updatedAnnotation) {
                        await updateAnnotation(contourResult.updatedAnnotation);
                        // Pieces separated from the host: one annotation
                        // each, in the undo step of the opening.
                        const pieceIds = [];
                        for (const piece of contourResult.extraAnnotations ?? []) {
                            const created = await createAnnotation(piece);
                            if (created) pieceIds.push(created.id);
                        }
                        // Painted parts (« Pinceau ») follow their piece.
                        if (pieceIds.length > 0) {
                            try {
                                await copyMeshPaintsForSplit({
                                    sourceHostId: hostId,
                                    newHostIds: pieceIds,
                                });
                            } catch (error) {
                                console.warn("[CUT] mesh paints not distributed", error);
                            }
                        }
                        if (innerLinesBefore) {
                            await clipInnerLinesAfterCutChangeService({
                                annotationId: hostId,
                                before: innerLinesBefore,
                            });
                        }
                    }
                });
                if (notched) return;
            }
        }


        // DEFERRED commit writes: every write of this commit (point rows,
        // snap-insertion updates, annotation, mapping rels) lands in ONE
        // Dexie transaction at the final create/update below → a single
        // invalidation + a single liveQuery re-run wave (instead of one per
        // write), and no orphaned point rows when the commit bails out on an
        // early return (carve/merge paths).
        const pendingPointRows = [];
        const pendingAnnotationUpdates = [];

        // OPENING_SEGMENT: carve the host wall with the opening band before the
        // normal creation path persists the 2-point opening annotation.
        // `openingCarve` records how the host was carved so the reflow service
        // can refresh the notch/cut when the host moves; `openingAnchor` holds
        // the (possibly re-derived) host anchor written to relAnnotationOpenings.
        let openingCarve = null;
        let openingAnchor = null;
        // Host POLYGON whose cuts this commit changes: its inner lines are
        // clipped to the new opening once the commit is written.
        let innerLinesClipHostId = null;
        // Thickness inherited from the host wall (POLYLINE / STRIP band width,
        // in CM) so the opening gap covers the wall exactly; null keeps the
        // template value (POLYGON host, free placement).
        let openingStrokeFromHost = null;
        const openingHostId = options?.openingHostId;
        if (isOpeningSegmentCommit && openingHostId && width && height) {
            openingCarve = { mode: "NONE" };
            openingAnchor = {
                hostSegmentStartPointId: options?.openingHostSegmentStartPointId,
                hostSegmentEndPointId: options?.openingHostSegmentEndPointId,
                hostArcControlPointId: options?.openingHostArcControlPointId ?? null,
                hostDistanceM: options?.openingHostDistanceM,
            };

            const host = await db.annotations.get(openingHostId);
            openingStrokeFromHost = getOpeningStrokeFromHost(host, baseMap?.getMeterByPx?.());
            if (host?.type === "POLYGON") {
                // Band polygon across the wall: length = the opening segment,
                // thickness = the template strokeWidth (CM).
                const polys = getAnnotationAsPolygons(
                    {
                        type: "POLYLINE",
                        points: rawPoints,
                        strokeWidth: newAnnotation.strokeWidth,
                        strokeWidthUnit: newAnnotation.strokeWidthUnit,
                    },
                    { meterByPx: baseMap?.getMeterByPx?.() }
                );
                const bandPx = polys?.[0]?.points?.map((p) => ({ x: p.x, y: p.y }));

                if (bandPx?.length >= 3) {
                    const innerLinesBefore = await snapshotInnerLinesService(host.id);
                    const contourResult = await applyOpeningOnPolygon({
                        host,
                        openingPointsPx: bandPx,
                        imageSize: { width, height },
                        baseMapId,
                        projectId,
                        listingId,
                    });
                    if (contourResult?.handled) {
                        if (contourResult.updatedAnnotation) {
                            await updateAnnotation(contourResult.updatedAnnotation);
                            if (innerLinesBefore) {
                                await clipInnerLinesAfterCutChangeService({
                                    annotationId: host.id,
                                    before: innerLinesBefore,
                                });
                            }
                            // The carve re-minted every ring point id — re-derive
                            // the anchor ids + notch ids on the carved ring.
                            const derived = deriveOpeningContourAnchor({
                                ringRefs: contourResult.updatedAnnotation.points,
                                pxById: contourResult.newPointsPxById,
                                segStartPx: options?.openingHostSegStartPx,
                                segEndPx: options?.openingHostSegEndPx,
                                bandPx,
                            });
                            openingCarve = {
                                mode: "CONTOUR",
                                notchPointIds: derived.notchPointIds,
                            };
                            if (derived.startId) {
                                openingAnchor.hostSegmentStartPointId = derived.startId;
                            }
                            if (derived.endId) {
                                openingAnchor.hostSegmentEndPointId = derived.endId;
                            }
                        }
                    } else {
                        // Band strictly inside the host → append an inner-ring cut.
                        const cutId = nanoid();
                        const cutRefs = bandPx.map((p) => {
                            const id = nanoid();
                            pendingPointRows.push({
                                id,
                                x: p.x / width,
                                y: p.y / height,
                                baseMapId,
                                projectId,
                                listingId,
                            });
                            return { id };
                        });
                        pendingAnnotationUpdates.push({
                            id: host.id,
                            changes: {
                                cuts: [...(host.cuts ?? []), { id: cutId, points: cutRefs }],
                            },
                        });
                        openingCarve = { mode: "CUT", cutId };
                        innerLinesClipHostId = host.id;
                    }
                }
            }
        }

        // edge case
        if (
            (newAnnotation.type === "LABEL" ||
                newAnnotation.type === "FREE_TEXT" ||
                newAnnotation.type === "TABLE") &&
            rawPoints.length === 1
        ) {
            const { x: _x, y: _y } = rawPoints[0];
            // FREE_TEXT: the box is centered ON the click (targetPoint stays
            // coincident — it only matters once the connector is enabled).
            // LABEL keeps its historical 50px-left chip offset.
            // TABLE: same storage, the click is the TOP-LEFT corner of the table.
            const isFreeText = newAnnotation.type === "FREE_TEXT";
            const isTable = newAnnotation.type === "TABLE";
            _newAnnotation = {
                ...newAnnotation,
                id: nanoid(),
                targetPoint: { x: _x / width, y: _y / height },
                labelPoint: isFreeText || isTable
                    ? { x: _x / width, y: _y / height }
                    : { x: (_x - 50) / width, y: (_y + 0) / height },
                baseMapId,
                projectId,
                ...(isTemplateless
                    ? { scopeId: selectedScopeId ?? null, listingId: templatelessListingId }
                    : { listingId }),
                ...(activeLayerId && !isBaseMapAnnotation ? { layerId: activeLayerId } : {}),

                // ... props de style
            };
            // FREE_TEXT: the text lives in its own `textContent` prop (NOT in
            // `label`, which stays the annotation/entity label like any other
            // type). Start empty — the node shows the "Texte" placeholder.
            if (isFreeText) _newAnnotation.textContent = "";
            // TABLE: the annotation owns its table — a fresh copy of the
            // template's one (new row / column ids), else the default table.
            if (isTable) {
                _newAnnotation.table = newAnnotation.table
                    ? cloneTableWithNewIds(newAnnotation.table)
                    : createDefaultTable();
            }
        }

        else {
            // rawPoints = [{x,y, existingPointId?}, {x,y}, ...]


            const finalPointIds = [];
            const newPointsToSave = []; // Batch pour Dexie

            // ÉTAPE 1 : Résolution des Points (Geometry)
            for (const pt of rawPoints) {
                if (pt.existingPointId) {
                    // Cas A : On réutilise un point existant (Topologie partagée !)
                    finalPointIds.push(pt.existingPointId);
                } else {
                    // Cas B : C'est un nouveau point
                    const newId = nanoid(); // Générer un ID client-side

                    const newPointEntity = {
                        id: newId,
                        x: pt.x / width,
                        y: pt.y / height,
                        baseMapId,
                        projectId,
                        listingId,
                        forMarker: newAnnotation?.type === "MARKER",
                    };

                    newPointsToSave.push(newPointEntity);
                    finalPointIds.push(newId);
                }
            }

            // ÉTAPE 1bis : Auto-offsets — compute annotation offsetZ/height + per-point
            // offsetBottom/offsetTop so a POLYGON_CLICK drawn over existing 3D
            // annotations stays continuous in 3D (ramp). Per-vertex offsets are
            // stored inline on _newAnnotation.points (per-annotation, not on db.points),
            // matching the resolvePoints contract.
            //
            // Strategy: align orange's bottom/top with the lowest neighbor, then lift
            // higher-neighbor vertices via positive offsetBottom / offsetTop. This keeps
            // orange.height equal to the lowest neighbor's height and produces a ramp
            // toward higher neighbors.
            let _autoOffsets = null;
            const _autoPointOffsets = {}; // rawPointIdx → { offsetBottom?, offsetTop? }
            const shouldApplyAutoOffsets = (
                autoOffsetsOnCommit &&
                enabledDrawingMode === "POLYGON_CLICK" &&
                newAnnotation?.type === "POLYGON"
            );
            if (shouldApplyAutoOffsets) {
                // Build a per-rawPoint link descriptor (parent annotation + optional parent point id).
                const linkByIdx = new Array(rawPoints.length).fill(null);
                const annIds = new Set();
                const parentPointIds = new Set();
                for (let i = 0; i < rawPoints.length; i++) {
                    const pt = rawPoints[i];
                    if (pt.existingPointId) {
                        linkByIdx[i] = { parentPointId: pt.existingPointId, parentAnnotationId: null };
                        parentPointIds.add(pt.existingPointId);
                    } else if (pt.snapSegment?.annotationId) {
                        linkByIdx[i] = {
                            parentAnnotationId: pt.snapSegment.annotationId,
                            parentPointId: null,
                        };
                        annIds.add(pt.snapSegment.annotationId);
                    }
                }

                // Resolve parent annotations for existingPointId snaps by scanning candidate
                // annotations on the same baseMap that reference these point ids. We also
                // capture the inline offsetBottom/offsetTop for each (parentAnnotationId,
                // parentPointId) pair, since offsets are stored inline on annotation.points.
                const inlineOffsetByLinkIdx = {}; // i → { offsetBottom, offsetTop } from parent annotation's inline entry
                const remainingByPointId = {};
                for (let i = 0; i < linkByIdx.length; i++) {
                    const link = linkByIdx[i];
                    if (link?.parentPointId && !link.parentAnnotationId) {
                        if (!remainingByPointId[link.parentPointId]) remainingByPointId[link.parentPointId] = [];
                        remainingByPointId[link.parentPointId].push(i);
                    }
                }
                if (Object.keys(remainingByPointId).length > 0) {
                    const baseMapAnnotations = await db.annotations
                        .where("baseMapId")
                        .equals(baseMapId)
                        .filter((a) => !a.deletedAt)
                        .toArray();
                    for (const a of baseMapAnnotations) {
                        const inlineRefs = [
                            ...(a.points ?? []),
                            ...((a.cuts ?? []).flatMap((c) => c.points ?? [])),
                        ];
                        for (const r of inlineRefs) {
                            const idxs = remainingByPointId[r?.id];
                            if (!idxs) continue;
                            for (const idx of idxs) {
                                if (linkByIdx[idx].parentAnnotationId) continue;
                                linkByIdx[idx].parentAnnotationId = a.id;
                                annIds.add(a.id);
                                inlineOffsetByLinkIdx[idx] = {
                                    offsetBottom: Number(r?.offsetBottom) || 0,
                                    offsetTop: Number(r?.offsetTop) || 0,
                                };
                            }
                        }
                    }
                }

                const annsArr = annIds.size > 0
                    ? await db.annotations.bulkGet([...annIds])
                    : [];
                const annIndex = {};
                for (const a of annsArr) if (a) annIndex[a.id] = a;

                // Compute effective bottom/top Z per linked drawing point.
                const linkedZ = []; // [{ idx, bottomZ, topZ }]
                for (let i = 0; i < linkByIdx.length; i++) {
                    const link = linkByIdx[i];
                    if (!link?.parentAnnotationId) continue;
                    const parentAnn = annIndex[link.parentAnnotationId];
                    if (!parentAnn) continue;
                    const parentOffsetZ = Number(parentAnn.offsetZ) || 0;
                    const parentHeight = Number(parentAnn.height) || 0;
                    const inlineOff = inlineOffsetByLinkIdx[i] ?? { offsetBottom: 0, offsetTop: 0 };
                    linkedZ.push({
                        idx: i,
                        bottomZ: parentOffsetZ + inlineOff.offsetBottom,
                        topZ: parentOffsetZ + parentHeight + inlineOff.offsetTop,
                    });
                }

                if (linkedZ.length > 0) {
                    // The renderer (triangulateAnnotationGeometry.js) computes
                    //   bottom_z = verticalLift + offsetBottom
                    //   top_z    = verticalLift + height + offsetBottom + offsetTop
                    // so a vertex's "thickness" = height + offsetTop (offsetBottom
                    // shifts both faces). To make orange match every neighbor at
                    // both faces, we pick:
                    //   newOffsetZ = min(bottomZ)
                    //   newHeight  = min(thickness)   ← thinnest neighbor sets the base height
                    //   offB_i     = bottomZ_i  − newOffsetZ        (≥ 0)
                    //   offT_i     = thickness_i − newHeight        (≥ 0)
                    let minBottom = Infinity;
                    let minThickness = Infinity;
                    for (const z of linkedZ) {
                        if (z.bottomZ < minBottom) minBottom = z.bottomZ;
                        const t = z.topZ - z.bottomZ;
                        if (t < minThickness) minThickness = t;
                    }
                    const newOffsetZ = minBottom;
                    const newHeight = Math.max(0, minThickness);
                    _autoOffsets = { offsetZ: newOffsetZ, height: newHeight };

                    for (const z of linkedZ) {
                        const offB = z.bottomZ - newOffsetZ;
                        const offT = (z.topZ - z.bottomZ) - newHeight;
                        const entry = {};
                        if (offB !== 0) entry.offsetBottom = offB;
                        if (offT !== 0) entry.offsetTop = offT;
                        if (Object.keys(entry).length > 0) {
                            _autoPointOffsets[z.idx] = entry;
                        }
                    }
                }
            }

            // ÉTAPE 2 : new points — DEFERRED write (see pendingPointRows
            // declaration above).
            // A bbox annotation (RECTANGLE / IMAGE / OBJECT_3D) stores its
            // geometry inline: its 2 raw corners are never referenced, so no
            // db.points row is written for them.
            if (newPointsToSave.length > 0 && !drawRectangle) {
                pendingPointRows.push(...newPointsToSave);
            }

            // ÉTAPE 2.1 : Insert snapped points into target annotations' segments
            // When a drawing point was snapped to a PROJECTION/MIDPOINT on an existing
            // annotation segment, we insert the new shared point into that segment.
            // EXCEPT for layer strips ("Couche"): they are drawn all along the
            // same support lines, so the insertion would pollute the support
            // strip with a colinear vertex at every commit. The snapped
            // POSITION is kept (independent point); VERTEX snaps still share.
            const isLayerStripCommit =
                Boolean(newAnnotation?.isLayer) && newAnnotation?.type === "STRIP";
            const snapInsertions = [];
            for (let idx = 0; !isLayerStripCommit && idx < rawPoints.length; idx++) {
                const pt = rawPoints[idx];
                if (pt.snapSegment && !pt.existingPointId) {
                    snapInsertions.push({
                        pointId: finalPointIds[idx],
                        annotationId: pt.snapSegment.annotationId,
                        segmentStartId: pt.snapSegment.segmentStartId,
                        segmentEndId: pt.snapSegment.segmentEndId,
                        cutIndex: pt.snapSegment.cutIndex,
                    });
                }
            }

            if (snapInsertions.length > 0) {
                const insertPointInPath = (pointsList, segStartId, segEndId, newPointObj) => {
                    if (!pointsList || pointsList.length < 2) return null;
                    for (let i = 0; i < pointsList.length; i++) {
                        const cur = pointsList[i];
                        const next = pointsList[(i + 1) % pointsList.length];
                        if ((cur.id === segStartId && next.id === segEndId) ||
                            (cur.id === segEndId && next.id === segStartId)) {
                            // Skip arc segments: inserting a point would break the arc geometry
                            if (cur.type === 'circle' || next.type === 'circle') return null;
                            const newPoints = [...pointsList];
                            newPoints.splice(i + 1, 0, newPointObj);
                            return newPoints;
                        }
                    }
                    return null;
                };

                // A child of a component (Features/annotationComponents)
                // carries the point refs of its source: the insertion goes to
                // the SOURCE, the sync then realigns every child on it.
                const insertionTargetIdCache = new Map();
                const resolveInsertionTargetId = async (annotationId) => {
                    if (!insertionTargetIdCache.has(annotationId)) {
                        const row = await db.annotations.get(annotationId);
                        insertionTargetIdCache.set(
                            annotationId,
                            row?.componentSourceAnnotationId ?? annotationId
                        );
                    }
                    return insertionTargetIdCache.get(annotationId);
                };

                // Group insertions by annotation to avoid conflicting updates
                const byAnnotation = {};
                for (const ins of snapInsertions) {
                    const targetId = await resolveInsertionTargetId(ins.annotationId);
                    if (!byAnnotation[targetId]) byAnnotation[targetId] = [];
                    // the same snapped point reaches a source once, whatever
                    // the number of its children under the cursor
                    if (byAnnotation[targetId].some((i) => i.pointId === ins.pointId)) continue;
                    byAnnotation[targetId].push(ins);
                }

                for (const [annId, insertions] of Object.entries(byAnnotation)) {
                    const ann = await db.annotations.get(annId);
                    if (!ann) continue;

                    let updatedPoints = ann.points ? [...ann.points] : null;
                    let updatedCuts = ann.cuts ? ann.cuts.map(c => ({ ...c, points: [...c.points] })) : null;

                    for (const ins of insertions) {
                        const newPointObj = { id: ins.pointId, type: 'square' };
                        if (ins.cutIndex != null && updatedCuts?.[ins.cutIndex]) {
                            const result = insertPointInPath(updatedCuts[ins.cutIndex].points, ins.segmentStartId, ins.segmentEndId, newPointObj);
                            if (result) updatedCuts[ins.cutIndex].points = result;
                        } else if (updatedPoints) {
                            const result = insertPointInPath(updatedPoints, ins.segmentStartId, ins.segmentEndId, newPointObj);
                            if (result) updatedPoints = result;
                        }
                    }

                    const changes = {};
                    if (updatedPoints) changes.points = updatedPoints;
                    if (updatedCuts) changes.cuts = updatedCuts;
                    if (Object.keys(changes).length > 0) {
                        // deferred to the final commit transaction (the snapped
                        // point row is deferred too — committing this update
                        // alone would transiently reference a missing point)
                        pendingAnnotationUpdates.push({ id: annId, changes });
                    }
                }
            }

            let annotationTemplateId;
            // ÉTAPE 2.5 : Enregistrement de l'annotation template
            // Revolution helpers only resolve an EXISTING template (the row that
            // armed the tool): a template-less helper draft must not create a
            // garbage template out of its scalar fields.
            if (newAnnotation && !_updatedAnnotation && !isBaseMapAnnotation && !skipTemplateCreation && !isTemplateless && !(isRevolutionHelper && !newAnnotation.annotationTemplateId) && !isScopeBoundSectionMark && !isZoneDraft) {
                const existingAnnotationTemplates = await getTemplatesForListing(listingId);
                // const existingAnnotationTemplate = getAnnotationTemplateFromNewAnnotation({
                //     newAnnotation,
                //     annotationTemplates: existingAnnotationTemplates,
                // });
                const existingAnnotationTemplate = existingAnnotationTemplates.find(t => t.id === newAnnotation.annotationTemplateId);
                if (existingAnnotationTemplate) {
                    annotationTemplateId = existingAnnotationTemplate.id;
                } else if (isRevolutionHelper) {
                    // Template not found in the armed listing: keep the draft's
                    // id rather than snapshotting axis scalars into a new one.
                    annotationTemplateId = newAnnotation.annotationTemplateId;
                } else {
                    annotationTemplateId = nanoid();
                    const _annotationTemplate = {
                        id: annotationTemplateId,
                        projectId,
                        listingId,
                        ...newAnnotation,
                    }
                    await db.annotationTemplates.add(_annotationTemplate);

                }
            }


            // ETAPE 3 : update annotation cuts

            if (_updatedAnnotation) {
                const cut = {
                    points: finalPointIds.map((id, i) => {
                        const entry = { id };
                        if (rawPoints[i]?.type) entry.type = rawPoints[i].type;
                        return entry;
                    }),
                };
                if (newAnnotation.label) cut.label = newAnnotation.label;
                if (heightCutOnCommit) {
                    const delta = Number(heightCutDelta);
                    // Height cuts share the guide-line ref shape ({pointId, type}).
                    const heightCut = {
                        ...cut,
                        points: cut.points.map(({ id, type }) =>
                            type ? { pointId: id, type } : { pointId: id }
                        ),
                        id: nanoid(),
                        delta: Number.isFinite(delta) ? delta : 0,
                        side: heightCutSide === HEIGHT_CUT_SIDE_BOTTOM
                            ? HEIGHT_CUT_SIDE_BOTTOM
                            : HEIGHT_CUT_SIDE_TOP,
                    };
                    _updatedAnnotation = {
                        ..._updatedAnnotation,
                        heightCuts: [...(_updatedAnnotation?.heightCuts ?? []), heightCut],
                    };
                } else {
                    let newCuts = _updatedAnnotation?.cuts ? [..._updatedAnnotation?.cuts, cut] : [cut];
                    // An opening biting into existing ones is merged with
                    // them: one hole, their union, instead of stacked cuts.
                    const mergedCuts = await getHostCutsWithMergedCut({
                        host: _updatedAnnotation,
                        cut,
                        cutPointsPx: rawPoints,
                        imageSize: { width, height },
                    });
                    if (mergedCuts) {
                        newCuts = mergedCuts.cuts;
                        // Drawn vertices swallowed by the union are not
                        // written — unless another annotation got them
                        // through a snap insertion.
                        const keptIds = new Set([
                            ...newCuts.flatMap((c) => (c.points ?? []).map((ref) => ref.id)),
                            ...snapInsertions.map((ins) => ins.pointId),
                        ]);
                        const drawnIds = new Set(finalPointIds);
                        for (let i = pendingPointRows.length - 1; i >= 0; i--) {
                            const rowId = pendingPointRows[i].id;
                            if (drawnIds.has(rowId) && !keptIds.has(rowId)) {
                                pendingPointRows.splice(i, 1);
                            }
                        }
                        pendingPointRows.push(...mergedCuts.newPointRows);
                    }
                    if (_updatedAnnotation?.type === "POLYGON") {
                        innerLinesClipHostId = _updatedAnnotation.id;
                    }
                    _updatedAnnotation = {
                        ..._updatedAnnotation,
                        cuts: newCuts,
                    };
                }
            }

            // ÉTAPE 3 : Création de l'Annotation (Topologie)
            _newAnnotation = {
                ...newAnnotation,
                id: nanoid(),
                // Defensive for revolution helpers: when ÉTAPE 2.5 is skipped
                // (skipTemplateCreation), the block-local variable is undefined
                // and would overwrite the template id carried by the draft.
                annotationTemplateId: annotationTemplateId ??
                    (isRevolutionHelper ? newAnnotation.annotationTemplateId : undefined),
                //points: finalPointIds.map(id => ({ id })), // Référence uniquement les IDs !
                baseMapId,
                projectId,
                // Template-driven revolution helpers are normal listing
                // annotations. Only pre-template drafts (no annotationTemplateId)
                // keep the historical scope binding: without a template they
                // cannot flow through the listing visibility filters, so
                // useAnnotationsV2 keeps them visible through `scopeId`.
                ...(isZoneDraft
                    ? { listingId: null }
                    : isTemplateless
                    ? { scopeId: selectedScopeId ?? null, listingId: templatelessListingId }
                    : (isRevolutionHelper && !newAnnotation.annotationTemplateId) || isScopeBoundSectionMark
                        ? { scopeId: selectedScopeId ?? null, listingId: null }
                        : { listingId }),
                ...(activeLayerId && !isBaseMapAnnotation && !isSectionMarkDraft && !isZoneDraft
                    ? { layerId: activeLayerId }
                    : {}),

                // ... props de style
            };

            // OPENING dropped on a POLYLINE / STRIP wall: its thickness is the
            // wall's, not the template's.
            if (openingStrokeFromHost) Object.assign(_newAnnotation, openingStrokeFromHost);

            if (isBaseMapAnnotation) _newAnnotation.isBaseMapAnnotation = true;

            if (closeLine) _newAnnotation.closeLine = true;

            // Openings: rawPoints already hold the band contour (see above).
            if (_newAnnotation.type === "STRIP" && !newAnnotation.isOpening) {
                const stripOrientation = getCommittedStripOrientation(newAnnotation, rawPoints);
                if (stripOrientation !== newAnnotation.stripOrientation) {
                    _newAnnotation.stripOrientation = stripOrientation;
                }
            }

            if (["POLYGON", "POLYLINE", "STRIP", "COTE", "RULER", "LINEAR_LAYOUT", "BASE_MAP_LINK"].includes(newAnnotation?.type)) {
                _newAnnotation.points = finalPointIds.map((id, i) => {
                    const entry = { id };
                    if (rawPoints[i]?.type) entry.type = rawPoints[i].type;
                    const auto = _autoPointOffsets[i];
                    if (auto?.offsetBottom != null) entry.offsetBottom = auto.offsetBottom;
                    if (auto?.offsetTop != null) entry.offsetTop = auto.offsetTop;
                    return entry;
                });
            }

            // Layer strip ("Couche"): place it on top of the base map's stack.
            if (isLayerStripCommit) {
                const rows = await db.annotations
                    .where("baseMapId")
                    .equals(baseMapId)
                    .toArray();
                _newAnnotation.layerIndex = getNextLayerIndexKey(
                    rows.filter((r) => !r.deletedAt && r.type === "STRIP" && r.isLayer)
                );
            } else if (_newAnnotation?.isLayer) {
                // The draft armed "Couche" on a STRIP, then the tool switched:
                // the flag rode along the {...newAnnotation} spread — strip it.
                delete _newAnnotation.isLayer;
            }

            // REVOLUTION_AXIS_PLACEMENT: the draft carries the axis radius /
            // height for the drawing ghost only — the row never stores them
            // (useAnnotationsV2 resolves them from the axis at read time).
            if (_newAnnotation?.type === "REVOLUTION_AXIS_PLACEMENT") {
                delete _newAnnotation.revolutionAxisRadiusM;
                delete _newAnnotation.revolutionAxisHeightM;
            }

            // Handle detected cuts from polygon auto-detection
            if (detectedCuts && detectedCuts.length > 0 && width && height) {
                const cutEntries = [];
                const allCutPointsToSave = [];
                for (const cutRing of detectedCuts) {
                    if (!cutRing || cutRing.length < 3) continue;
                    const cutPoints = []; // { id, type? } — preserve arc types
                    for (const pt of cutRing) {
                        const newId = nanoid();
                        allCutPointsToSave.push({
                            id: newId,
                            x: pt.x / width,
                            y: pt.y / height,
                            baseMapId,
                            projectId,
                            listingId,
                        });
                        cutPoints.push({ id: newId, type: pt.type });
                    }
                    cutEntries.push({
                        points: cutPoints.map(({ id, type }) => (type ? { id, type } : { id })),
                    });
                }
                // deferred to the final commit transaction
                if (allCutPointsToSave.length > 0) {
                    pendingPointRows.push(...allCutPointsToSave);
                }
                if (cutEntries.length > 0) {
                    _newAnnotation.cuts = cutEntries;
                }
            }

            if (drawRectangle) {
                _newAnnotation.bbox = {
                    x: rawPoints[0].x / width,
                    y: rawPoints[0].y / height,
                    width: (rawPoints[1].x - rawPoints[0].x) / width,
                    height: (rawPoints[1].y - rawPoints[0].y) / height,
                }
                // RECTANGLE: rotation chosen at placement (around the bbox
                // centre, clockwise degrees).
                if (Number.isFinite(options?.rotation)) {
                    _newAnnotation.rotation = options.rotation;
                }
                // « Texturer une zone rectangulaire »: the other rectangles
                // of the batch — same row, their own bbox — written with
                // this one (useCreateAnnotation `siblingRows`).
                if (Array.isArray(options?.bboxSiblings)) {
                    bboxSiblingRows = options.bboxSiblings.map(([p0, p1]) => ({
                        id: nanoid(),
                        bbox: {
                            x: p0.x / width,
                            y: p0.y / height,
                            width: (p1.x - p0.x) / width,
                            height: (p1.y - p0.y) / height,
                        },
                    }));
                }
                // Photo: its anchor (the numbered badge) is its top-left
                // corner — the photo stays pinned on it until dragged away.
                if (_newAnnotation.type === "IMAGE") {
                    _newAnnotation.targetPoint = {
                        x: _newAnnotation.bbox.x,
                        y: _newAnnotation.bbox.y,
                    };
                }
            }

            if (
                newAnnotation?.type === "MARKER" ||
                newAnnotation?.type === "POINT" ||
                newAnnotation?.type === "DETAIL" ||
                newAnnotation?.type === "DISC" ||
                isRevolutionHelper
            ) {
                _newAnnotation.point = { id: finalPointIds[0] };
            }

            // Revolution axis / disc: the 2nd click is stored as scalars, not
            // a point (see handleCommitDrawingFromRevolutionAxis /
            // handleCommitDrawingFromDisc and the storage contract in
            // getRevolutionAxisPlanFrame).
            if (options?.revolutionAxisProps) {
                Object.assign(_newAnnotation, options.revolutionAxisProps);
            }

            // Auto-numbered default label for revolution axes ("Axe 1", "Axe 2"…)
            // so they are immediately identifiable in the edit toolbar / selectors.
            // Overwrite is deliberate (same trap as DETAIL below): ALWAYS_COPY_KEYS
            // copies template.label (the template NAME) onto template-driven
            // drafts, and it must not become the axis name. Placements are not
            // concerned: their draft label is the linked axis's label.
            // An axis DRAWN on a vertical base map (standalone placement) is
            // an axis of its own: same numbering, shared with the plan axes.
            if (
                newAnnotation?.type === "REVOLUTION_AXIS" ||
                isStandaloneRevolutionAxisPlacement(newAnnotation)
            ) {
                // Numbered within the current SCOPE only: each scope has its
                // own axes, so its first axis must be "Axe 1" even when other
                // scopes already carry axes on the project.
                const axisRows = (
                    await db.annotations
                        .where("projectId")
                        .equals(projectId)
                        .toArray()
                ).filter(
                    (a) =>
                        !a.deletedAt &&
                        (a.type === "REVOLUTION_AXIS" ||
                            isStandaloneRevolutionAxisPlacement(a))
                );
                const scopeIdByListingId = await getScopeIdByListingId(axisRows);
                const existingAxesCount = axisRows.filter((a) =>
                    isRevolutionHelperInScope(a, {
                        scopeId: selectedScopeId,
                        scopeIdByListingId,
                    })
                ).length;
                _newAnnotation.label = `Axe ${existingAxesCount + 1}`;
            }

            // Section mark: the draft's `sourceLinkLengthM` only feeds the
            // drawing preview. A new mark gets the first free letter pair of
            // its scope ("A-A", "B-B"…); a located mark stores NO label (it
            // reads its source's one) and remembers whether it recalibrated
            // the base map scale, so the later resyncs keep that choice.
            if (isSectionMarkDraft) {
                delete _newAnnotation.sourceLinkLengthM;
                delete _newAnnotation.linkedBaseMapId;
                if (isSectionMarkLocate) {
                    delete _newAnnotation.label;
                    _newAnnotation.adaptScale = sectionMarkAdaptScale ?? true;
                } else {
                    const linkRows = (
                        await db.annotations
                            .where("projectId")
                            .equals(projectId)
                            .toArray()
                    ).filter((a) => !a.deletedAt && isBaseMapLinkSource(a));
                    const scopeIdByListingId = await getScopeIdByListingId(linkRows);
                    _newAnnotation.label = getNextBaseMapLinkLabel(
                        linkRows
                            .filter((a) =>
                                isBaseMapLinkInScope(a, {
                                    scopeId: selectedScopeId,
                                    scopeIdByListingId,
                                })
                            )
                            .map((a) => a.label)
                    );
                }
            }

            // DETAIL: the bubble text defaults to "X". Overwrite is deliberate —
            // ALWAYS_COPY_KEYS copies template.label (the template NAME) onto
            // the draft, which must not leak into the bubble.
            if (newAnnotation?.type === "DETAIL") {
                _newAnnotation.label = "X";
            }

            if (_autoOffsets) {
                _newAnnotation.offsetZ = _autoOffsets.offsetZ;
                _newAnnotation.height = _autoOffsets.height;
            } else if (drawingOffset !== 0) {
                _newAnnotation.offsetZ = drawingOffset;
            }

            // A section mark has no altitude of its own.
            if (isSectionMarkDraft) {
                delete _newAnnotation.offsetZ;
                delete _newAnnotation.height;
            }

            // Offset zone: a flat mask of the image, named "Z-01", "Z-02"…
            // per base map; its shift along the normal starts at 0.
            if (isZoneDraft) {
                delete _newAnnotation.offsetZ;
                delete _newAnnotation.height;
                delete _newAnnotation.annotationTemplateId;
                delete _newAnnotation.shape3D;
                _newAnnotation.zoneOffset = 0;
                const zoneRows = (
                    await db.annotations
                        .where("baseMapId")
                        .equals(baseMapId)
                        .toArray()
                ).filter((a) => !a.deletedAt && isOffsetZone(a));
                _newAnnotation.label = getNextOffsetZoneLabel(
                    zoneRows.map((a) => a.label)
                );
            }

            // Level plane (Features/levelPlanes): a templateless sheet (never
            // extruded) named "PN-01", "PN-02"… per scope; its height is the
            // `offsetZ` typed in the drawing toolbar. An opening drawn on a
            // plane is not a plane.
            if (
                isLevelPlaneDraft(_newAnnotation)
                && (_newAnnotation.type !== "POLYGON" || _newAnnotation.isOpening || cutHostId)
            ) {
                delete _newAnnotation.isLevelPlane;
                delete _newAnnotation.levelPlaneKind;
            }
            if (isLevelPlane(_newAnnotation)) {
                delete _newAnnotation.height;
                delete _newAnnotation.shape3D;
                _newAnnotation.label = await getNextLevelPlaneLabelService({
                    projectId,
                    scopeId: selectedScopeId,
                });
            }

            // « Révolution » switch of the drawing helper (on by default on a
            // base map carrying the clone of a revolution axis): the drawn
            // profile / point is revolved around that axis. A draft already
            // revolved (its template) keeps its own shape3D.
            if (
                revolutionOnCommitAxisId &&
                TYPES_SUPPORTING_REVOLUTION.includes(_newAnnotation.type) &&
                !_newAnnotation.isOpening &&
                getShape3DKey(_newAnnotation.shape3D) !== "REVOLUTION"
            ) {
                _newAnnotation.shape3D = {
                    key: "REVOLUTION",
                    axisAnnotationId: revolutionOnCommitAxisId,
                };
            }
        }


        // Avoid visible annotations: subtract every visible different-template
        // annotation from the drawn POLYGON. Outer overlaps modify the
        // contour; fully enclosed clips become cuts. POLYLINE/STRIP candidates
        // are polygonized via getAnnotationAsPolygons (band of width strokeWidth).
        const shouldAvoid = (
            avoidVisibleAnnotationsOnCommit &&
            ["POLYGON_RECTANGLE", "POLYGON_CLICK", "SURFACE_DROP"].includes(enabledDrawingMode) &&
            _newAnnotation?.type === "POLYGON" &&
            _newAnnotation?.annotationTemplateId &&
            !_updatedAnnotation &&
            !isBaseMapAnnotation &&
            width && height
        );

        if (shouldAvoid) {
            // Source candidates from useAnnotationsV2 (visible-filtered list
            // passed in by MainMapEditorV3). The only additional filter we
            // apply is `annotationTemplateId` mismatch.
            const visibleAnnotations = annotationsRef.current ?? [];
            const candidateRaws = visibleAnnotations.filter((a) =>
                a &&
                a.id !== _newAnnotation.id &&
                a.baseMapId === _newAnnotation.baseMapId &&
                a.annotationTemplateId &&
                a.annotationTemplateId !== _newAnnotation.annotationTemplateId &&
                ["POLYGON", "POLYLINE", "STRIP", "DISC"].includes(a.type)
            );

            if (candidateRaws.length > 0) {
                const pointIds = new Set();
                for (const a of candidateRaws) {
                    (a.points ?? []).forEach((p) => p?.id && pointIds.add(p.id));
                    (a.cuts ?? []).forEach((c) =>
                        c.points?.forEach((p) => p?.id && pointIds.add(p.id))
                    );
                }
                const pointsArr = await db.points.bulkGet([...pointIds]);
                const pointsIndex = {};
                for (const p of pointsArr) if (p) pointsIndex[p.id] = p;

                const imageSize = { width, height };
                const resolveAnnotation = (a) => ({
                    ...a,
                    points: resolvePoints({ points: a.points, pointsIndex, imageSize }),
                    cuts: resolveCuts({ cuts: a.cuts, pointsIndex, imageSize }) ?? a.cuts,
                });

                // Build drawn shape in pixel space from in-memory rawPoints / finalPointIds.
                // Keep `type: "circle"` so the service tessellates S-C-S arcs
                // instead of clipping along the chord of their control points.
                const drawnPoints = (_newAnnotation.points ?? [])
                    .map((p, i) => ({
                        id: p.id,
                        x: rawPoints[i]?.x,
                        y: rawPoints[i]?.y,
                        ...(p.type === "circle" && { type: "circle" }),
                    }))
                    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

                let drawnCuts = [];
                if (_newAnnotation.cuts && _newAnnotation.cuts.length > 0) {
                    const cutPtIds = new Set();
                    for (const c of _newAnnotation.cuts) {
                        (c.points ?? []).forEach((p) => p?.id && cutPtIds.add(p.id));
                    }
                    const cutPtsArr = await db.points.bulkGet([...cutPtIds]);
                    const cutPtsIndex = {};
                    for (const p of cutPtsArr) if (p) cutPtsIndex[p.id] = p;
                    drawnCuts = _newAnnotation.cuts.map((c) => ({
                        ...c,
                        points: (c.points ?? [])
                            .map((ref) => {
                                const stored = cutPtsIndex[ref.id];
                                if (!stored) return null;
                                return {
                                    id: ref.id,
                                    x: stored.x * width,
                                    y: stored.y * height,
                                    ...(ref.type === "circle" && { type: "circle" }),
                                };
                            })
                            .filter(Boolean),
                    }));
                }

                const drawnShape = { points: drawnPoints, cuts: drawnCuts };
                const drawnBbox = getAnnotationBBox(drawnShape);

                if (drawnBbox && drawnPoints.length >= 3) {
                    const TOL = 2;
                    const candidatesResolved = candidateRaws
                        .map(resolveAnnotation)
                        .filter((a) => {
                            const bb = getAnnotationBBox(a);
                            if (!bb) return false;
                            return (
                                bb.x + bb.width >= drawnBbox.x - TOL &&
                                bb.x <= drawnBbox.x + drawnBbox.width + TOL &&
                                bb.y + bb.height >= drawnBbox.y - TOL &&
                                bb.y <= drawnBbox.y + drawnBbox.height + TOL
                            );
                        });

                    if (candidatesResolved.length > 0) {
                        const carved = avoidVisibleAnnotationsService({
                            drawnShape,
                            candidates: candidatesResolved,
                            baseMap,
                        });

                        if (carved.consumed) {
                            // Drawn polygon fully consumed → skip the commit.
                            return;
                        }

                        // Rebuild point-id refs: reuse existing drawn-point ids when
                        // geometry matches; mint new ids (and save to db.points) for
                        // boolean-intersection vertices.
                        const keyOf = (x, y) =>
                            `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`;
                        const drawnPxLookup = new Map();
                        for (const p of drawnPoints) drawnPxLookup.set(keyOf(p.x, p.y), p.id);
                        for (const c of drawnCuts) {
                            for (const p of (c.points ?? [])) {
                                if (p?.id) drawnPxLookup.set(keyOf(p.x, p.y), p.id);
                            }
                        }

                        // Refs keep `type: "circle"` so recovered S-C-S arcs stay arcs.
                        const asRef = (id, px) =>
                            px.type === "circle" ? { id, type: "circle" } : { id };

                        const carvedPointsToSave = [];
                        const findOrMint = (px) => {
                            const k = keyOf(px.x, px.y);
                            const existing = drawnPxLookup.get(k);
                            if (existing) return asRef(existing, px);
                            const newId = nanoid();
                            carvedPointsToSave.push({
                                id: newId,
                                x: px.x / width,
                                y: px.y / height,
                                baseMapId,
                                projectId,
                                listingId,
                            });
                            drawnPxLookup.set(k, newId);
                            return asRef(newId, px);
                        };

                        const newPointsRefs = (carved.points ?? []).map(findOrMint);
                        const newCutsRefs = (carved.cuts ?? []).map((c) => {
                            const ref = { id: c.id, points: (c.points ?? []).map(findOrMint) };
                            if (c.label != null) ref.label = c.label;
                            if (c.type != null) ref.type = c.type;
                            // Positional carry (reconcileCuts on effective
                            // indices) converted to start-point ids on the
                            // rebuilt ring (segmentFlags.js).
                            for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
                                if (c[idxField] != null)
                                    ref[idField] = segmentIdxToPointIds(c[idxField], ref.points, { closed: true });
                            }
                            return ref;
                        });

                        if (carvedPointsToSave.length > 0) {
                            // deferred to the final commit transaction
                            pendingPointRows.push(...carvedPointsToSave);
                        }

                        _newAnnotation.points = newPointsRefs;
                        _newAnnotation.cuts = newCutsRefs;
                    }
                }
            }
        }


        // Offset zones: a fresh annotation is stamped with the zone holding the
        // majority of its drawn vertices, in the commit transaction itself.
        // Best effort from the drawn points — every later change (and the
        // types without drawn contour) goes through requestOffsetZoneSync.
        if (_newAnnotation && !_updatedAnnotation && !isZoneDraft && !isSectionMarkDraft && !isBaseMapAnnotation && rawPoints?.length) {
            const zones = (annotationsRef.current ?? [])
                .filter((a) => isOffsetZone(a) && a.baseMapId === baseMapId)
                .map(buildOffsetZoneRings)
                .filter(Boolean);
            if (zones.length > 0) {
                const zoneId = resolveOffsetZoneId(rawPoints, zones);
                if (zoneId) _newAnnotation.offsetZoneId = zoneId;
            }
        }

        // Mise à jour Optimiste Redux
        //dispatch(addAnnotation(newAnnotation));
        // Sauvegarde DB — single transaction: deferred point rows + snap
        // updates + annotation (+ mapping rels) commit atomically, so the
        // liveQueries re-run once per drawing commit.
        // ONE undo step for the whole commit: the annotation, its points and
        // every follow-up write below (opening link, replaced placements,
        // auto-merge…) — a single Ctrl+Z brings back the state before it.
        const endCommitUndoGroup = beginUndoGroup();
        try {
        const writeCommit = async () => {
            if (_updatedAnnotation) {
                await updateAnnotation(_updatedAnnotation, {
                    pointRowsToSave: pendingPointRows,
                    annotationUpdatesInTx: pendingAnnotationUpdates,
                });
            } else {
                await createAnnotation(_newAnnotation, {
                    pointRowsToSave: pendingPointRows,
                    annotationUpdatesInTx: pendingAnnotationUpdates,
                    siblingRows: bboxSiblingRows,
                });
            }
        };
        if (innerLinesClipHostId) {
            // A hole was added to a POLYGON: its inner lines are clipped to
            // it, in the same undo step as the opening.
            await withUndoGroup(async () => {
                await writeCommit();
                await clipInnerLinesAfterCutChangeService({
                    annotationId: innerLinesClipHostId,
                });
            });
        } else {
            await writeCommit();
        }

        // FREE_TEXT: disarm the tool and select the fresh annotation so its
        // textarea shows up focused right after the click (edit mode =
        // selection, like LABEL). Item built from _newAnnotation — waiting for
        // the DB roundtrip would delay the field by one liveQuery cycle.
        if (
            (_newAnnotation?.type === "FREE_TEXT" ||
                _newAnnotation?.type === "TABLE" ||
                isZoneDraft ||
                (isSectionMarkDraft && !isSectionMarkLocate)) &&
            !_updatedAnnotation
        ) {
            dispatch(setEnabledDrawingMode(null));
            // The zone draft must not leak into the next armed tool.
            if (isZoneDraft) dispatch(setNewAnnotation({}));
            dispatch(
                setSelectedItem({
                    id: _newAnnotation.id,
                    nodeId: _newAnnotation.id,
                    type: "NODE",
                    nodeType: "ANNOTATION",
                    annotationType: _newAnnotation.type,
                    listingId: _newAnnotation.listingId,
                    annotationTemplateId: _newAnnotation.annotationTemplateId,
                    pointId: null,
                    partId: null,
                    partType: null,
                })
            );
        }

        // OPENING_SEGMENT: link the persisted opening annotation to its host
        // wall (anchor = host segment point ids + fixed distance in meters
        // from the reference vertex). Free placements (no host) skip this.
        if (isOpeningSegmentCommit && openingHostId && openingAnchor && _newAnnotation?.id) {
            await addAnnotationOpening({
                projectId,
                hostAnnotationId: openingHostId,
                openingAnnotationId: _newAnnotation.id,
                ...openingAnchor,
                carve: openingCarve ?? { mode: "NONE" },
            });
        }

        // Dropping a plan axis on a VERTICAL base map is what POSES that base
        // map in 3D: rotate + translate it so its plane contains the axis, with
        // the orange half-disc behind it. One placement per base map PER SCOPE
        // — replace any earlier one of the current scope so two axes can't
        // fight over the same pose, but leave other scopes' placements alone
        // (each scope poses its own axis on the shared base map).
        // An axis DRAWN on the base map (standalone, no `revolutionAxisId`)
        // follows the same one-per-base-map-per-scope rule but poses nothing:
        // the base map keeps its pose, the axis is the vertical through its
        // foot in that plane.
        if (
            _newAnnotation?.type === "REVOLUTION_AXIS_PLACEMENT" &&
            _newAnnotation?.id
        ) {
            try {
                const others = (
                    await db.annotations
                        .where("baseMapId")
                        .equals(_newAnnotation.baseMapId)
                        .toArray()
                ).filter(
                    (a) =>
                        !a.deletedAt &&
                        a.type === "REVOLUTION_AXIS_PLACEMENT" &&
                        a.id !== _newAnnotation.id
                );
                const scopeIdByListingId = await getScopeIdByListingId(others);
                const previous = others.filter((a) =>
                    isRevolutionHelperInScope(a, {
                        scopeId: selectedScopeId,
                        scopeIdByListingId,
                    })
                );
                // Soft delete (db.js middleware) — keeps undo working.
                for (const p of previous) await db.annotations.delete(p.id);

                if (_newAnnotation.revolutionAxisId) {
                    await resyncRevolutionAxisPlacementsService({
                        placementId: _newAnnotation.id,
                        dispatch,
                    });
                }
                dispatch(triggerAnnotationsUpdate());
                // One placement per axis and base map: the tool is a one-shot
                // entry (armed from the axis row / the drawing tool row).
                dispatch(setEnabledDrawingMode(null));
            } catch (e) {
                console.error(
                    "[useHandleCommitDrawing] revolution axis placement failed",
                    e
                );
            }
        }

        // Drawing the CLONE of a BASE_MAP_LINK section mark on a VERTICAL base
        // map is what POSES that base map in 3D (angle + position + scale so
        // the clone lands on the plan mark). One clone per (link, base map):
        // replace any earlier one, then disarm — the panel row that armed it
        // is a one-shot entry.
        if (
            _newAnnotation?.type === "BASE_MAP_LINK" &&
            _newAnnotation?.sourceLinkAnnotationId &&
            _newAnnotation?.id
        ) {
            try {
                // A mark has ONE located clone: the earlier one goes, on this
                // base map (re-locating) as on any other (the mark is moved
                // to this elevation, which becomes its target).
                const previous = (
                    await db.annotations
                        .where("projectId")
                        .equals(projectId)
                        .toArray()
                ).filter(
                    (a) =>
                        !a.deletedAt &&
                        a.type === "BASE_MAP_LINK" &&
                        a.sourceLinkAnnotationId === _newAnnotation.sourceLinkAnnotationId &&
                        a.id !== _newAnnotation.id
                );
                // Soft delete (db.js middleware) — keeps undo working.
                for (const p of previous) await db.annotations.delete(p.id);

                // Locating IS linking: the resync below only poses the base
                // map the mark targets.
                const sourceLink = await db.annotations.get(
                    _newAnnotation.sourceLinkAnnotationId
                );
                if (
                    sourceLink &&
                    !sourceLink.deletedAt &&
                    sourceLink.linkedBaseMapId !== _newAnnotation.baseMapId
                ) {
                    await db.annotations.update(sourceLink.id, {
                        linkedBaseMapId: _newAnnotation.baseMapId,
                    });
                }

                await resyncBaseMapLinkPlacementsService({
                    cloneId: _newAnnotation.id,
                    dispatch,
                });
                dispatch(triggerAnnotationsUpdate());
                dispatch(setEnabledDrawingMode(null));
            } catch (e) {
                console.error(
                    "[useHandleCommitDrawing] base map link clone failed",
                    e
                );
            }
        }

        // Auto-launch of a linked procedure on source creation: when the
        // freshly drawn annotation's template links a registry procedure
        // flagged `launchOnSourceCreated` (and carrying a paramsDialog), arm
        // the params-dialog auto-open (ProcedureAutoLaunchDialogOutlet) —
        // e.g. committing an "Axe" (REVOLUTION_AXIS) opens the CHATEAU_EAU_V1
        // dialog right away. Fresh listing annotations only: updates,
        // base-map annotations and template-less drafts never trigger. The
        // tool is disarmed like FREE_TEXT does — a drawing tool must not stay
        // armed behind the modal.
        if (
            !_updatedAnnotation &&
            !isBaseMapAnnotation &&
            _newAnnotation?.annotationTemplateId &&
            _newAnnotation?.listingId
        ) {
            try {
                const templates = await getTemplatesForListing(
                    _newAnnotation.listingId
                );
                const template = templates.find(
                    (t) => t.id === _newAnnotation.annotationTemplateId
                );
                const procedureKeys = template?.procedureKeys ?? [];
                const entry =
                    procedureKeys.length > 0
                        ? (
                              appConfig?.automatedAnnotationsProcedures ?? []
                          ).find(
                              (p) =>
                                  procedureKeys.includes(p.key) &&
                                  p.launchOnSourceCreated &&
                                  p.paramsDialog
                          )
                        : null;
                if (entry) {
                    dispatch(setEnabledDrawingMode(null));
                    dispatch(
                        setPendingProcedureLaunch({
                            procedureKey: entry.key,
                            sourceAnnotationId: _newAnnotation.id,
                        })
                    );
                }
            } catch (e) {
                console.error(
                    "[useHandleCommitDrawing] procedure auto-launch lookup failed",
                    e
                );
            }
        }

        // Auto-merge : on commit of a POLYGON drawn via the RECTANGLE, the
        // point-by-point CLICK, or the CIRCLE tools, try to absorb overlapping
        // same-template polygons on the same baseMap / listing. The newly-
        // committed polygon stays as the winner. The merge service preserves
        // S-C-S arcs, so a circle keeps its rounding through the union.
        // Templateless polygons ("Dessin" tool) have no template to match on:
        // they merge with the other templateless polygons of the same
        // population (same scope, same listing or none).
        const isTemplatelessMerge =
            isTemplatelessAnnotation(_newAnnotation) &&
            !_newAnnotation?.annotationTemplateId;
        const shouldAutoMerge = (
            autoMergeOnCommit &&
            ["POLYGON_RECTANGLE", "POLYGON_CLICK", "POLYGON_CIRCLE", "POLYGON_CIRCLE_RADIUS"].includes(enabledDrawingMode) &&
            newAnnotation?.type === "POLYGON" &&
            (_newAnnotation?.annotationTemplateId || isTemplatelessMerge) &&
            // a level plane never absorbs (nor is absorbed by) a surface
            !isLevelPlane(_newAnnotation) &&
            !isBaseMapAnnotation
        );

        if (shouldAutoMerge) {
            const isMergeCandidate = (a) =>
                !a.deletedAt &&
                a.type === "POLYGON" &&
                !isLevelPlane(a) &&
                // generated by a component: follows its source
                !a.componentSourceAnnotationId &&
                a.id !== _newAnnotation.id &&
                a.baseMapId === _newAnnotation.baseMapId &&
                (a.listingId ?? null) === (_newAnnotation.listingId ?? null);
            const candidateRaws = isTemplatelessMerge
                ? await db.annotations
                    .where("baseMapId")
                    .equals(_newAnnotation.baseMapId)
                    .filter((a) =>
                        isMergeCandidate(a) &&
                        isTemplatelessAnnotation(a) &&
                        !a.annotationTemplateId &&
                        (a.scopeId ?? null) === (_newAnnotation.scopeId ?? null)
                    )
                    .toArray()
                : await db.annotations
                    .where("annotationTemplateId")
                    .equals(_newAnnotation.annotationTemplateId)
                    .filter(isMergeCandidate)
                    .toArray();

            if (candidateRaws.length > 0 && width && height) {
                const pointIds = new Set();
                for (const a of [_newAnnotation, ...candidateRaws]) {
                    (a.points ?? []).forEach((p) => p?.id && pointIds.add(p.id));
                    (a.cuts ?? []).forEach((c) =>
                        c.points?.forEach((p) => p?.id && pointIds.add(p.id))
                    );
                }

                const pointsArr = await db.points.bulkGet([...pointIds]);
                const pointsIndex = {};
                for (const p of pointsArr) if (p) pointsIndex[p.id] = p;

                const imageSize = { width, height };
                const resolveAnnotation = (a) => ({
                    ...a,
                    points: resolvePoints({ points: a.points, pointsIndex, imageSize }),
                    cuts: resolveCuts({ cuts: a.cuts, pointsIndex, imageSize }) ?? a.cuts,
                });

                const newResolved = resolveAnnotation(_newAnnotation);
                const newBbox = getAnnotationBBox(newResolved);

                if (newBbox) {
                    const TOL = 2;
                    const candidatesResolved = candidateRaws
                        .map(resolveAnnotation)
                        .filter((a) => {
                            const bb = getAnnotationBBox(a);
                            if (!bb) return false;
                            return (
                                bb.x + bb.width >= newBbox.x - TOL &&
                                bb.x <= newBbox.x + newBbox.width + TOL &&
                                bb.y + bb.height >= newBbox.y - TOL &&
                                bb.y <= newBbox.y + newBbox.height + TOL
                            );
                        });

                    if (candidatesResolved.length > 0) {
                        const result = await mergePolygonAnnotationsService(
                            [newResolved, ...candidatesResolved],
                            {
                                baseMap,
                                activeLayerId,
                                winnerIndex: 0,
                                dilationSchedule: [2],
                            }
                        );
                        if (result.merged) {
                            dispatch(triggerAnnotationsUpdate());
                        }
                    }
                }
            }
        }



        } finally {
            endCommitUndoGroup();
        }

        // Reset
        //resetNewAnnotation();

        // Result consumed by the deferred-commit afterCommit hooks
        // (drawingCommitInterceptors): the persisted draft, or the updated
        // annotation when the commit edited an existing one.
        return {
            annotation: _updatedAnnotation ? null : _newAnnotation,
            updatedAnnotation: _updatedAnnotation ?? null,
        };
    }

    return { handleDrawingCommit };
}
