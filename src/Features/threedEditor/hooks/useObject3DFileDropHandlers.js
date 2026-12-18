import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
} from "three";

import { dataTransferMayHoldImage } from "Features/imageAnnotations/utils/getImageFilesFromDataTransfer";
import dataTransferMayHoldModelFile, {
  getModelFilesFromDataTransfer,
} from "Features/object3D/utils/dataTransferMayHoldModelFile";
import getSelectScopeRequiredMessage from "Features/scopes/utils/getSelectScopeRequiredMessage";

import { getActiveThreedEditor } from "../services/threedEditorRegistry";
import createObject3DPlacementTargetResolver, {
  getObject3DPlacementLocalPose,
} from "../utils/resolveObject3DPlacementTarget";

// Placeholder box edge (meters): the dragged file is unreadable until drop.
const GHOST_SIZE_M = 1;
// Same fluo green as the placement footprint (object3DPlacementController).
const GHOST_COLOR = 0x00ff00;

function createGhost() {
  const geometry = new BoxGeometry(GHOST_SIZE_M, GHOST_SIZE_M, GHOST_SIZE_M);
  const fill = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: GHOST_COLOR,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
    })
  );
  const edges = new LineSegments(
    new EdgesGeometry(geometry),
    new LineBasicMaterial({ color: GHOST_COLOR })
  );
  const group = new Group();
  group.userData.isPlacementPreview = true;
  group.add(fill);
  group.add(edges);
  // base-map-local frame: Z = plane normal → the box sits on the plane
  fill.position.z = GHOST_SIZE_M / 2;
  edges.position.z = GHOST_SIZE_M / 2;
  // never catch the picking rays
  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

function disposeGhost(group) {
  group.parent?.remove(group);
  group.traverse((obj) => {
    obj.geometry?.dispose?.();
    obj.material?.dispose?.();
  });
}

// Model files (.obj / .glb) dragged from the OS over the 3D editor: preview
// of the landing spot on the horizontal plane under the cursor (base map
// plane or horizontal face — same resolution as the library placement). The
// drop itself is handled by useBaseMapFileDropHandlers + DialogObject3DDropChoice.
//
// The browser hides the file until the drop, so the dragover preview is a
// placeholder: a 1 m box following the landing spot. Fully imperative.
export default function useObject3DFileDropHandlers(containerRef) {
  const dispatch = useDispatch();
  const appConfig = useAppConfig();

  // data

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);

  // values read inside the DOM listeners (attached once)
  const latestRef = useRef({});
  useEffect(() => {
    latestRef.current = { selectedScopeId, appConfig };
  });

  // effect

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let ghost = null;
    let rafId = null;
    let lastEvent = null;

    const getSceneContext = () => {
      const editor = getActiveThreedEditor();
      const sceneManager = editor?.sceneManager;
      const dom = sceneManager?.renderer?.domElement;
      if (!sceneManager || !dom) return null;
      return { editor, sceneManager, dom };
    };

    const resolveTarget = (e) => {
      const ctx = getSceneContext();
      if (!ctx) return null;
      const resolve = createObject3DPlacementTargetResolver(ctx);
      return resolve(e);
    };

    const hideGhost = () => {
      lastEvent = null;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      if (!ghost) return;
      disposeGhost(ghost);
      ghost = null;
      getActiveThreedEditor()?.renderScene?.();
    };

    const updateGhost = () => {
      rafId = null;
      const e = lastEvent;
      lastEvent = null;
      const ctx = getSceneContext();
      if (!e || !ctx) return;
      const target = resolveTarget(e);
      const pose =
        target &&
        getObject3DPlacementLocalPose(target, ctx.sceneManager.imagesManager);
      if (!pose) {
        if (ghost) ghost.visible = false;
      } else {
        if (!ghost) ghost = createGhost();
        if (ghost.parent !== pose.group) pose.group.add(ghost);
        ghost.position.set(pose.x, pose.y, pose.z);
        ghost.visible = true;
      }
      ctx.editor.renderScene?.();
    };

    const isModelFileDrag = (dataTransfer) =>
      !dataTransferMayHoldImage(dataTransfer) &&
      dataTransferMayHoldModelFile(dataTransfer);

    const onDragOver = (e) => {
      if (!isModelFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      lastEvent = { clientX: e.clientX, clientY: e.clientY };
      if (!rafId) rafId = requestAnimationFrame(updateGhost);
    };

    const onDragLeave = (e) => {
      // dragleave also fires when crossing a child: only a real exit hides.
      if (container.contains(e.relatedTarget)) return;
      hideGhost();
    };

    const onDrop = (e) => {
      if (!isModelFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      hideGhost();

      // The model itself is taken by useBaseMapFileDropHandlers (capture
      // phase), which opens the "3D object or base map" dialog. Left here:
      // the ghost, and the drop on an editor without a selected scope.
      const { files } = getModelFilesFromDataTransfer(e.dataTransfer);
      const { selectedScopeId, appConfig } = latestRef.current;
      if (files.length === 0 || selectedScopeId) return;
      dispatch(
        setToaster({
          message: getSelectScopeRequiredMessage(appConfig),
          isError: true,
        })
      );
    };

    container.addEventListener("dragover", onDragOver);
    container.addEventListener("dragleave", onDragLeave);
    container.addEventListener("drop", onDrop);

    return () => {
      container.removeEventListener("dragover", onDragOver);
      container.removeEventListener("dragleave", onDragLeave);
      container.removeEventListener("drop", onDrop);
      hideGhost();
    };
  }, [containerRef, dispatch]);
}
