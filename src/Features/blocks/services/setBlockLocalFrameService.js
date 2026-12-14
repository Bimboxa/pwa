import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";

import {
  getBlockOriginRotationDeg,
  getInstancePoseAfterFrameChange,
} from "../utils/blockLocalFrame";

const EPSILON = 1e-9;

async function readBaseMapFrame(baseMapId) {
  const record = baseMapId ? await db.baseMaps.get(baseMapId) : null;
  if (!record || record.deletedAt) return null;
  const versions = await db.baseMapVersions
    .where("baseMapId")
    .equals(baseMapId)
    .toArray();
  const imageSize = getBaseMapImageSizeFromRecord(record, versions);
  if (!imageSize?.width || !imageSize?.height) return null;
  return { record, imageSize, meterByPx: Number(record.meterByPx) || 0 };
}

// Writes the local frame of a block (« Repère local »):
// `origin = {baseMapId, x, y, z, rotation}` (utils/blockLocalFrame.js).
//
// The instances already placed are NOT moved on screen: each one stores its
// anchor = where the frame origin lands, so its anchor / rotation / altitude
// are rewritten to follow the frame (the block stays where it was drawn).
// Only the instances placed afterwards land differently under the cursor.
// Skipped when the frame changes of origin base map (no common frame).
//
// One transaction, one undo step. Returns {ok, instancesCount}.
export default async function setBlockLocalFrameService({ blockId, origin }) {
  if (
    !blockId ||
    !origin?.baseMapId ||
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.y)
  )
    return { ok: false, instancesCount: 0 };

  const block = await db.blocks.get(blockId);
  if (!block || block.deletedAt) return { ok: false, instancesCount: 0 };

  const next = {
    baseMapId: origin.baseMapId,
    x: origin.x,
    y: origin.y,
    z: Number(origin.z) || 0,
    rotation: getBlockOriginRotationDeg(origin),
  };
  const previous = block.origin;

  // --- instances to keep in place ---

  const updates = [];
  if (previous && previous.baseMapId === next.baseMapId) {
    const blocksBaseMap = await readBaseMapFrame(next.baseMapId);
    const toPx = (o) => ({
      x: o.x * blocksBaseMap.imageSize.width,
      y: o.y * blocksBaseMap.imageSize.height,
    });
    const instances =
      blocksBaseMap?.meterByPx > 0
        ? (
            await db.annotations
              .where("instanceOfBlockId")
              .equals(blockId)
              .toArray()
          ).filter((a) => !a.deletedAt)
        : [];
    const hostById = new Map();
    for (const instance of instances) {
      if (!hostById.has(instance.baseMapId))
        hostById.set(
          instance.baseMapId,
          await readBaseMapFrame(instance.baseMapId)
        );
      const host = hostById.get(instance.baseMapId);
      const bbox = instance.bbox;
      if (
        !(host?.meterByPx > 0) ||
        !Number.isFinite(bbox?.x) ||
        !Number.isFinite(bbox?.y)
      )
        continue;
      const anchorPx = {
        x: (bbox.x + (Number(bbox.width) || 0) / 2) * host.imageSize.width,
        y: (bbox.y + (Number(bbox.height) || 0) / 2) * host.imageSize.height,
      };
      const pose = getInstancePoseAfterFrameChange({
        instance: {
          anchorPx,
          rotation: instance.rotation,
          offsetZ: instance.offsetZ,
        },
        previous: {
          originPx: toPx(previous),
          rotationDeg: getBlockOriginRotationDeg(previous),
          z: previous.z,
        },
        next: { originPx: toPx(next), rotationDeg: next.rotation, z: next.z },
        blockMeterByPx: blocksBaseMap.meterByPx,
        hostMeterByPx: host.meterByPx,
      });
      updates.push({
        key: instance.id,
        changes: {
          bbox: {
            x: pose.anchorPx.x / host.imageSize.width,
            y: pose.anchorPx.y / host.imageSize.height,
            width: 0,
            height: 0,
          },
          rotation: pose.rotation,
          ...(Math.abs(pose.offsetZ) > EPSILON || instance.offsetZ != null
            ? { offsetZ: pose.offsetZ }
            : {}),
        },
      });
    }
  }

  // --- write ---

  await withUndoGroup(() =>
    db.transaction("rw", [db.blocks, db.annotations], async () => {
      await db.blocks.update(blockId, { origin: next });
      if (updates.length > 0) await db.annotations.bulkUpdate(updates);
    })
  );

  return { ok: true, instancesCount: updates.length };
}
