// Zoom tiles of a base map for the « Prompt IA » zip: a grid of overlapping
// crops at (close to) full resolution. A chat model sees a whole plan scaled
// down to its input size; a tile small enough is seen pixel for pixel, so the
// vertices read on it are accurate.
//
// Pure: no import, so it runs under `node --test`.

// Long edge a vision model reads without scaling the picture down.
export const ZOOM_TILE_EDGE = 1500;
export const ZOOM_MAX_PER_AXIS = 4;
// Share of a grid cell added around it, so a vertex on a frontier is whole in
// at least one tile.
export const ZOOM_OVERLAP = 0.1;

/**
 * @param {Object} params
 * @param {number} params.width - reference frame of the base map, in px
 * @param {number} params.height
 * @returns {Array<{key: string, row: number, col: number, px: {x: number,
 *   y: number, width: number, height: number}, out: {width: number, height:
 *   number}}>} tiles in reading order, rows and columns counted from 1; `px`
 *   in reference px, `out` = size of the picture. Empty when the base map
 *   already fits one tile.
 */
export default function getPromptIaZoomTiles({ width, height }) {
  if (!(width > 0) || !(height > 0)) return [];
  const cols = Math.min(ZOOM_MAX_PER_AXIS, Math.ceil(width / ZOOM_TILE_EDGE));
  const rows = Math.min(ZOOM_MAX_PER_AXIS, Math.ceil(height / ZOOM_TILE_EDGE));
  if (cols * rows <= 1) return [];

  const cellW = width / cols;
  const cellH = height / rows;
  const marginX = cols > 1 ? (cellW * ZOOM_OVERLAP) / 2 : 0;
  const marginY = rows > 1 ? (cellH * ZOOM_OVERLAP) / 2 : 0;

  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // whole reference px: the frame given to the model is exact
      const x0 = Math.max(0, Math.floor(col * cellW - marginX));
      const y0 = Math.max(0, Math.floor(row * cellH - marginY));
      const x1 = Math.min(width, Math.ceil((col + 1) * cellW + marginX));
      const y1 = Math.min(height, Math.ceil((row + 1) * cellH + marginY));
      const w = x1 - x0;
      const h = y1 - y0;
      const k = Math.min(1, ZOOM_TILE_EDGE / Math.max(w, h));
      tiles.push({
        key: `L${row + 1}C${col + 1}`,
        row: row + 1,
        col: col + 1,
        px: { x: x0, y: y0, width: w, height: h },
        out: {
          width: Math.max(1, Math.round(w * k)),
          height: Math.max(1, Math.round(h * k)),
        },
      });
    }
  }
  return tiles;
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;

/**
 * Frame of a tile in the normalized [0, 1] space of the base map.
 *
 * @returns {{x0: number, y0: number, x1: number, y1: number}}
 */
export function getZoomTileFrame(tile, { width, height }) {
  return {
    x0: round6(tile.px.x / width),
    y0: round6(tile.px.y / height),
    x1: round6((tile.px.x + tile.px.width) / width),
    y1: round6((tile.px.y + tile.px.height) / height),
  };
}
