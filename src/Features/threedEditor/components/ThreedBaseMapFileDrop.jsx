import { useCallback, useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { nanoid } from "@reduxjs/toolkit";

import { setToaster } from "Features/layout/layoutSlice";
import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useBaseMapFileDropHandlers from "Features/threedEditor/hooks/useBaseMapFileDropHandlers";

import NoBaseMapHint from "Features/baseMaps/components/NoBaseMapHint";

import DialogImageDropChoice from "./DialogImageDropChoice";
import DialogObject3DDropChoice from "./DialogObject3DDropChoice";

import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import { resolveImageDropData } from "Features/imageAnnotations/utils/getImageFilesFromDataTransfer";
import getImageDropDraftFromFile from "Features/imageAnnotations/utils/getImageDropDraftFromFile";
import getImageAnnotationSizeInBaseMapPx from "Features/imageAnnotations/utils/getImageAnnotationSizeInBaseMapPx";
import getImageFileGpsPositionOnBaseMapService from "Features/geolocation/services/getImageFileGpsPositionOnBaseMapService";
import { setPendingBaseMapDropFiles } from "Features/mapEditor/services/pendingBaseMapDropFiles";

// Heights below this (meters) are treated as "on the baseMap plane".
const MIN_OFFSET_Z_M = 0.005;
// Shift between the images of a multi-file drop (normalized base map units).
const CASCADE_STEP_NORM = 0.02;

// Files dropped from the OS on the 3D scene (useBaseMapFileDropHandlers, bound
// to `containerRef` — the editor container):
// - scope without base map → "create a base map" section, + the hint;
// - scope with a base map → the section for the plan formats (PDF, DXF,
//   scan…), and for an image a chooser: new base map, or IMAGE annotation on
//   the base map under the cursor (same result as the 2D image drop);
// - model file (.obj / .glb), with or without base map → always a chooser
//   (DialogObject3DDropChoice): 3D object or base map, and where it lands.
// Child of MainThreedEditor so the base maps query does not re-render the
// parent.
export default function ThreedBaseMapFileDrop({ containerRef }) {
  const dispatch = useDispatch();

  // strings

  const fetchFailedS =
    "Impossible de récupérer l'image depuis cette page (le site source bloque le téléchargement).";
  const noHostS = "Déposez l'image sur un fond de plan.";
  const unreadableS = "Impossible de lire l'image.";

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  // Last toolbar edits of the "Dessin" IMAGE draft (same as the 2D drop).
  const templatelessImageDraftProps = useSelector(
    (s) =>
      s.mapEditor.draftPropsByTemplateId?.[getTemplatelessDraftKey("IMAGE")]
  );
  // undefined while the query loads: no hint flash on scope open
  const { value: baseMaps } = useBaseMaps();
  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const createAnnotation = useCreateAnnotation();

  // state

  // { files, target } — image drop waiting for the user's choice. Local
  // state: File objects never go through redux.
  const [pendingImageDrop, setPendingImageDrop] = useState(null);
  const [isLocated, setIsLocated] = useState(false);
  // { files, allFiles, target } — model drop waiting for the user's choice.
  const [pendingModelDrop, setPendingModelDrop] = useState(null);

  // helpers

  const isLoaded = Boolean(scopeId) && Array.isArray(baseMaps);
  const hasBaseMap = isLoaded && baseMaps.length > 0;
  const hasNoBaseMap = isLoaded && baseMaps.length === 0;

  // Host of the dropped image: the base map under the cursor, else the
  // preferred one (selected in 3D / main), image centred on it.
  const dropTarget = pendingImageDrop?.target;
  const fallbackHost = baseMaps?.find((b) => b.id === preferredBaseMapId);
  const placement = dropTarget?.host
    ? dropTarget
    : fallbackHost
      ? { host: fallbackHost, xNorm: 0.5, yNorm: 0.5, offset: 0 }
      : null;
  const hostName =
    placement?.host?.name ??
    baseMaps?.find((b) => b.id === placement?.host?.id)?.name;

  // The full base map (geolocation + 3D placement) of the host.
  const hostBaseMap = placement?.host
    ? (baseMaps?.find((b) => b.id === placement.host.id) ?? placement.host)
    : null;

  // Geotagged photo shot on the host base map: announced in the chooser
  // (the image will land where it was taken, see handleAddImage).
  const pendingFiles = pendingImageDrop?.files;
  useEffect(() => {
    setIsLocated(false);
    if (!pendingFiles?.length || !hostBaseMap) return;
    let cancelled = false;
    (async () => {
      for (const file of pendingFiles) {
        const position = await getImageFileGpsPositionOnBaseMapService({
          file,
          baseMap: hostBaseMap,
        });
        if (cancelled) return;
        if (position) {
          setIsLocated(true);
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // hostBaseMap is re-created by the live queries: its id is enough here
  }, [pendingFiles, hostBaseMap?.id]);

  // handlers

  const handleImageDrop = useCallback(
    async ({ dropData, target }) => {
      const { files, failedUrls } = await resolveImageDropData(dropData);
      if (files.length === 0) {
        if (failedUrls.length > 0)
          dispatch(setToaster({ message: fetchFailedS, isError: true }));
        return;
      }
      setPendingImageDrop({ files, target });
    },
    [dispatch, fetchFailedS]
  );

  useBaseMapFileDropHandlers(containerRef, {
    enabled: isLoaded,
    hasBaseMap,
    onImageDrop: handleImageDrop,
    onModelDrop: setPendingModelDrop,
  });

  const handleModelDropClose = useCallback(() => setPendingModelDrop(null), []);

  function handleClose() {
    setPendingImageDrop(null);
  }

  function handleCreateBaseMap() {
    const files = pendingImageDrop?.files;
    setPendingImageDrop(null);
    if (!files?.length) return;
    setPendingBaseMapDropFiles(files);
    dispatch(setShowCreateBaseMapSection(true));
  }

  async function handleAddImage() {
    const files = pendingImageDrop?.files ?? [];
    setPendingImageDrop(null);

    const host = placement?.host;
    const baseMapMeterByPx = host?.getMeterByPx?.() ?? host?.meterByPx;
    const baseMapImageSize = host?.getImageSize?.() ?? host?.image?.imageSize;
    if (!host || !baseMapImageSize?.width || !baseMapImageSize?.height) {
      dispatch(setToaster({ message: noHostS, severity: "warning" }));
      return;
    }

    let lastCreatedId = null;
    let createdCount = 0;
    let failedCount = 0;
    for (let i = 0; i < files.length; i++) {
      let draft = null;
      try {
        draft = await getImageDropDraftFromFile(
          files[i],
          templatelessImageDraftProps
        );
      } catch (error) {
        console.error("[ThreedBaseMapFileDrop] unreadable image", error);
      }
      const size =
        draft &&
        getImageAnnotationSizeInBaseMapPx({
          image: draft.image,
          meterByPx: draft.meterByPx,
          baseMapMeterByPx,
          baseMapImageSize,
        });
      if (!size) {
        failedCount += 1;
        continue;
      }
      // The drop point is the CENTRE of the image, as in 2D — unless the
      // photo is geotagged (EXIF GPS) and was shot on the host base map: it
      // then lands where it was taken, on the base map plane.
      const wN = size.width / baseMapImageSize.width;
      const hN = size.height / baseMapImageSize.height;
      const gpsPosition = await getImageFileGpsPositionOnBaseMapService({
        file: files[i],
        baseMap: hostBaseMap ?? host,
      });
      const center = gpsPosition
        ? { x: gpsPosition.xNorm, y: gpsPosition.yNorm }
        : {
            x: placement.xNorm + i * CASCADE_STEP_NORM,
            y: placement.yNorm + i * CASCADE_STEP_NORM,
          };
      const id = nanoid();
      // useCreateAnnotation does not add the scope: templateless rows belong
      // to a scope + a base map. It returns null on failure.
      const created = await createAnnotation({
        ...draft,
        id,
        scopeId,
        baseMapId: host.id,
        bbox: {
          x: center.x - wN / 2,
          y: center.y - hN / 2,
          width: wN,
          height: hN,
        },
        ...(!gpsPosition && placement.offset > MIN_OFFSET_Z_M
          ? { offsetZ: placement.offset }
          : {}),
        ...(activeLayerId ? { layerId: activeLayerId } : {}),
      });
      if (created) {
        lastCreatedId = id;
        createdCount += 1;
      } else {
        failedCount += 1;
      }
    }

    if (failedCount > 0)
      dispatch(setToaster({ message: unreadableS, isError: true }));
    // Single image: select it right away, as the 2D drop does.
    if (createdCount === 1 && lastCreatedId) {
      dispatch(
        setSelectedItem({
          id: lastCreatedId,
          nodeId: lastCreatedId,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType: "IMAGE",
          listingId: null,
          annotationTemplateId: undefined,
          pointId: null,
          partId: null,
          partType: null,
        })
      );
    }
  }

  // render

  return (
    <>
      {hasNoBaseMap && <NoBaseMapHint />}
      <DialogImageDropChoice
        open={Boolean(pendingImageDrop)}
        onClose={handleClose}
        baseMapName={hostName}
        canAddImage={Boolean(placement)}
        isLocated={isLocated}
        onCreateBaseMap={handleCreateBaseMap}
        onAddImage={handleAddImage}
      />
      <DialogObject3DDropChoice
        drop={pendingModelDrop}
        baseMaps={baseMaps}
        preferredBaseMapId={preferredBaseMapId}
        onClose={handleModelDropClose}
      />
    </>
  );
}
