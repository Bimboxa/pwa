import { nanoid } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import {
  setSelectedListingId,
  triggerListingsUpdate,
} from "Features/listings/listingsSlice";
import { hideLayerIds, triggerLayersUpdate } from "Features/layers/layersSlice";
import { setHiddenVersionIds } from "Features/baseMapEditor/baseMapEditorSlice";
import { selectLayersMode } from "Features/scopeConfig/utils/scopeConfigSelectors";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useUserEmail from "Features/auth/hooks/useUserEmail";
import useTriggerInitialScopeSaveIfNeeded from "Features/remoteScopeConfigurations/hooks/useTriggerInitialScopeSaveIfNeeded";
import useLogAppEvent from "Features/appLog/hooks/useLogAppEvent";
import useEnsureBaseMapListing from "Features/baseMaps/hooks/useEnsureBaseMapListing";

import db from "App/db/db";
import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import getEntityPureDataAndFilesDataByKey from "Features/entities/utils/getEntityPureDataAndFilesDataByKey";
import { renderVectorDrawingFile } from "../utils/drawVectorDrawing.js";
import persistVectorImport from "../services/persistVectorImport.js";
import {
  createDefaultPrintZone,
  getPrintZonePxPerPt,
} from "Features/baseMaps/utils/printZone";

// Creates a base map from a prepared vector drawing, whatever its file
// format. `source` carries everything format-specific:
// {
//   label,                 // format name used in listing and version names
//   flag,                  // boolean field set on the base map and listing
//   provenanceKey,         // base map field holding the import provenance
//   listingBaseMapIdKey,   // listing field pointing back to the base map
//   sourceFileKey,         // key of the stored source file
//   logSource,             // app log value
//   buildRecords(args),    // → { layers, points, annotations, hiddenLayerIds }
//   renderReferenceFile?,  // ({ drawing, frame, hiddenLayers, fileName }) → File
//   provenance?,           // extra provenance fields
// }
export default function useCreateBaseMapFromVectorDrawing() {
  const dispatch = useDispatch();
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const layersMode = useSelector(selectLayersMode);
  const appConfig = useAppConfig();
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
    const entityModel = getDefaultLocatedEntityModel(appConfig);
    if (!entityModel)
      throw new Error("Aucun modèle de liste d’annotations n’est configuré.");
    const baseMapId = nanoid(),
      listingId = nanoid();
    const annotationsVersionId = nanoid(),
      referenceVersionId = nanoid();
    const renderReferenceFile =
      source.renderReferenceFile ??
      ((args) =>
        renderVectorDrawingFile(
          args.drawing,
          args.frame,
          args.hiddenLayers,
          args.fileName
        ));
    const [referenceFile, blankFile] = await Promise.all([
      renderReferenceFile({
        drawing,
        frame,
        hiddenLayers,
        fileName: `${name}.png`,
      }),
      renderVectorDrawingFile(
        { objects: [] },
        frame,
        new Set(),
        `${name}-annotations.png`
      ),
    ]);
    const { pureData, filesDataByKey } =
      await getEntityPureDataAndFilesDataByKey(
        {
          id: baseMapId,
          name: name.trim(),
          image: { file: blankFile },
          referenceImage: { file: referenceFile },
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
    const {
      referenceImage,
      [source.sourceFileKey]: sourceFile,
      ...mapData
    } = pureData;
    const printZone = createDefaultPrintZone({
      format: "A3",
      orientation: "landscape",
      imageSize: frame,
    });
    const { hiddenLayerIds, ...records } = source.buildRecords({
      drawing,
      frame,
      baseMapId,
      listingId,
      projectId,
      scopeId,
      layersMode,
      hiddenLayers,
      metersPerUnit,
      pagePxPerPt: getPrintZonePxPerPt(printZone),
    });
    // Both versions have the same coordinates. The blank active image lets
    // editable annotations disappear completely when their layer is hidden.
    mapData.image.thumbnail = referenceImage.thumbnail;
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
        listingId,
        ...source.provenance,
        metersPerUnit,
        frame,
        annotationsVersionId,
        referenceVersionId,
        layers: records.layers.map((layer) => ({
          name: layer.name,
          layerId: layer.id,
          initiallyHidden: hiddenLayerIds.includes(layer.id),
        })),
        skipped: drawing.skipped,
        curvedCount: drawing.curvedCount,
        warnings: drawing.warnings,
      },
    };
    const listing = {
      id: listingId,
      projectId,
      scopeId,
      createdBy,
      name: `${source.label} — ${name.trim()}`,
      canCreateItem: true,
      table: entityModel.defaultTable ?? "entities",
      entityModel,
      entityModelKey: entityModel.key,
      [source.flag]: true,
      [source.listingBaseMapIdKey]: baseMapId,
    };
    const version = {
      baseMapId,
      projectId,
      listingId: baseMapsListing.id,
      transform: { x: 0, y: 0, rotation: 0, scale: 1 },
    };
    await persistVectorImport(db, {
      baseMap,
      listing,
      ...records,
      layersMode,
      files: Object.values(filesDataByKey).flat(),
      versions: [
        {
          ...version,
          id: annotationsVersionId,
          label: `${source.label} — Annotations`,
          fractionalIndex: "a0",
          isActive: true,
          image: mapData.image,
        },
        {
          ...version,
          id: referenceVersionId,
          label: `${source.label} — Image de référence`,
          fractionalIndex: "a1",
          isActive: false,
          image: referenceImage,
        },
      ],
    });
    dispatch(hideLayerIds(hiddenLayerIds));
    dispatch(setHiddenVersionIds([referenceVersionId]));
    dispatch(triggerLayersUpdate());
    dispatch(triggerListingsUpdate());
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerAnnotationsUpdate());
    dispatch(setSelectedListingId(listingId));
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
