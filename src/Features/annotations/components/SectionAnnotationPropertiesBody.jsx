import { useRef } from "react";

import { useSelector, useDispatch } from "react-redux";

import { setAnnotationPropertiesTab } from "Features/selection/selectionSlice";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";
import useSelectedAnnotationPart from "Features/annotations/hooks/useSelectedAnnotationPart";
import useAnnotationPluginObject from "Features/plugins/hooks/useAnnotationPluginObject";
import useHostPaintedParts from "Features/meshPaint/hooks/useHostPaintedParts";

import { Box, Typography, Tabs, Tab } from "@mui/material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import SectionAnnotationPropertiesContent from "./SectionAnnotationPropertiesContent";
import SectionAnnotationSubtractions from "./SectionAnnotationSubtractions";
import SectionAnnotationPartPropertiesContent from "./SectionAnnotationPartPropertiesContent";
import SectionMultiPartProperties from "./SectionMultiPartProperties";
import SectionAnnotationZones from "Features/zonings/components/SectionAnnotationZones";
import SectionAnnotationBusinessObjects from "Features/businessObjects/components/SectionAnnotationBusinessObjects";
import SectionLinkAnnotationsToBusinessObject from "Features/businessObjects/components/SectionLinkAnnotationsToBusinessObject";
import SectionAnnotationPhotoPlan from "Features/photoPlans/components/SectionAnnotationPhotoPlan";
import SectionAnnotationFolioContent from "Features/detailFolio/components/SectionAnnotationFolioContent";
import SectionAnnotationMesh3d from "Features/annotationMesh3d/components/SectionAnnotationMesh3d";
import SectionAnnotationPaintedParts from "Features/meshPaint/components/SectionAnnotationPaintedParts";
import SectionAnnotationHostPart from "Features/hostParts/components/SectionAnnotationHostPart";
import SectionAnnotationSurfaceCuts from "Features/threedFaceCut/components/SectionAnnotationSurfaceCuts";
import SectionBaseMapLinkProperties from "Features/baseMapLinks/components/SectionBaseMapLinkProperties";
import SectionOffsetZoneProperties from "Features/offsetZones/components/SectionOffsetZoneProperties";
import SectionLevelPlaneProperties from "Features/levelPlanes/components/SectionLevelPlaneProperties";
import SectionAnnotationPluginFields from "Features/plugins/components/SectionAnnotationPluginFields";
import SectionAnnotationLocalFrame from "Features/plugins/components/SectionAnnotationLocalFrame";
import BoxPluginObjectProperties from "Features/plugins/components/BoxPluginObjectProperties";

// The label options ("Etiquette") are no longer a tab here: clicking the
// label chip selects it (ANNOTATION_LABEL) and opens its own panel
// (PanelAnnotationLabelProperties).
//
// An annotation drawn with a plugin's template (Features/plugins) is the
// drawing of a plugin object ("Zone de calcul"...): its plugin-defined
// properties get their own tab, named after the object, beside "Annotation".
//
// A host with painted parts (« Pinceau », Features/meshPaint) lists them in
// its own "Parties peintes" tab; without part the tab does not exist and the
// stored tab falls back to "PROPERTIES" (effectiveTab).
function getTabs(annotation, pluginObject, hasPaintedParts) {
  return [
    { id: "PROPERTIES", label: pluginObject ? "Annotation" : "Propriété" },
    ...(pluginObject ? [{ id: "PLUGIN", label: pluginObject.label }] : []),
    ...(annotation?.type === "DETAIL" ? [{ id: "FOLIO", label: "Folio" }] : []),
    ...(hasPaintedParts
      ? [{ id: "PAINTED_PARTS", label: "Parties peintes" }]
      : []),
  ];
}

// ---------------------------------------------------------------------------
// SectionAnnotationPropertiesBody — tabs + content of one annotation's
// properties. Selection-driven by default (right panel,
// PanelAnnotationProperties); the Dessin left panel (PanelAnnotationDetail)
// passes the annotation as a prop instead — the panel must not touch the
// selection just to display the content.
// ---------------------------------------------------------------------------

export default function SectionAnnotationPropertiesBody({
  annotation: annotationProp,
  // Forwarded to the Propriété tab: the hosting panel renders the overview
  // card and the label field above the tabs itself.
  hideOverview,
}) {
  const dispatch = useDispatch();
  const containerRef = useRef();

  // data

  const selectedAnnotation = useSelectedAnnotation();
  const annotation = annotationProp ?? selectedAnnotation;
  const part = useSelectedAnnotationPart();
  // Parts come from the map selection — in prop mode they only apply when
  // the selection targets the displayed annotation.
  const partApplies =
    !annotationProp || selectedAnnotation?.id === annotationProp.id;
  const hasPart = partApplies && part && part.kind && part.kind !== "NONE";
  const tab = useSelector((s) => s.selection.annotationPropertiesTab);
  const pluginObject = useAnnotationPluginObject(annotation);
  const paintedParts = useHostPaintedParts(annotation);

  // helpers

  const tabs = getTabs(annotation, pluginObject, paintedParts.count > 0);
  const tabIds = tabs.map(({ id }) => id);
  // Selected tab may not exist for this annotation (e.g. "FOLIO" then a
  // POLYGON gets selected, or a stale "LABEL") — fall back to the first tab.
  const effectiveTab = tabIds.includes(tab) ? tab : "PROPERTIES";
  const idx = tabIds.indexOf(effectiveTab);

  // handlers

  function handleTabChange(e, newIdx) {
    dispatch(setAnnotationPropertiesTab(tabs[newIdx]?.id));
  }

  // render - no selection

  if (!annotation) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Aucune annotation sélectionnée
        </Typography>
      </Box>
    );
  }

  // render

  return (
    <BoxFlexVStretch ref={containerRef}>
      {/* A single tab is no navigation: hide the bar. */}
      {!hasPart && tabs.length > 1 && (
        <Tabs value={idx} onChange={handleTabChange} variant="fullWidth">
          {tabs.map(({ id, label }) => (
            <Tab key={id} label={label} id={id} sx={{ textTransform: "none" }} />
          ))}
        </Tabs>
      )}

      <BoxFlexVStretch sx={{ overflowY: "auto" }}>
        {hasPart && part.kind === "MIXED" && (
          <SectionMultiPartProperties part={part} />
        )}

        {hasPart && part.kind !== "MIXED" && (
          <SectionAnnotationPartPropertiesContent
            annotation={annotation}
            part={part}
          />
        )}

        {/* Section mark (Fonds de plan module): its own short content. */}
        {!hasPart &&
          effectiveTab === "PROPERTIES" &&
          annotation.type === "BASE_MAP_LINK" && (
            <SectionBaseMapLinkProperties annotation={annotation} />
          )}

        {/* Offset zone (Features/offsetZones): its own short content. */}
        {!hasPart &&
          effectiveTab === "PROPERTIES" &&
          annotation.isOffsetZone && (
            <SectionOffsetZoneProperties annotation={annotation} />
          )}

        {/* Level plane (Features/levelPlanes): its own short content. */}
        {!hasPart &&
          effectiveTab === "PROPERTIES" &&
          annotation.isLevelPlane && (
            <SectionLevelPlaneProperties annotation={annotation} />
          )}

        {!hasPart &&
          effectiveTab === "PROPERTIES" &&
          !annotation.isOffsetZone &&
          !annotation.isLevelPlane &&
          annotation.type !== "BASE_MAP_LINK" && (
          <>
            {/* Zone / segment painted on a host with the 2D brush (« Partie »
                target): its link to the host, first. Self-hiding otherwise. */}
            <SectionAnnotationHostPart annotation={annotation} />
            <SectionAnnotationPropertiesContent
              annotation={annotation}
              hideOverview={hideOverview}
            />
            {/* Zone links (zonings module) — not for the zone delimitation
                polygons themselves. */}
            {!annotation?.isZoneAnnotation && (
              <SectionAnnotationZones annotation={annotation} />
            )}
            {/* Linked business objects (ouvrages, points...) — self-hiding
                without link. */}
            <SectionAnnotationBusinessObjects annotation={annotation} />
            {/* "Lier à ..." a business object — not for the objects' own
                main annotations; self-hiding without business object. */}
            {annotation?.id && !annotation.mainBusinessObjectId && (
              <SectionLinkAnnotationsToBusinessObject
                annotationIds={[annotation.id]}
              />
            )}
            {/* Plan photo (photoPlans) — POLYGON on a photo baseMap only,
                self-hiding otherwise. */}
            <SectionAnnotationPhotoPlan annotation={annotation} />
            {/* Soustraction — live subtraction relations of this annotation
                (both directions) and « Soustraire définitivement ».
                Self-hiding without relation. */}
            {["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"].includes(
              annotation?.type
            ) && <SectionAnnotationSubtractions annotation={annotation} />}
            {/* Mesh 3D — annotation converted to a mesh: revert to its
                original 2D geometry. Self-hiding otherwise. */}
            <SectionAnnotationMesh3d annotation={annotation} />
            {/* Surface cuts (3D « Découpe horizontale / verticale » on a
                lathe / shell): remove them all. Self-hiding otherwise. */}
            <SectionAnnotationSurfaceCuts annotation={annotation} />
          </>
        )}

        {/* Properties defined by a plugin for the annotations of its
            templates (Features/plugins): the plugin object's own tab. */}
        {!hasPart && effectiveTab === "PLUGIN" && (
          <BoxPluginObjectProperties>
            <SectionAnnotationPluginFields annotation={annotation} />
            {/* "Repère local" of the object — self-hiding unless the
                plugin's template asks for one. */}
            <SectionAnnotationLocalFrame annotation={annotation} />
          </BoxPluginObjectProperties>
        )}

        {/* Parties peintes (« Pinceau »): the paints and the brush-made 2D
            annotations hosted by this annotation, grouped by painting
            template. The tab only exists when the host has some. */}
        {!hasPart && effectiveTab === "PAINTED_PARTS" && (
          <SectionAnnotationPaintedParts paintedParts={paintedParts} />
        )}

        {!hasPart && effectiveTab === "FOLIO" && (
          <SectionAnnotationFolioContent annotation={annotation} />
        )}
      </BoxFlexVStretch>
    </BoxFlexVStretch>
  );
}
