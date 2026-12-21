import { useMemo } from "react";
import { useSelector } from "react-redux";

import { Box } from "@mui/material";

import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";
import WarningBaseMapNotToScale from "Features/mapEditor/components/WarningBaseMapNotToScale";
import BandAnnotationsSummary from "Features/popperMapListings/components/BandAnnotationsSummary";
import BandBaseMapsSummary from "Features/popperMapListings/components/BandBaseMapsSummary";
import ToggleContentMode from "Features/popperMapListings/components/ToggleContentMode";
import SectionBaseMapsList from "Features/baseMaps/components/SectionBaseMapsList";
import BandActiveListing from "./BandActiveListing";
import ListPanelDrawingTemplates from "./ListPanelDrawingTemplates";
import RowTemplatelessAnnotations from "Features/mapEditor/components/RowTemplatelessAnnotations";
import SectionRevolutionAxes from "Features/revolutionAxes/components/SectionRevolutionAxes";
import SectionPanelDrawingHelper from "./SectionPanelDrawingHelper";
import SectionPanelPasteHelper from "./SectionPanelPasteHelper";
import SectionPanelDuplicatesHelper from "Features/duplicatesDetection/components/SectionPanelDuplicatesHelper";
import PanelTemplateAnnotations from "./PanelTemplateAnnotations";
import PanelTemplateProperties from "./PanelTemplateProperties";
import PanelAnnotationDetail from "./PanelAnnotationDetail";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useListings from "Features/listings/hooks/useListings";
import useDisplayedAnnotationsBaseMapIds from "Features/popperMapListings/hooks/useDisplayedAnnotationsBaseMapIds";
import usePopperBaseMapsCounts from "Features/popperMapListings/hooks/usePopperBaseMapsCounts";
import usePublishBaseMapsListCounts from "Features/popperMapListings/hooks/usePublishBaseMapsListCounts";
import useQuantitiesBaseMaps from "Features/popperMapListings/hooks/useQuantitiesBaseMaps";
import BandQuantitiesBaseMaps from "Features/popperMapListings/components/BandQuantitiesBaseMaps";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";
import getAnnotationRowListingId from "Features/blocks/utils/getAnnotationRowListingId";
import computeAnnotationTemplateQties from "Features/annotations/utils/computeAnnotationTemplateQties";
import mergePaintedQtiesIntoTemplateQties from "Features/annotations/utils/mergePaintedQtiesIntoTemplateQties";
import { getPaintedPartHostLabelById } from "Features/meshPaint/utils/resolvePaintedParts";
import getItemsByKey from "Features/misc/utils/getItemsByKey";
import { isTemplatelessAnnotationInScope } from "Features/annotations/utils/templatelessAnnotations";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import { selectIsReferencePointPlacementThreedActive } from "Features/referencePoints/utils/referencePointPlacement";
import { selectIsBlockLocalFramePlacementActive } from "Features/blocks/utils/blockLocalFramePlacement";
import { selectIsSectionBaseMapPlacementActive } from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import { selectIsRevolveActive } from "Features/threedRevolve/revolveSlice";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import { selectOffsetZoneMoveActive } from "Features/offsetZones/offsetZoneMoveSlice";
import { selectDuplicatesDetectionActive } from "Features/duplicatesDetection/duplicatesDetectionSlice";

// ---------------------------------------------------------------------------
// PanelDrawing — interactive left panel of the Dessin module (#310): listing
// selector and template rows with the split draw button. Same sides as the
// Dessin popper: the header toggle "Annotations | Fonds de plan"
// (ToggleContentMode, shared popperMapListings.viewerContentMode), the
// « X annotations sur N fonds de plan » band under it on the annotations
// side, the base maps list on the other one. Replaces the floating
// PopperMapListings in this module; while a drawing mode is armed the panel
// content swaps to the drawing helper.
//
// Also embedded by the docked panel of the business-objects modules
// (PanelBusinessObjects) for its "Annotations" / "Fonds de plan" sides:
// `toggleProps` adds the module's sides to the header toggle
// (ToggleContentMode props), `helpersInPanel` false keeps the paste / drawing
// / duplicates helpers out of the panel (those modules keep the floating
// helpers of PopperMapListings).
// ---------------------------------------------------------------------------

export default function PanelDrawing({ toggleProps, helpersInPanel = true }) {
  // data

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  // threedEditor tool armed from « Outils de dessin » (3D editor): same
  // helper swap as an armed draw.
  const activeThreedTool = useSelector(selectActiveThreedTool);
  // « + fond de plan » of a section mark (3D editor): helper in the panel.
  const sectionBaseMapPlacementActive = useSelector(
    selectIsSectionBaseMapPlacementActive
  );
  // « Déplacer » on an offset zone (3D editor): helper in the panel too.
  const offsetZoneMoveActive = useSelector(selectOffsetZoneMoveActive);
  const blankBaseMapPlacementActive = useSelector(
    selectIsBlankBaseMapPlacementActive
  );
  // « Révolution » command (Features/threedRevolve).
  const revolveActive = useSelector(selectIsRevolveActive);
  // « Ouverture rectangulaire » command (Features/threedRectOpening).
  const rectOpeningActive = useSelector(selectIsRectOpeningActive);
  const referencePointPlacementThreedActive = useSelector(
    selectIsReferencePointPlacementThreedActive
  );
  const blockLocalFramePlacementActive = useSelector(
    selectIsBlockLocalFramePlacementActive
  );
  const pasteClipboard = useSelector((s) => s.mapEditor.pasteClipboard);
  // « Détection des doublons » run displayed (status !== idle): the panel
  // swaps to the duplicates helper, below the paste / drawing helpers.
  const duplicatesActive = useSelector(selectDuplicatesDetectionActive);
  // Helper swaps (paste / drawing) only in DOCKED mode: in drawer mode the
  // popper is the visible surface and shows its own floating helpers
  // (mounting a second drawing helper here would duplicate the loupe
  // container).
  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  const helpersDocked = leftPanelDocked && helpersInPanel;
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const hiddenListingsIds = useSelector(
    (s) => s.listings.hiddenListingsIds || []
  );
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  // Coming from the LISTING module: the panel scopes to that listing only
  // (same rule as PopperMapListings).
  const viewerReturnContext = useSelector((s) => s.viewers.viewerReturnContext);

  // Detail view (#311): template whose detail is open + subview
  // (annotations list, template properties or one annotation).
  const detailTemplateId = useSelector((s) => s.panelDrawing.detailTemplateId);
  const detailView = useSelector((s) => s.panelDrawing.detailView);
  const detailAnnotationId = useSelector(
    (s) => s.panelDrawing.detailAnnotationId
  );

  const isThreedEditor = isThreedFamilyViewerKey(effectiveViewerKey);
  // Scope chips (active base map / "Tous", shared with the Viewer panel):
  // "Tous" widens the annotations set to the whole repérage.
  const viewerScope = useSelector((s) => s.panelDrawing.viewerAnnotationsScope);
  const isAllScope = viewerScope === "ALL";
  const baseMap = useMainBaseMap();
  // Base maps whose annotations the displayed editor shows — the base maps
  // behind the panel's quantities (chips under the header) and the counts
  // of the annotations band: same rule as the Dessin popper. The others are
  // the 2D overlays with their badge on / the 3D base maps with a mode.
  const { displayedBaseMapIds, otherDisplayedBaseMapIds: extraBaseMapIds } =
    useDisplayedAnnotationsBaseMapIds({
      baseMap,
      isDessin2d: !isThreedEditor,
    });
  const displayedBaseMapIdSet = useMemo(
    () => new Set(displayedBaseMapIds),
    [displayedBaseMapIds]
  );
  const quantitiesBaseMaps = useQuantitiesBaseMaps({
    baseMapIds: displayedBaseMapIds,
  });
  const mainAnnotationsOff =
    Boolean(baseMap?.id) && !displayedBaseMapIdSet.has(baseMap.id);
  const annotationTemplates = useAnnotationTemplates();
  const spriteImage = useAnnotationSpriteImage();

  // Same scope as PanelAnnotationsRecap: `ignoreSolo` keeps quantities stable
  // while a template is focused, `keepHiddenTemplates` keeps eye-hidden rows
  // countable, `withQties` computes each annotation's qties with its own base
  // map's meterByPx.
  const annotations = useAnnotationsV2({
    caller: "PanelDrawing",
    filterByMainBaseMap: !isAllScope,
    filterBySelectedScope: true,
    // whole scope: follows the blocks context (the blocks base maps alone on
    // a blocks base map, none of their annotations otherwise)
    filterByBlocksContext: true,
    hideBaseMapAnnotations: true,
    ignoreSolo: true,
    keepHiddenTemplates: true,
    withQties: true,
    // block instances count as copies of their block's members
    expandBlockInstances: true,
    ...(!isAllScope ? { extraBaseMapIds } : {}),
    ...(isThreedEditor && !isAllScope
      ? {
          excludeProfileTemplates: true,
          excludeListingsIds: hiddenListingsIds,
        }
      : {}),
  });

  // Parts painted in 3D (« Pinceau ») — same scope as the annotations above
  // (painting template / listing tested, host layer followed), plus the
  // main base map dropped when its annotations are hidden in 3D (mirrors
  // scopedAnnotations below).
  const painted = usePaintedPartsQties({
    filterByMainBaseMap: !isAllScope,
    filterBySelectedScope: true,
    // whole scope: follows the blocks context (the blocks base maps alone on
    // a blocks base map, none of their annotations otherwise)
    filterByBlocksContext: true,
    keepHiddenTemplates: true,
    ...(!isAllScope
      ? {
          extraBaseMapIds,
          excludeBaseMapIds: mainAnnotationsOff ? [baseMap.id] : null,
        }
      : {}),
    ...(isThreedEditor && !isAllScope
      ? {
          excludeProfileTemplates: true,
          excludeListingsIds: hiddenListingsIds,
        }
      : {}),
  });

  // « Annotations sans gabarit » row: the annotations drawn without template
  // in the selected scope, eye-hidden ones included (keepHiddenTemplates) —
  // the same set as the Dessin popper's row.
  const templatelessAnnotations = useMemo(
    () =>
      (annotations ?? []).filter((a) =>
        isTemplatelessAnnotationInScope(a, selectedScopeId)
      ),
    [annotations, selectedScopeId]
  );

  // System listings (Features/systems) are drawn through a SYSTEM template
  // of another listing: not listed here.
  const { value: listings } = useListings({
    filterByScopeId: selectedScopeId,
    filterByEntityModelType: "LOCATED_ENTITY",
    excludeSystemListings: true,
  });

  // helpers - listings (rank order from the selector)

  const comesFromListing = viewerReturnContext?.fromViewer === "SCOPE";
  const returnListingId = viewerReturnContext?.listingId;

  const displayedListings = useMemo(() => {
    const ordered = listings ?? [];
    // Opened from the SCOPE recap with a listing selected: narrow to it, only
    // while that listing is the selected one — creating a listing from the
    // field selects the new one, which must then show. A returnListingId that
    // matches nothing here (stale context from another scope, deleted
    // listing) must not empty the panel: ignore the narrowing.
    if (
      comesFromListing &&
      returnListingId &&
      (!selectedListingId || selectedListingId === returnListingId)
    ) {
      const returnListing = ordered.find((l) => l.id === returnListingId);
      if (returnListing) return [returnListing];
    }
    return ordered;
  }, [listings, comesFromListing, returnListingId, selectedListingId]);

  const activeListing =
    displayedListings.find((l) => l.id === selectedListingId) ??
    displayedListings[0] ??
    null;

  // helpers - quantities

  const scopedAnnotations = useMemo(() => {
    let arr = annotations ?? [];
    // base maps with their annotations badge off: out of the quantities
    if (!isAllScope)
      arr = arr.filter(
        (a) => !a.baseMapId || displayedBaseMapIdSet.has(a.baseMapId)
      );
    return arr;
  }, [annotations, isAllScope, displayedBaseMapIdSet]);

  const annotationTemplateById = useMemo(
    () => getItemsByKey(annotationTemplates ?? [], "id"),
    [annotationTemplates]
  );

  const annotationQtiesById = useMemo(
    () =>
      computeAnnotationTemplateQties(scopedAnnotations, annotationTemplateById),
    [scopedAnnotations, annotationTemplateById]
  );

  // + painted m² / ml of the painting templates (count / unit untouched).
  const qtiesById = useMemo(
    () =>
      mergePaintedQtiesIntoTemplateQties(
        annotationQtiesById,
        painted.qtiesByTemplateId,
        annotationTemplateById
      ),
    [annotationQtiesById, painted, annotationTemplateById]
  );

  // Annotations count per listing for the selector chips — same scope as the
  // panel quantities (mesh cells excluded, like computeAnnotationTemplateQties)
  // — plus the counted painted parts of the listing's templates.
  const countsByListingId = useMemo(() => {
    const counts = {};
    for (const a of scopedAnnotations) {
      // block instances count in the listing of their BLOCK template
      const listingId = getAnnotationRowListingId(a, annotationTemplateById);
      if (a.isMeshCell || !listingId) continue;
      counts[listingId] = (counts[listingId] ?? 0) + 1;
    }
    Object.entries(painted.countsByListingId).forEach(([listingId, n]) => {
      counts[listingId] = (counts[listingId] ?? 0) + n;
    });
    return counts;
  }, [scopedAnnotations, painted, annotationTemplateById]);

  // helpers - detail view (#311). A stale id (deleted template, scope
  // change) simply resolves to nothing and the main list renders.

  const detailTemplate = detailTemplateId
    ? annotationTemplateById?.[detailTemplateId]
    : null;
  const detailListing = detailTemplate
    ? (listings ?? []).find((l) => l.id === detailTemplate.listingId)
    : null;
  // Draw order — shared by the annotations subview (row numbering) and the
  // annotation subview (prev / next arrows).
  const detailAnnotations = useMemo(
    () =>
      detailTemplate
        ? scopedAnnotations
            .filter((a) => a.annotationTemplateId === detailTemplate.id)
            .sort((a, b) =>
              (a.createdAt ?? "").localeCompare(b.createdAt ?? "")
            )
        : [],
    [scopedAnnotations, detailTemplate]
  );
  const detailAnnotationIndex = detailAnnotationId
    ? detailAnnotations.findIndex((a) => a.id === detailAnnotationId)
    : -1;
  // Parts painted with the detail template + their hosts' labels (numbered
  // like the annotations lists).
  const detailPaintedParts = detailTemplate
    ? (painted.partsByTemplateId[detailTemplate.id] ?? EMPTY_PARTS)
    : EMPTY_PARTS;
  const detailHostLabelById = useMemo(
    () =>
      getPaintedPartHostLabelById({
        parts: detailPaintedParts,
        annotations: scopedAnnotations,
        templateById: annotationTemplateById,
      }),
    [detailPaintedParts, scopedAnnotations, annotationTemplateById]
  );

  // Header toggle "Annotations | Fonds de plan", same state as the Dessin
  // popper. Docked: no detached popper is mounted, so the detached state is
  // ignored and the "Fonds de plan" side always exists.
  const contentMode = useSelector((s) => s.popperMapListings.viewerContentMode);
  const baseMapsListDetached = useSelector(
    (s) => s.popperMapListings.baseMapsListDetached
  );
  const hasBaseMapsSide = leftPanelDocked || !baseMapsListDetached;
  const showBaseMapsSide = hasBaseMapsSide && contentMode === "BASE_MAPS";
  const {
    countByBaseMapId,
    displayedAnnotationsCount,
    displayedBaseMapsCount,
  } = usePopperBaseMapsCounts({
    listingIds: displayedListings.map((l) => l.id),
    displayedBaseMapIds,
  });
  // Same counts in the edit toolbar of the selected base map.
  usePublishBaseMapsListCounts(countByBaseMapId);

  // render

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: 1,
        minHeight: 0,
        bgcolor: "background.default",
        borderRight: "1px solid",
        borderColor: "divider",
      }}
    >
      {pasteClipboard && helpersDocked ? (
        <>
          <LeftDrawerPanelHeader title="Dessin d'annotations" />
          <SectionPanelPasteHelper />
        </>
      ) : (enabledDrawingMode ||
          activeThreedTool ||
          sectionBaseMapPlacementActive ||
          offsetZoneMoveActive ||
          blankBaseMapPlacementActive ||
          revolveActive ||
          rectOpeningActive ||
          referencePointPlacementThreedActive ||
          blockLocalFramePlacementActive) &&
        helpersDocked ? (
        <>
          <LeftDrawerPanelHeader title="Dessin d'annotations" />
          <SectionPanelDrawingHelper />
        </>
      ) : duplicatesActive && helpersDocked ? (
        <>
          <LeftDrawerPanelHeader title="Dessin d'annotations" />
          <SectionPanelDuplicatesHelper />
        </>
      ) : detailTemplate &&
        detailView === "ANNOTATION" &&
        detailAnnotationIndex !== -1 ? (
        <PanelAnnotationDetail
          template={detailTemplate}
          annotations={detailAnnotations}
          annotationIndex={detailAnnotationIndex}
        />
      ) : detailTemplate && detailView === "PROPERTIES" ? (
        <PanelTemplateProperties
          template={detailTemplate}
          annotationsCount={detailAnnotations.length}
          paintedPartsCount={detailPaintedParts.length}
        />
      ) : detailTemplate ? (
        <PanelTemplateAnnotations
          template={detailTemplate}
          listing={detailListing}
          annotations={detailAnnotations}
          templateQties={qtiesById?.[detailTemplate.id]}
          spriteImage={spriteImage}
          paintedParts={detailPaintedParts}
          hostLabelById={detailHostLabelById}
        />
      ) : (
        <>
          {hasBaseMapsSide || toggleProps ? (
            <LeftDrawerPanelHeader>
              <ToggleContentMode
                {...toggleProps}
                showBaseMaps={hasBaseMapsSide}
              />
            </LeftDrawerPanelHeader>
          ) : (
            <LeftDrawerPanelHeader title="Annotations" />
          )}

          {showBaseMapsSide ? (
            // "Fonds de plan" side: the base maps list replaces the whole
            // body — counts aligned on the annotations band, no "Visibilité
            // auto" row (same as the Dessin popper).
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto",
                bgcolor: "background.paper",
              }}
            >
              <SectionBaseMapsList
                countByBaseMapIdOverride={countByBaseMapId}
                hideAutoVisibility
                forceAutoVisibility
                renderHeader={(baseMapsCount) => (
                  <BandBaseMapsSummary
                    baseMapsCount={baseMapsCount}
                    sx={{ pl: 2 }}
                  />
                )}
              />
            </Box>
          ) : (
            <>
              {/* « X annotations sur N fonds de plan » — right under the
                  header (docked panel only: no compact mode nor
                  properties button in the docked panel). */}
              <BandAnnotationsSummary
                annotationsCount={displayedAnnotationsCount}
                baseMapsCount={displayedBaseMapsCount}
                sx={{ pl: 2 }}
              />

              {/* Base maps taking part in the quantities, one line of
                  chips ("Tous" scope: the whole repérage, no chips). */}
              {!isAllScope && (
                <BandQuantitiesBaseMaps
                  baseMaps={quantitiesBaseMaps}
                  sx={{ pl: 2 }}
                />
              )}

              {baseMap && !baseMap.meterByPx && (
                <WarningBaseMapNotToScale sx={{ mx: 1.5, mt: 0 }} />
              )}

              {/* « Annotations sans gabarit » — pinned at the very top, above the
              axes, in the same white rounded card as the axis rows: the SAME
              row as the Dessin popper (solo icon, count pill as the eye,
              properties on hover, click selects on the map). The "Dessin"
              command itself lives in the commands toolbar. */}
              <Box sx={{ flexShrink: 0 }}>
                <RowTemplatelessAnnotations
                  annotations={templatelessAnnotations}
                />
              </Box>

              {/* Axes de révolution of the base map — pinned at the top under
              « Annotations sans gabarit », above
              the listings block, one row per axis in a rounded card without
              section header (same section as the Dessin popper). Capped in
              height so many axes never hide the listings. */}
              <Box sx={{ flexShrink: 0, maxHeight: "40%", overflowY: "auto" }}>
                <SectionRevolutionAxes
                  baseMap={baseMap}
                  spriteImage={spriteImage}
                  hideHeader
                  card
                />
              </Box>

              {/* Active listing block — same as the Dessin popper: the "Liste
              active" band and, below it, the expandable listings panel
              ("Listes" header). With no listing, the header stays and
              the panel is the create CTA. No rule under it: the grey
              continues down to the templates card. */}
              <Box sx={{ flexShrink: 0 }}>
                <BandActiveListing
                  listings={displayedListings}
                  activeListing={activeListing}
                  countsByListingId={countsByListingId}
                />
              </Box>

              <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", pb: 1 }}>
                {activeListing && (
                  <ListPanelDrawingTemplates
                    listingId={activeListing.id}
                    qtiesById={qtiesById}
                  />
                )}
              </Box>
            </>
          )}
        </>
      )}
    </Box>
  );
}

const EMPTY_PARTS = [];
