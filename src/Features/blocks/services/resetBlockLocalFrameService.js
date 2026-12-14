import db from "App/db/db";

import collectReferencedPointIds from "Features/annotations/utils/collectReferencedPointIds";

import getNormalizedPointsCenter from "../utils/getNormalizedPointsCenter";
import { isBlockInstanceAnnotation } from "../utils/blockTypes";
import setBlockLocalFrameService from "./setBlockLocalFrameService";

// Default local frame of a block (« Initialiser le repère local »): laid on
// the bounding box of its members — at the center of the box of the members
// drawn on the origin blocks base map, in the plane of that base map
// (z = 0), its axes along the sides of the box (no rotation). The same frame
// a block gets when its first member is linked (setAnnotationsBlockService).
// Returns {ok, instancesCount}.
export default async function resetBlockLocalFrameService(blockId) {
  const fail = { ok: false, instancesCount: 0 };
  const block = blockId ? await db.blocks.get(blockId) : null;
  if (!block || block.deletedAt) return fail;

  const members = (
    await db.annotations.where("blockId").equals(blockId).toArray()
  ).filter((a) => !a.deletedAt && !isBlockInstanceAnnotation(a));
  const originBaseMapId = block.origin?.baseMapId ?? members[0]?.baseMapId;
  if (!originBaseMapId) return fail;

  const pointIds = collectReferencedPointIds(
    members.filter((a) => a.baseMapId === originBaseMapId)
  );
  const points = (await db.points.bulkGet([...pointIds])).filter(
    (p) => p && !p.deletedAt
  );
  // bbox-shaped members (rectangle, image…) carry no point
  members
    .filter((a) => a.baseMapId === originBaseMapId)
    .forEach(({ bbox }) => {
      if (!Number.isFinite(bbox?.x) || !Number.isFinite(bbox?.y)) return;
      points.push({ x: bbox.x, y: bbox.y });
      points.push({
        x: bbox.x + (Number(bbox.width) || 0),
        y: bbox.y + (Number(bbox.height) || 0),
      });
    });
  const center = getNormalizedPointsCenter(points);
  if (!center) return fail;

  return setBlockLocalFrameService({
    blockId,
    origin: {
      baseMapId: originBaseMapId,
      x: center.x,
      y: center.y,
      z: 0,
      rotation: 0,
    },
  });
}
