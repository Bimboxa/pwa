import db from "App/db/db";

import { getBlockOriginRotationDeg } from "../utils/blockLocalFrame";
import { getBlockOriginFromWorld } from "../utils/blockLocalFrameWorld";
import setBlockLocalFrameService from "./setBlockLocalFrameService";

// Commit of the 2-click placement of a block's local frame in the 3D editor
// (« Déplacer le repère local »): `originWorld` = the new frame origin,
// `targetWorld` = a point in the direction of its X axis (world Three.js
// points). The frame stays on the origin blocks base map of the block.
// Returns {ok, instancesCount}.
export default async function placeBlockLocalFrameService({
  blockId,
  originWorld,
  targetWorld,
}) {
  const fail = { ok: false, instancesCount: 0 };
  const block = blockId ? await db.blocks.get(blockId) : null;
  if (!block || block.deletedAt || !block.origin?.baseMapId) return fail;
  const baseMap = await db.baseMaps.get(block.origin.baseMapId);
  if (!baseMap || baseMap.deletedAt) return fail;

  const origin = getBlockOriginFromWorld({
    baseMap,
    originWorld,
    targetWorld,
    fallbackRotationDeg: getBlockOriginRotationDeg(block.origin),
  });
  if (!origin) return fail;
  return setBlockLocalFrameService({ blockId, origin });
}
