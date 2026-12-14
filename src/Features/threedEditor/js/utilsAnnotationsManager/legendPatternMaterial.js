import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";

import getLegendPatternLines from "Features/legend/utils/getLegendPatternLines";
import applyWorldBoxUVs from "Features/photorealRender/utils/applyWorldBoxUVs";

// 3D rendering of the legend textures (Features/legend): an annotation drawn
// with the legend style of the business objects it feeds (`annotation._legend`
// = blendLegendLayers result, set by applyBusinessObjectLegend) gets a tiling
// canvas texture — background = the mixed color (plain when one of the styles
// is a plain fill, a light tint otherwise), then every texture of the blend
// drawn on top of each other in its own color.
//
// The texture maps through world-scale box UVs (applyWorldBoxUVs, UVs in
// meters — same recipe as the textured material3d presets), so the hatches
// keep the same size on every face whatever the mesh.

// One tile of the texture covers this many meters.
const TILE_SIZE_M = 0.2;
const TILE_PX = 128;
const LINE_WIDTH_PX = 10;
// Share of the mixed color in the background when no style is a plain fill.
const TINT_ALPHA = 0.18;

// blend.key -> CanvasTexture, kept for the app session (a handful of small
// canvases: one per distinct superposition of styles).
const cache = new Map();

// Opacity of a plain fill in an overlay tile: what is under stays readable.
const OVERLAY_SOLID_ALPHA = 0.7;

// isOverlay: tile of a face overlay — no white ground, so the style of the
// host under it (its own legend texture) shows through: the two superpose.
function drawTile(blend, isOverlay = false) {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_PX;
  canvas.height = TILE_PX;
  const ctx = canvas.getContext("2d");

  if (!isOverlay) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, TILE_PX, TILE_PX);
  }
  ctx.globalAlpha = blend.hasSolid
    ? isOverlay
      ? OVERLAY_SOLID_ALPHA
      : 1
    : TINT_ALPHA;
  ctx.fillStyle = blend.color;
  ctx.fillRect(0, 0, TILE_PX, TILE_PX);
  ctx.globalAlpha = 1;

  ctx.lineWidth = LINE_WIDTH_PX;
  ctx.lineCap = "butt";
  blend.patterns.forEach((pattern) => {
    const lines = getLegendPatternLines(pattern.fillType);
    if (!lines) return;
    ctx.strokeStyle = pattern.color;
    ctx.beginPath();
    lines.forEach(([x1, y1, x2, y2]) => {
      ctx.moveTo(x1 * TILE_PX, y1 * TILE_PX);
      ctx.lineTo(x2 * TILE_PX, y2 * TILE_PX);
    });
    ctx.stroke();
  });
  return canvas;
}

function getLegendPatternTexture(blend, isOverlay = false) {
  const key = isOverlay ? `overlay|${blend.key}` : blend.key;
  let texture = cache.get(key);
  if (!texture) {
    texture = new CanvasTexture(drawTile(blend, isOverlay));
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(1 / TILE_SIZE_M, 1 / TILE_SIZE_M);
    texture.anisotropy = 4;
    cache.set(key, texture);
  }
  return texture;
}

// Turns a freshly made annotation material into its legend-textured version
// (in place). No-op without textures: a plain legend color is already the
// material's color. The flag is deep-copied by material.clone(), so clones
// qualify for the UV pass too.
export function applyLegendPatternToMaterial(material, blend) {
  if (!material || !blend?.patterns?.length) return material;
  const texture = getLegendPatternTexture(blend);
  // the texture carries every color: neutral material color
  material.color?.set?.(0xffffff);
  material.map = texture;
  // self-lit materials (MeshLambertMaterial of the standard render mode):
  // the lift follows the texture, not the former plain color
  if (material.emissive && material.emissiveIntensity > 0) {
    material.emissive.set(0xffffff);
    material.emissiveMap = texture;
  }
  material.userData.legendNeedsBoxUvs = true;
  material.needsUpdate = true;
  return material;
}

// Overlay of ONE face drawn with a legend texture (a face linked to a
// business object, ThreedBusinessObjectPartLinks): an unlit mesh over the
// triangles `positions` (base-map-local meters, already lifted off the
// host), textured like the annotations of the legend — same tile, same
// world-scale box UVs — on a see-through ground: the legend style of the
// host (linked as a whole to another object) stays visible under it, the
// two styles superpose. Invisible to raycasts, like the hover overlays.
// Null without texture (a plain colour: the caller keeps its own overlay).
// The texture is shared (cache): disposing the material leaves it alone.
export function buildLegendPatternOverlay(positions, blend, { renderOrder }) {
  if (!blend?.patterns?.length || !positions || positions.length < 9)
    return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(Float32Array.from(positions), 3)
  );
  // transparent: drawn in the transparent pass, over a host that is itself
  // transparent (an opaque overlay without depth write would be painted
  // over by it), and see-through between the marks of the texture
  const material = new MeshBasicMaterial({
    map: getLegendPatternTexture(blend, true),
    side: DoubleSide,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const overlay = new Mesh(geometry, material);
  applyWorldBoxUVs(overlay);
  overlay.userData.isHoverOverlay = true;
  overlay.raycast = () => {};
  if (renderOrder != null) overlay.renderOrder = renderOrder;
  return overlay;
}

// Finishing pass (AnnotationsManager finishRoot, re-run after an async load
// or a CSG carve): world-scale box UVs for the legend-textured meshes.
export function applyLegendBoxUVs(root) {
  root?.traverse?.((child) => {
    if (!child.isMesh || child.userData?.isHoverOverlay) return;
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    if (materials.some((m) => m?.userData?.legendNeedsBoxUvs))
      applyWorldBoxUVs(child);
  });
}
