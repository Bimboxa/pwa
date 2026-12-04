import {
  CanvasTexture,
  Group,
  LinearFilter,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";

import sizeSpriteInCssPx from "Features/threedAnnotationLabels/services/sizeSpriteInCssPx";
import { REFERENCE_POINT_STYLE } from "Features/referencePoints/constants/referencePoints";

// Texture oversampling (crisp thin lines on HiDPI screens).
const TEXTURE_SCALE = 3;
const PADDING = 3; // CSS px around the mark
const LABEL_GAP = 4;
const FONT = (px) => `600 ${px}px Roboto, Helvetica, Arial, sans-serif`;
const HALO = "rgba(255, 255, 255, 0.85)";
const DEFAULT_PICK_RADIUS_PX = 10;

let measureCtx = null;
function measureLabel(text, fontSize) {
  if (!measureCtx)
    measureCtx = document.createElement("canvas").getContext("2d");
  measureCtx.font = FONT(fontSize);
  return Math.ceil(measureCtx.measureText(text).width);
}

// Draws one mark — thin cross hair + small ring + name on its upper right —
// and returns { texture, width, height (CSS px), center: [u, v] } where
// `center` is the cross hair centre in sprite-centre coordinates.
function buildMark(name, selected) {
  const { ringRadius, armLength, strokeWidth, labelFontSize } =
    REFERENCE_POINT_STYLE;
  const color = selected
    ? REFERENCE_POINT_STYLE.selectedColor
    : REFERENCE_POINT_STYLE.color;
  const lineWidth = selected ? strokeWidth * 1.75 : strokeWidth;
  const label = String(name ?? "");
  const labelWidth = label ? measureLabel(label, labelFontSize) : 0;

  const cx = PADDING + armLength;
  const cy = PADDING + armLength;
  const labelX = cx + ringRadius + LABEL_GAP;
  const width = Math.max(
    2 * (PADDING + armLength),
    labelX + labelWidth + PADDING
  );
  const height = 2 * (PADDING + armLength);

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * TEXTURE_SCALE);
  canvas.height = Math.ceil(height * TEXTURE_SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(TEXTURE_SCALE, TEXTURE_SCALE);

  const stroke = (style, w) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(cx - armLength, cy);
    ctx.lineTo(cx + armLength, cy);
    ctx.moveTo(cx, cy - armLength);
    ctx.lineTo(cx, cy + armLength);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
    ctx.stroke();
  };
  // White halo first: the thin mark stays readable on any background.
  stroke(HALO, lineWidth + 2);
  stroke(color, lineWidth);

  if (label) {
    ctx.font = FONT(labelFontSize);
    ctx.textBaseline = "alphabetic";
    const labelY = cy - ringRadius - 3;
    ctx.lineJoin = "round";
    ctx.strokeStyle = HALO;
    ctx.lineWidth = 3;
    ctx.strokeText(label, labelX, labelY);
    ctx.fillStyle = color;
    ctx.fillText(label, labelX, labelY);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return {
    texture,
    width,
    height,
    center: [cx / width, 1 - cy / height],
  };
}

// Reference points of the scope (« Point de repère » command,
// Features/referencePoints) in the 3D scene: one sprite per point — a thin
// cross hair with a small ring and its name — at a FIXED screen size, drawn
// over everything (a landmark must never hide behind the model).
//
// View helpers, like the scale figure: never picked by the scene raycasts
// (no raycast), out of the scene box and of the exports (isGizmo), hidden in
// the captures (withHidden). They are addressed through pickAt only (click
// selection + hover of MainThreedEditor), in screen space.
// Each sprite carries userData.isReferencePoint: buildIndex (useVertexSnap)
// turns the visible ones into lone snap vertices for every 3D tool.
export default class ReferencePointsManager {
  constructor({ sceneManager }) {
    this.sceneManager = sceneManager;
    this.root = null;
    this.visible = false;
    this.selectedId = null;
    // id -> { sprite, signature, point }
    this._entries = new Map();
    this._tmp = new Vector3();
  }

  init() {
    if (this.root) return;
    const root = new Group();
    root.visible = false;
    root.userData.isGizmo = true;
    root.userData.isReferencePoints = true;
    root.userData.noVertexSnap = true;
    this.sceneManager.scene.add(root);
    this.root = root;
  }

  // `points`: [{ id, name, x, y, z }] (world coordinates).
  setPoints(points) {
    if (!this.root) return;
    const seen = new Set();
    (points ?? []).forEach((point) => {
      if (!point?.id) return;
      seen.add(point.id);
      this._upsert(point);
    });
    for (const id of [...this._entries.keys()]) {
      if (!seen.has(id)) this._remove(id);
    }
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    if (this.root) this.root.visible = this.visible;
  }

  setSelected(id) {
    const next = id ?? null;
    if (next === this.selectedId) return;
    const previous = this.selectedId;
    this.selectedId = next;
    [previous, next].forEach((entryId) => {
      const entry = entryId ? this._entries.get(entryId) : null;
      if (entry) this._upsert(entry.point);
    });
  }

  // Reference point under the pointer, in screen space: { id, point,
  // position: Vector3 (world) } of the closest mark centre within `radiusPx`,
  // else null. `ndc`: pointer in normalized device coordinates; `canvasSize`:
  // { width, height } in CSS px.
  pickAt(ndc, camera, canvasSize, radiusPx = DEFAULT_PICK_RADIUS_PX) {
    if (!this.root?.visible || !camera || !ndc || !canvasSize) return null;
    let best = null;
    let bestDist = radiusPx;
    for (const { sprite, point } of this._entries.values()) {
      const projected = this._tmp.copy(sprite.position).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;
      const dx = ((projected.x - ndc.x) * canvasSize.width) / 2;
      const dy = ((projected.y - ndc.y) * canvasSize.height) / 2;
      const dist = Math.hypot(dx, dy);
      if (dist <= bestDist) {
        bestDist = dist;
        best = { id: point.id, point, position: sprite.position.clone() };
      }
    }
    return best;
  }

  // Runs `fn` with the marks hidden (captures / exports).
  withHidden(fn) {
    const root = this.root;
    if (!root || !root.visible) return fn();
    root.visible = false;
    try {
      return fn();
    } finally {
      root.visible = true;
    }
  }

  dispose() {
    for (const id of [...this._entries.keys()]) this._remove(id);
    if (this.root) this.sceneManager.scene?.remove(this.root);
    this.root = null;
  }

  _upsert(point) {
    const selected = point.id === this.selectedId;
    const signature = `${point.name ?? ""}|${selected ? 1 : 0}`;
    let entry = this._entries.get(point.id);
    if (!entry) {
      const sprite = new Sprite(
        new SpriteMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          sizeAttenuation: false,
          toneMapped: false,
        })
      );
      sprite.raycast = () => {};
      sprite.frustumCulled = false;
      sprite.renderOrder = 2000;
      sprite.userData.isReferencePoint = true;
      sprite.userData.referencePointId = point.id;
      this.root.add(sprite);
      entry = { sprite, signature: null, point };
      this._entries.set(point.id, entry);
    }
    entry.point = point;
    const { sprite } = entry;
    if (entry.signature !== signature) {
      const mark = buildMark(point.name, selected);
      sprite.material.map?.dispose();
      sprite.material.map = mark.texture;
      sprite.material.needsUpdate = true;
      sprite.center.set(mark.center[0], mark.center[1]);
      // Forces sizeSpriteInCssPx to re-apply the (new) aspect.
      sprite.scale.set(1, 0, 1);
      sizeSpriteInCssPx(sprite, {
        cssHeight: mark.height,
        aspect: mark.width / mark.height,
      });
      entry.signature = signature;
    }
    sprite.position.set(
      Number(point.x) || 0,
      Number(point.y) || 0,
      Number(point.z) || 0
    );
    sprite.updateMatrixWorld(true);
  }

  _remove(id) {
    const entry = this._entries.get(id);
    if (!entry) return;
    this.root?.remove(entry.sprite);
    entry.sprite.material.map?.dispose();
    entry.sprite.material.dispose();
    this._entries.delete(id);
  }
}
