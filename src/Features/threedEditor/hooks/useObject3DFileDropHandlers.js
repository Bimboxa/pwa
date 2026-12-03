import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { nanoid } from "@reduxjs/toolkit";

import { setToaster } from "Features/layout/layoutSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";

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
import getObject3DDropDraftFromFile from "Features/object3D/utils/getObject3DDropDraftFromFile";
import getSelectScopeRequiredMessage from "Features/scopes/utils/getSelectScopeRequiredMessage";

import { getActiveThreedEditor } from "../services/threedEditorRegistry";
import createObject3DPlacementTargetResolver, {
  getObject3DPlacementLocalPose,
} from "../utils/resolveObject3DPlacementTarget";

// Same fallback as getObject3DAnnotationRectanglePointsFromOnePoint (meters).
const FALLBACK_FOOTPRINT_M = 0.5;
// Heights below this (meters) are treated as "on the baseMap plane".
const MIN_OFFSET_Z_M = 0.005;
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

// Model files (.obj / .glb) dropped from the OS on the 3D editor: a templateless
// OBJECT_3D annotation lands on the horizontal plane under the cursor (base
// map plane or horizontal face — same resolution as the library placement).
//
// The browser hides the file until the drop, so the dragover preview is a
// placeholder: a 1 m box following the landing spot. Fully imperative.
export default function useObject3DFileDropHandlers(containerRef) {
  const dispatch = useDispatch();
  const appConfig = useAppConfig();

  // data

  const createAnnotation = useCreateAnnotation();

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

  // values read inside the DOM listeners (attached once)
  const latestRef = useRef({});
  useEffect(() => {
    latestRef.current = {
      createAnnotation,
      selectedScopeId,
      activeLayerId,
      appConfig,
    };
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

    const onDrop = async (e) => {
      if (!isModelFileDrag(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      hideGhost();

      // Everything read from the event happens before the first await.
      const { files, rejectedCount } = getModelFilesFromDataTransfer(
        e.dataTransfer
      );
      const target = resolveTarget(e);

      const { createAnnotation, selectedScopeId, activeLayerId, appConfig } =
        latestRef.current;

      if (files.length === 0) {
        if (rejectedCount > 0) {
          dispatch(
            setToaster({
              message:
                "Format non pris en charge : déposez un fichier .obj ou .glb.",
              severity: "warning",
            })
          );
        }
        return;
      }
      if (!selectedScopeId) {
        dispatch(
          setToaster({
            message: getSelectScopeRequiredMessage(appConfig),
            isError: true,
          })
        );
        return;
      }
      const host = target?.host;
      const meterByPx = host?.getMeterByPx?.() ?? host?.meterByPx;
      const imageSize = host?.getImageSize?.() ?? host?.image?.imageSize;
      if (!host || !meterByPx || !imageSize?.width || !imageSize?.height) {
        dispatch(
          setToaster({
            message:
              "Déposez l'objet 3D sur un fond de plan horizontal avec une échelle.",
            severity: "warning",
          })
        );
        return;
      }

      let lastCreatedId = null;
      let createdCount = 0;
      let failedCount = 0;
      for (const file of files) {
        let draft = null;
        try {
          draft = await getObject3DDropDraftFromFile(file);
        } catch (error) {
          console.error(
            "[useObject3DFileDropHandlers] unreadable model file",
            error
          );
        }
        if (!draft) {
          failedCount += 1;
          continue;
        }
        const wN =
          (draft.object3D.bbox?.width || FALLBACK_FOOTPRINT_M) /
          meterByPx /
          imageSize.width;
        const hN =
          (draft.object3D.bbox?.depth || FALLBACK_FOOTPRINT_M) /
          meterByPx /
          imageSize.height;
        const id = nanoid();
        // useCreateAnnotation does not add the scope: templateless rows
        // belong to a scope + a base map (same as useCommitBlockInstance).
        // It swallows its errors and returns null on failure.
        const created = await createAnnotation({
          ...draft,
          id,
          scopeId: selectedScopeId,
          baseMapId: host.id,
          bbox: {
            x: target.xNorm - wN / 2,
            y: target.yNorm - hN / 2,
            width: wN,
            height: hN,
          },
          ...(target.offset > MIN_OFFSET_Z_M ? { offsetZ: target.offset } : {}),
          ...(activeLayerId ? { layerId: activeLayerId } : {}),
        });
        if (created) {
          lastCreatedId = id;
          createdCount += 1;
        } else {
          failedCount += 1;
        }
      }

      if (failedCount > 0) {
        dispatch(
          setToaster({
            message: "Impossible de lire le fichier 3D.",
            isError: true,
          })
        );
      }
      if (createdCount === 1 && lastCreatedId) {
        dispatch(
          setSelectedItem({
            id: lastCreatedId,
            nodeId: lastCreatedId,
            type: "NODE",
            nodeType: "ANNOTATION",
            annotationType: "OBJECT_3D",
            listingId: null,
            annotationTemplateId: undefined,
            pointId: null,
            partId: null,
            partType: null,
          })
        );
      }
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
