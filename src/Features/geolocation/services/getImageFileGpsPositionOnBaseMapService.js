import db from "App/db/db";

import getLatLngPositionOnBaseMap from "../utils/getLatLngPositionOnBaseMap";
import readExifGpsFromBuffer, {
  EXIF_HEAD_BYTES,
} from "../utils/readExifGpsFromBuffer";

// Where a geotagged photo was taken ON a base map: { xNorm, yNorm }
// (normalized to the base map image), or null when the file carries no EXIF
// GPS position, the base map cannot be geolocated (neither by itself nor
// through the project geolocation), or the position falls outside the base
// map. Used by the image drops (2D and 3D) to place the image where it was
// shot instead of under the cursor. Never throws.
export default async function getImageFileGpsPositionOnBaseMapService({
  file,
  baseMap,
}) {
  try {
    if (!file || !baseMap) return null;
    // PNG: the eXIf chunk may follow the pixel data → whole file.
    const blob =
      file.type === "image/png" ? file : file.slice(0, EXIF_HEAD_BYTES);
    const latLng = readExifGpsFromBuffer(await blob.arrayBuffer());
    if (!latLng) return null;

    const project = baseMap.projectId
      ? await db.projects.get(baseMap.projectId)
      : null;
    const position = getLatLngPositionOnBaseMap(
      baseMap,
      latLng,
      project?.geolocation
    );
    return position?.isInside
      ? { xNorm: position.xNorm, yNorm: position.yNorm }
      : null;
  } catch (error) {
    console.warn("[getImageFileGpsPositionOnBaseMapService]", error);
    return null;
  }
}
