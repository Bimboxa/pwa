import { useEffect, useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";
import { AxesHelper } from "three";

import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBlocks from "../hooks/useBlocks";
import useBlocksBaseMaps from "../hooks/useBlocksBaseMaps";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";
import {
  getBlockLocalFrameHelperName,
  getBlockLocalFrameWorldPose,
} from "../utils/blockLocalFrameWorld";

// Length of the axes of a block's local frame (meters) — block-sized, the
// user frame helper of the scene is 5 m long.
const BLOCK_LOCAL_FRAME_SIZE_M = 1;

// In-scene helpers of the « Repère local » of the blocks (3D editor): while
// the main base map is a blocks base map, one coloured axes helper per block
// whose local frame lives on it (block.origin, utils/blockLocalFrame.js).
// Same look and conventions as the user frame helper of the scene (X red,
// Y green, Z blue, drawn over the geometry, origin snappable while shown).
// The helpers exist even while hidden (threedEditor.blockLocalFrame.visible)
// so the frame placement tool can pose them live (getAxesPlacementHelper).
// Renders nothing.
export default function ThreedBlockLocalFrames({ enabled }) {
  const dispatch = useDispatch();

  // data

  const visible = useSelector((s) => s.threedEditor.blockLocalFrame.visible);
  const mainBaseMap = useMainBaseMap();
  const blocks = useBlocks();
  const blocksBaseMaps = useBlocksBaseMaps();

  // helpers

  const mainBaseMapId = mainBaseMap?.isBlocksBaseMap ? mainBaseMap.id : null;

  const frames = useMemo(() => {
    if (!mainBaseMapId) return [];
    // the raw record: stable between two writes
    const baseMap = (blocksBaseMaps ?? []).find((b) => b.id === mainBaseMapId);
    if (!baseMap) return [];
    return (blocks ?? [])
      .filter((block) => block.origin?.baseMapId === mainBaseMapId)
      .map((block) => ({
        blockId: block.id,
        pose: getBlockLocalFrameWorldPose({ origin: block.origin, baseMap }),
      }))
      .filter((frame) => frame.pose);
  }, [mainBaseMapId, blocks, blocksBaseMaps]);

  // effects

  useEffect(() => {
    if (!enabled || frames.length === 0) return;
    const editor = getActiveThreedEditor();
    const scene = editor?.sceneManager?.scene;
    if (!scene) return;

    const helpers = frames.map(({ blockId, pose }) => {
      const helper = new AxesHelper(BLOCK_LOCAL_FRAME_SIZE_M);
      // AxesHelper is Y up: the frame Z axis is the scene's vertical
      helper.setColors(AXIS_COLORS.X, AXIS_COLORS.Z, AXIS_COLORS.Y);
      helper.material.depthTest = false;
      helper.material.depthWrite = false;
      helper.material.transparent = true;
      helper.renderOrder = 999;
      helper.name = getBlockLocalFrameHelperName(blockId);
      helper.userData.isGizmo = true;
      // its origin enters the vertex snap index while shown (useVertexSnap)
      helper.userData.isAxesFrame = true;
      helper.position.copy(pose.position);
      helper.rotation.y = pose.yawRad;
      helper.visible = visible;
      scene.add(helper);
      return helper;
    });
    editor.renderScene?.();
    dispatch(bumpSnapIndexEpoch());

    return () => {
      helpers.forEach((helper) => {
        scene.remove(helper);
        helper.geometry?.dispose?.();
        helper.material?.dispose?.();
      });
      editor.renderScene?.();
      dispatch(bumpSnapIndexEpoch());
    };
  }, [enabled, frames, visible, dispatch]);

  return null;
}
