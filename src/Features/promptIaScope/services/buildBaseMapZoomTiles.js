import { getBaseMapBlob } from "Features/assistantRelay/services/buildBaseMapSnapshotImage";

import getPromptIaZoomTiles, {
  getZoomTileFrame,
} from "../utils/getPromptIaZoomTiles";

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))),
      "image/png"
    );
  });
}

/**
 * Zoom tiles of a base map, as PNG blobs, cut in its REFERENCE FRAME with the
 * placement of the active version — same picture as buildBaseMapSnapshotBlob,
 * so a tile frame is a frame of the overview.
 *
 * @param {Object} params
 * @param {Object} params.baseMap - BaseMap instance
 * @returns {Promise<Array<{key: string, row: number, col: number, blob: Blob,
 *   width: number, height: number, frame: {x0, y0, x1, y1}}>>} empty when the
 *   base map fits one tile
 */
export default async function buildBaseMapZoomTiles({ baseMap }) {
  const bitmap = await createImageBitmap(await getBaseMapBlob(baseMap));
  try {
    const ref = baseMap?.getImageSize?.();
    const size = {
      width: ref?.width > 0 ? ref.width : bitmap.width,
      height: ref?.height > 0 ? ref.height : bitmap.height,
    };
    const t = baseMap?.getActiveVersionTransform?.() ?? {};

    const tiles = [];
    for (const tile of getPromptIaZoomTiles(size)) {
      const canvas = document.createElement("canvas");
      canvas.width = tile.out.width;
      canvas.height = tile.out.height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // reference px → tile px, then the version placement (SVG order)
      ctx.scale(
        tile.out.width / tile.px.width,
        tile.out.height / tile.px.height
      );
      ctx.translate(-tile.px.x, -tile.px.y);
      ctx.translate(t.x ?? 0, t.y ?? 0);
      ctx.scale(t.scale ?? 1, t.scale ?? 1);
      ctx.rotate(((t.rotation ?? 0) * Math.PI) / 180);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0);
      tiles.push({
        key: tile.key,
        row: tile.row,
        col: tile.col,
        blob: await canvasToPngBlob(canvas),
        width: tile.out.width,
        height: tile.out.height,
        frame: getZoomTileFrame(tile, size),
      });
      // release the backing store before the next tile
      canvas.width = 0;
      canvas.height = 0;
    }
    return tiles;
  } finally {
    bitmap.close?.();
  }
}
