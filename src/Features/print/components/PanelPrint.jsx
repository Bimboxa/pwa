import { useState, useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";
import { setShowBgImageInMapEditor } from "Features/bgImage/bgImageSlice";
import { setShowPrintableMap } from "Features/mapEditor/mapEditorSlice";
import {
  selectEffectiveViewerKey,
  selectSelectedModuleKey,
} from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import {
  Box,
  Typography,
  Chip,
  IconButton,
  Divider,
  CircularProgress,
} from "@mui/material";
import { TableChart, Download, PictureAsPdf } from "@mui/icons-material";

import * as Excel from "exceljs";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonGeneric from "Features/layout/components/ButtonGeneric";
import DatagridAnnotations from "Features/annotations/components/DatagridAnnotations";
import DatagridAnnotationsAggregated from "Features/annotations/components/DatagridAnnotationsAggregated";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useTemplateRankById from "Features/annotations/hooks/useTemplateRankById";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";
import useDownladPdfReport from "Features/pdfReport/hooks/useDownladPdfReport";
import usePdfReportName from "Features/pdfReport/hooks/usePdfReportName";
import SliderBaseMapOpacity from "Features/mapEditor/components/SliderBaseMapOpacity";
import SwitchBaseMapGrayScale from "Features/mapEditor/components/SwitchBaseMapGrayScale";
import SectionDxfExport from "Features/print/components/SectionDxfExport";
import SectionReperagePlanExport from "Features/baseMapShare/components/SectionReperagePlanExport";
import SectionDownloadThreed from "Features/threedEditor/components/SectionDownloadThreed";
import SectionMeshes3dExport from "Features/threedMesh/components/SectionMeshes3dExport";
import useMeshes3dRows from "Features/threedMesh/hooks/useMeshes3dRows";
import SectionPortfolioPdfExport from "Features/portfolioEditor/components/SectionPortfolioPdfExport";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";
import SectionTitleBlockExport from "Features/drawnTitleBlocks/components/SectionTitleBlockExport";
import createSheetAnnotations from "Features/excel/utils/createSheetAnnotations";
import createSheetAnnotationsAggregated from "Features/excel/utils/createSheetAnnotationsAggregated";
import downloadBlob from "Features/files/utils/downloadBlob";
import { useLiveQuery } from "dexie-react-hooks";
import db from "App/db/db";
import editor from "App/editor";
import getItemsByKey from "Features/misc/utils/getItemsByKey";

export default function PanelPrint() {
  const dispatch = useDispatch();

  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  // Temporary editing project of a drawn title block
  // (Features/drawnTitleBlocks): the « Cartouche » card saves it back.
  const { value: selectedProject } = useSelectedProject();
  const isTitleBlockEditor = Boolean(selectedProject?.isTitleBlockEditor);

  // Per-module export sections follow the editor actually displayed: DXF only
  // makes sense over the 2D map (module Dessin), the 3D scene download only
  // while a 3D editor is shown (any module — Dessin showing 3D, THREED, MESHES).
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const selectedModuleKey = useSelector(selectSelectedModuleKey); // "MAP" = Dessin
  const isThreed = isThreedFamilyViewerKey(effectiveViewerKey);
  const showDxfExport = selectedModuleKey === "MAP" && !isThreed;
  const showPortfolioExport = selectedModuleKey === "PORTFOLIO";
  // Maillage module: the export is about the mailles, not the annotations —
  // the mailles table replaces the "Annotations" / "Données" cards.
  const isMeshesModule = selectedModuleKey === "MESHES";
  const { rows: meshRows, surfaceDecimals: meshSurfaceDecimals } =
    useMeshes3dRows();

  const baseMap = useMainBaseMap();

  // Data export includes everything: the template eyes are a display
  // setting of this device (scopeVisibility), not a scope property.
  const annotations = useAnnotationsV2({
    caller: "PanelPrint",
    filterBySelectedScope: true,
    withQties: true,
    withListingName: true,
    hideBaseMapAnnotations: true,
    keepHiddenTemplates: true,
  });

  // Parts painted in 3D (« Pinceau »): same scope (all base maps of the
  // scope, hidden painting templates kept) — joined to their painting
  // template's row in the aggregated export.
  const painted = usePaintedPartsQties({
    filterBySelectedScope: true,
    keepHiddenTemplates: true,
  });

  const templateRankById = useTemplateRankById();

  const layers = useLiveQuery(
    () =>
      projectId ? db.layers.where("projectId").equals(projectId).toArray() : [],
    [projectId]
  );
  const layerById = useMemo(() => getItemsByKey(layers ?? [], "id"), [layers]);

  const enrichedAnnotations = useMemo(() => {
    if (!annotations) return [];
    return annotations.map((a) => ({
      ...a,
      layerName: a.layerId ? layerById[a.layerId]?.name || "-" : "-",
    }));
  }, [annotations, layerById]);

  // Host layer name (painted parts follow their host's layer).
  const paintedParts = useMemo(
    () =>
      painted.parts.map((p) => ({
        ...p,
        layerName: p.layerId ? layerById[p.layerId]?.name || "-" : "-",
      })),
    [painted, layerById]
  );

  const totalAnnotations = enrichedAnnotations.length;

  // data - DXF export (annotations of the active base map only)

  const dxfAnnotations = useMemo(
    () => enrichedAnnotations.filter((a) => a?.baseMapId === baseMap?.id),
    [enrichedAnnotations, baseMap?.id]
  );

  // data - PDF export

  const showBgImage = useSelector((s) => s.bgImage.showBgImageInMapEditor);
  const exportPdf = useDownladPdfReport();
  const pdfTitle = usePdfReportName();

  // state

  const [openDatagridAll, setOpenDatagridAll] = useState(false);
  const [openDatagridAggregated, setOpenDatagridAggregated] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  // handlers - Excel

  async function handleDownloadExcelAll() {
    const workbook = new Excel.Workbook();
    createSheetAnnotations(workbook, enrichedAnnotations);
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, "annotations.xlsx");
  }

  async function handleDownloadExcelAggregated() {
    const workbook = new Excel.Workbook();
    createSheetAnnotationsAggregated(workbook, enrichedAnnotations, {
      templateRankById,
      paintedParts,
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, "annotations-agregees.xlsx");
  }

  // handlers - PDF export

  function handleShowBgImageChange(show) {
    dispatch(setShowBgImageInMapEditor(show));
  }

  async function handleGeneratePdf() {
    setPdfLoading(true);
    dispatch(setShowPrintableMap(true));
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r))
    );
    try {
      await exportPdf({
        svgElement: editor.printableMapSvgElement,
        name: pdfTitle,
        addTable: true,
      });
    } catch (error) {
      console.error(error);
    }
    dispatch(setShowPrintableMap(false));
    setPdfLoading(false);
  }

  // render

  return (
    <BoxFlexVStretch sx={{ height: "100%" }}>
      {/* Header */}
      <Box sx={{ p: 0.5, pl: 2 }}>
        <Typography
          variant="subtitle2"
          color="text.secondary"
          sx={{
            fontStyle: "italic",
            fontSize: (theme) => theme.typography.caption.fontSize,
          }}
        >
          Module
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          Export
        </Typography>
      </Box>

      <BoxFlexVStretch sx={{ overflow: "auto", gap: 1, p: 1 }}>
        {/* Card 0 — module Carnet de plans: PDF download of the displayed
            portfolio (moved here from the portfolio properties panel) */}
        {isTitleBlockEditor && showDxfExport && (
          <SectionTitleBlockExport
            project={selectedProject}
            baseMap={baseMap}
            annotations={dxfAnnotations}
          />
        )}
        {showPortfolioExport && <SectionPortfolioPdfExport />}

        {/* Card 1 (Maillage module) — mailles table, in place of the
            annotations cards */}
        {isMeshesModule && (
          <WhiteSectionGeneric>
            <SectionMeshes3dExport
              rows={meshRows}
              surfaceDecimals={meshSurfaceDecimals}
            />
          </WhiteSectionGeneric>
        )}

        {/* Card 1 — Annotations count */}
        {!isMeshesModule && (
          <WhiteSectionGeneric>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: "bold" }}>
                Annotations
              </Typography>
              <Chip label={totalAnnotations} size="small" />
            </Box>
          </WhiteSectionGeneric>
        )}

        {/* Card 2 — Données */}
        {!isMeshesModule && (
          <WhiteSectionGeneric>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                mb: 0.5,
              }}
            >
              <TableChart fontSize="small" color="action" />
              <Typography variant="body2" sx={{ fontWeight: "bold" }}>
                Données
              </Typography>
            </Box>

            {/* Item: Toutes les annotations */}
            <DataExportItem
              label="Toutes les annotations"
              onOpenDatagrid={() => setOpenDatagridAll(true)}
              onDownloadExcel={handleDownloadExcelAll}
            />

            {/* Item: Données agrégées */}
            <DataExportItem
              label="Données agrégées par gabarit"
              onOpenDatagrid={() => setOpenDatagridAggregated(true)}
              onDownloadExcel={handleDownloadExcelAggregated}
            />
          </WhiteSectionGeneric>
        )}

        {/* Card 3 — per-module export: DXF over the 2D map (module Dessin),
            3D scene download while a 3D editor is displayed */}
        {showDxfExport && (
          <SectionDxfExport annotations={dxfAnnotations} baseMap={baseMap} />
        )}
        {/* « Plan de repérage »: the active base map with its annotations,
            one file to load back as a new base map */}
        {showDxfExport && (
          <SectionReperagePlanExport
            annotations={dxfAnnotations}
            baseMap={baseMap}
          />
        )}
        {isThreed && <SectionDownloadThreed />}

        {/* Card 4 — Export PDF carte (hidden for now) */}
      </BoxFlexVStretch>

      {/* Dialog: Toutes les annotations */}
      <DialogGeneric
        title={`${totalAnnotations} annotation(s)`}
        open={openDatagridAll}
        onClose={() => setOpenDatagridAll(false)}
        vw="90"
        vh="80"
      >
        <BoxFlexVStretch>
          <DatagridAnnotations
            annotations={enrichedAnnotations}
            showListingName
            showLayerName
            onClose={() => setOpenDatagridAll(false)}
          />
        </BoxFlexVStretch>
      </DialogGeneric>

      {/* Dialog: Données agrégées */}
      <DialogGeneric
        title="Données agrégées par gabarit"
        open={openDatagridAggregated}
        onClose={() => setOpenDatagridAggregated(false)}
        vw="90"
        vh="80"
      >
        <BoxFlexVStretch>
          <DatagridAnnotationsAggregated
            annotations={enrichedAnnotations}
            paintedParts={paintedParts}
          />
        </BoxFlexVStretch>
      </DialogGeneric>
    </BoxFlexVStretch>
  );
}

// --- Sub-component: hover-reveal export item ---

function DataExportItem({ label, onOpenDatagrid, onDownloadExcel }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        py: 0.75,
        px: 0.5,
        borderRadius: 1,
        "&:hover": { bgcolor: "action.hover" },
        "&:hover .export-actions": { opacity: 1 },
      }}
    >
      <Typography variant="body2">{label}</Typography>
      <Box
        className="export-actions"
        sx={{
          opacity: 0,
          display: "flex",
          gap: 0.5,
          transition: "opacity 0.15s",
        }}
      >
        <IconButton
          size="small"
          onClick={onOpenDatagrid}
          title="Voir le tableau"
        >
          <TableChart fontSize="small" />
        </IconButton>
        <IconButton
          size="small"
          onClick={onDownloadExcel}
          title="Télécharger Excel"
        >
          <Download fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}
