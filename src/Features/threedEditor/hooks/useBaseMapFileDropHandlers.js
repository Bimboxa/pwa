import { useEffect, useRef } from "react";

import { useDispatch } from "react-redux";

import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";

import { setPendingBaseMapDropFiles } from "Features/mapEditor/services/pendingBaseMapDropFiles";
import {
  collectImageDropData,
  dataTransferMayHoldImage,
} from "Features/imageAnnotations/utils/getImageFilesFromDataTransfer";
import { getModelFilesFromDataTransfer } from "Features/object3D/utils/dataTransferMayHoldModelFile";

import { getActiveThreedEditor } from "../services/threedEditorRegistry";
import createObject3DPlacementTargetResolver from "../utils/resolveObject3DPlacementTarget";

const isFileDrag = (dataTransfer) =>
  Array.from(dataTransfer?.types ?? []).includes("Files");

// Landing spot under the cursor ({ host, xNorm, yNorm, offset } | null), same
// resolution as the model file drop. Read from the live event.
function resolveDropTarget(e) {
  const sceneManager = getActiveThreedEditor()?.sceneManager;
  const dom = sceneManager?.renderer?.domElement;
  if (!sceneManager || !dom) return null;
  return createObject3DPlacementTargetResolver({ sceneManager, dom })(e);
}

// Files dropped from the OS on the 3D editor, routed to the base map flows.
// Capture-phase listeners, so they run before the model-file drop of
// useObject3DFileDropHandlers (bubble phase).
//
// - Scope with NO base map (`hasBaseMap` false): nothing can be drawn or
//   placed yet, so every file drop — plan image, PDF, DXF, 3D scene — opens
//   the "create a base map" section, which takes the files and opens the
//   creation dialog of their format (pendingBaseMapDropFiles →
//   SectionCreateBaseMapFullscreen).
// - .obj / .glb, with or without base map → `onModelDrop({ files, allFiles,
//   target })`: the caller always asks "3D object or base map". The event
//   keeps bubbling so useObject3DFileDropHandlers removes its dragover ghost.
// - Scope WITH a base map:
//   - image (file, or image dragged from a web page) → `onImageDrop({
//     dropData, target })`: the caller asks "new base map or add the image";
//   - any other file (PDF, DXF, scan…) → the "create a base map" section, as
//     above. The event keeps bubbling so the model-file drop removes its
//     dragover ghost.
export default function useBaseMapFileDropHandlers(
  containerRef,
  { enabled, hasBaseMap, onImageDrop, onModelDrop }
) {
  const dispatch = useDispatch();

  // values read inside the DOM listeners
  const latestRef = useRef({});
  useEffect(() => {
    latestRef.current = { hasBaseMap, onImageDrop, onModelDrop };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    const openCreateSection = (files) => {
      setPendingBaseMapDropFiles(files);
      dispatch(setShowCreateBaseMapSection(true));
    };

    const onDragOver = (e) => {
      const { hasBaseMap } = latestRef.current;
      if (!hasBaseMap) {
        if (!isFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        e.dataTransfer.dropEffect = "copy";
        return;
      }
      // Non-image files: the model-file drop already accepts the drag (and
      // shows its ghost) — the real format is only known at drop time.
      if (!dataTransferMayHoldImage(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    };

    const onDrop = (e) => {
      const { hasBaseMap, onImageDrop, onModelDrop } = latestRef.current;
      // Everything is read from the event synchronously: the DataTransfer
      // payload is cleared once the handler returns.
      const files = Array.from(e.dataTransfer?.files ?? []);
      const modelFiles = getModelFilesFromDataTransfer(e.dataTransfer).files;

      if (!hasBaseMap) {
        if (!isFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (modelFiles.length > 0)
          onModelDrop?.({ files: modelFiles, allFiles: files, target: null });
        else if (files.length > 0) openCreateSection(files);
        return;
      }

      // .obj / .glb → the caller asks what to do with the model
      if (modelFiles.length > 0) {
        e.preventDefault();
        onModelDrop?.({
          files: modelFiles,
          allFiles: files,
          target: resolveDropTarget(e),
        });
        return;
      }

      const dropData = collectImageDropData(e.dataTransfer);
      if (dropData.files.length > 0 || dropData.urls.length > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onImageDrop?.({ dropData, target: resolveDropTarget(e) });
        return;
      }

      if (files.length === 0) return;
      e.preventDefault();
      openCreateSection(files);
    };

    container.addEventListener("dragover", onDragOver, true);
    container.addEventListener("drop", onDrop, true);
    return () => {
      container.removeEventListener("dragover", onDragOver, true);
      container.removeEventListener("drop", onDrop, true);
    };
  }, [containerRef, enabled, dispatch]);
}
