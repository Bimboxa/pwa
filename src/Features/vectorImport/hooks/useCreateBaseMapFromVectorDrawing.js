import { nanoid } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerListingsUpdate } from "Features/listings/listingsSlice";

import useUserEmail from "Features/auth/hooks/useUserEmail";
import useTriggerInitialScopeSaveIfNeeded from "Features/remoteScopeConfigurations/hooks/useTriggerInitialScopeSaveIfNeeded";
import useLogAppEvent from "Features/appLog/hooks/useLogAppEvent";
import useEnsureBaseMapListing from "Features/baseMaps/hooks/useEnsureBaseMapListing";

import db from "App/db/db";
import getEntityPureDataAndFilesDataByKey from "Features/entities/utils/getEntityPureDataAndFilesDataByKey";
import { renderVectorDrawingFile } from "../utils/drawVectorDrawing.js";
import persistVectorImport from "../services/persistVectorImport.js";
import {
  createDefaultPrintZone,
  getPrintZonePxPerPt,
} from "Features/baseMaps/utils/printZone";

// Creates a base map from a prepared vector drawing, whatever its file
// format: the image of the drawing (single version) and its vectors, stored
// as annotations owned by the base map — no annotation listing is created.
// `source` carries everything format-specific:
// {
//   label,                 // format name used in the version name
//   flag,                  // boolean field set on the base map
//   provenanceKey,         // base map field holding the import provenance
//   sourceFileKey,         // key of the stored source file
//   logSource,             // app log value
//   buildRecords(args),    // → { layers, points, annotations }
//   renderReferenceFile?,  // ({ drawing, frame, hiddenLayers, fileName }) → File
//   provenance?,           // extra provenance fields
// }
export default function useCreateBaseMapFromVectorDrawing() {
  const dispatch = useDispatch();
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const { value: createdBy } = useUserEmail();
  const triggerInitialSave = useTriggerInitialScopeSaveIfNeeded();
  const logAppEvent = useLogAppEvent();
  const ensureBaseMapListing = useEnsureBaseMapListing();

  return async ({
    file,
    drawing,
    frame,
    hiddenLayers,
    name,
    metersPerUnit,
    listing: baseMapsListingArg,
    source,
  }) => {
    // first project listing, created when the project has none yet
    const baseMapsListing = await ensureBaseMapListing({
      listing: baseMapsListingArg,
    });
    if (
      !scopeId ||
      !projectId ||
      !baseMapsListing?.id ||
      baseMapsListing.projectId !== projectId
    ) {
      throw new Error("Sélectionnez un dossier et une liste de fonds de plan.");
    }
    if (!(metersPerUnit > 0) || !name.trim())
      throw new Error("Renseignez le nom et l’échelle du dessin.");
    const baseMapId = nanoid(),
      versionId = nanoid();
    const renderReferenceFile =
      source.renderReferenceFile ??
      ((args) =>
        renderVectorDrawingFile(
          args.drawing,
          args.frame,
          args.hiddenLayers,
          args.fileName
        ));
    const imageFile = await renderReferenceFile({
      drawing,
      frame,
      hiddenLayers,
      fileName: `${name}.png`,
    });
    const { pureData, filesDataByKey } =
      await getEntityPureDataAndFilesDataByKey(
        {
          id: baseMapId,
          name: name.trim(),
          image: { file: imageFile },
          [source.sourceFileKey]: { file },
        },
        {
          entityId: baseMapId,
          projectId,
          listingId: baseMapsListing.id,
          listingTable: "baseMaps",
          createdBy,
        }
      );
    const { [source.sourceFileKey]: sourceFile, ...mapData } = pureData;
    const printZone = createDefaultPrintZone({
      format: "A3",
      orientation: "landscape",
      imageSize: frame,
    });
    const { layers, ...records } = source.buildRecords({
      drawing,
      frame,
      baseMapId,
      projectId,
      scopeId,
      hiddenLayers,
      metersPerUnit,
      pagePxPerPt: getPrintZonePxPerPt(printZone),
    });
    const baseMap = {
      ...mapData,
      listingId: baseMapsListing.id,
      createdBy,
      meterByPx: metersPerUnit / frame.scale,
      [source.flag]: true,
      printZone,
      orientation: baseMapsListing.verticalBaseMaps ? "VERTICAL" : "HORIZONTAL",
      refWidth: frame.width,
      refHeight: frame.height,
      [source.provenanceKey]: {
        fileName: sourceFile.fileName,
        srcFileName: file.name,
        ...source.provenance,
        metersPerUnit,
        frame,
        // layers of the source file (no application layer is created):
        // { name, initiallyHidden, count }
        layers,
        skipped: drawing.skipped,
        curvedCount: drawing.curvedCount,
        warnings: drawing.warnings,
      },
    };
    await persistVectorImport(db, {
      baseMap,
      ...records,
      files: Object.values(filesDataByKey).flat(),
      versions: [
        {
          id: versionId,
          baseMapId,
          projectId,
          listingId: baseMapsListing.id,
          transform: { x: 0, y: 0, rotation: 0, scale: 1 },
          label: `${source.label} — Image`,
          fractionalIndex: "a0",
          isActive: true,
          image: mapData.image,
        },
      ],
    });
    dispatch(triggerListingsUpdate());
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerAnnotationsUpdate());
    dispatch(setSelectedMainBaseMapId(baseMapId));
    // Save only after the whole import committed, including its source file.
    triggerInitialSave();
    logAppEvent("BASE_MAP_CREATED", {
      name,
      source: source.logSource,
      size: file.size,
    });
    return baseMap;
  };
}
