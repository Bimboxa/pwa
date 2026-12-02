import { nanoid } from "@reduxjs/toolkit";

import db, { withSystemWrite } from "App/db/db";

import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setHiddenVersionIds } from "Features/baseMapEditor/baseMapEditorSlice";
import { notifyLocalChange } from "Features/remoteScopeConfigurations/services/localChangeTracker";

import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";
import getExtractedBaseMapPlacement from "Features/baseMaps/utils/getExtractedBaseMapPlacement";
import { IDENTITY_SIMILARITY } from "Features/baseMaps/utils/getBaseMapMergeTransform";

// A version taken OUT of its base map becomes a base map of its own, standing
// at the same place in space:
//
// - its reference frame is the version image (identity transform);
// - `meterByPx`, `position` and `angleDeg` are derived from the version
//   transform inside the frame of the base map it leaves (see
//   getExtractedBaseMapPlacement);
// - the image file is kept as it is;
// - the annotations stay on the base map it leaves.

export async function getExtractBaseMapVersionPreview({
  baseMapId,
  versionId,
}) {
  const baseMap = await db.baseMaps.get(baseMapId);
  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  ).filter((v) => !v.deletedAt);
  const version = versions.find((v) => v.id === versionId);
  if (!baseMap || !version) return { reason: "Version introuvable." };
  if (versions.length < 2) {
    return {
      reason: "Un fond de plan doit conserver au moins une version.",
    };
  }
  if (!version.image?.imageSize?.width) {
    return { reason: "Taille de l'image de la version inconnue." };
  }
  const baseMapSize = getBaseMapImageSizeFromRecord(baseMap, versions);
  return {
    reason: null,
    baseMap,
    versions,
    version,
    placement: getExtractedBaseMapPlacement({ baseMap, baseMapSize, version }),
  };
}

export default async function extractBaseMapVersionService({
  baseMapId,
  versionId,
  name,
  listingId,
  sortIndex,
  dispatch,
}) {
  const preview = await getExtractBaseMapVersionPreview({
    baseMapId,
    versionId,
  });
  if (preview.reason) throw new Error(preview.reason);
  const { baseMap, versions, version, placement } = preview;

  const targetListingId = listingId ?? baseMap.listingId;
  const newBaseMapId = nanoid();
  const imageSize = version.image.imageSize;
  const fileName = version.image.fileName;
  const remaining = versions
    .filter((v) => v.id !== version.id)
    .sort((a, b) =>
      (a.fractionalIndex || "") < (b.fractionalIndex || "") ? -1 : 1
    );
  const nextActive =
    remaining.find((v) => v.isActive) ??
    (version.isActive ? remaining[0] : null);

  const record = {
    id: newBaseMapId,
    projectId: baseMap.projectId,
    listingId: targetListingId,
    name:
      (typeof name === "string" && name.trim()) ||
      version.label ||
      baseMap.name,
    ...(sortIndex ? { sortIndex } : {}),
    image: version.image,
    refWidth: imageSize.width,
    refHeight: imageSize.height,
    orientation: placement.orientation,
    angleDeg: placement.angleDeg,
    position: placement.position,
    ...(placement.meterByPx ? { meterByPx: placement.meterByPx } : {}),
    ...(baseMap.latLng ? { latLng: baseMap.latLng } : {}),
    ...(Number.isFinite(baseMap.opacity) ? { opacity: baseMap.opacity } : {}),
    ...(baseMap.grayScale != null ? { grayScale: baseMap.grayScale } : {}),
    // PDF provenance follows the version rendered from the PDF.
    ...(baseMap.createdFrom?.versionId === version.id
      ? { createdFrom: baseMap.createdFrom }
      : {}),
  };

  // The base map it leaves: its legacy `image` field must not keep pointing
  // at the file that moved.
  const baseMapChanges = {};
  if (fileName && baseMap.image?.fileName === fileName) {
    const fallback =
      nextActive ?? remaining.find((v) => v.isActive) ?? remaining[0];
    if (fallback?.image) baseMapChanges.image = fallback.image;
  }
  const fileStillUsed = remaining.some((v) => v.image?.fileName === fileName);

  await db.transaction(
    "rw",
    [db.files, db.baseMaps, db.baseMapVersions],
    async () => {
      await db.baseMaps.add(record);
      await withSystemWrite(async () => {
        await db.baseMapVersions.update(version.id, {
          baseMapId: newBaseMapId,
          listingId: targetListingId,
          transform: { ...IDENTITY_SIMILARITY },
          isActive: true,
          fractionalIndex: "a0",
        });
        if (nextActive && !nextActive.isActive) {
          await db.baseMapVersions.update(nextActive.id, { isActive: true });
        }
        if (Object.keys(baseMapChanges).length > 0) {
          await db.baseMaps.update(baseMap.id, baseMapChanges);
        }
        if (fileName && !fileStillUsed) {
          await db.files
            .where("fileName")
            .equals(fileName)
            .modify({ entityId: newBaseMapId, listingId: targetListingId });
        }
      });
    }
  );

  notifyLocalChange();

  if (version.isActive && nextActive) {
    dispatch?.(
      setHiddenVersionIds(
        remaining.map((v) => v.id).filter((id) => id !== nextActive.id)
      )
    );
  }
  dispatch?.(triggerEntitiesTableUpdate("baseMaps"));
  dispatch?.(triggerBaseMapsUpdate());

  return { baseMapId: newBaseMapId, placement };
}
