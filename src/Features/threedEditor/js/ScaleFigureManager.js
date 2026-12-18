import {
  Box3,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";

import getBillboardYaw from "Features/scaleFigure/utils/getBillboardYaw";

const DEFAULT_HEIGHT_M = 1.8;
// Width / height used until the image is loaded.
const DEFAULT_ASPECT = 1 / 3;
// Cut-out threshold on the image alpha (crisp edges, depth written: the
// figure sorts like an opaque object).
const ALPHA_TEST = 0.5;
// Width (px) of the alpha map kept per image for the click test.
const ALPHA_MAP_WIDTH = 96;
// Tint of the card while the figure is selected.
const SELECTED_TINT = 0x9fc3ff;
const DEFAULT_TINT = 0xffffff;

// Low-resolution alpha of an image ({ width, height, data: Uint8ClampedArray
// of alpha values, rows top to bottom }), null when it can't be read.
function buildAlphaMap(image) {
  try {
    const { width, height } = image ?? {};
    if (!(width > 0) || !(height > 0)) return null;
    const w = Math.min(ALPHA_MAP_WIDTH, width);
    const h = Math.max(1, Math.round((height * w) / width));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const data = new Uint8ClampedArray(w * h);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    return { width: w, height: h, data };
  } catch {
    return null;
  }
}

// Scale figure of the « Personnage » command (Features/scaleFigure): a flat
// cut-out character standing in the scene, to read the human scale.
//
// One vertical card (unit plane, bottom edge on the root's origin = the
// feet) scaled to the character's size, turned around the world vertical
// before every draw (onBeforeRender) so it always faces the camera — never
// tilted: seen from above it is a line.
//
// A pure view helper: never picked by the scene raycasts (no raycast), not a
// snap vertex, not part of the scene box nor of the exports. It stays in the
// captures. It is addressed through intersectRay only: the click selection
// of MainThreedEditor (on the character's outline, `opaqueOnly`) and the grab
// of the 3D « Déplacer » tool (threedAnnotationMove/utils/scaleFigureGrab).
// Selected, the card is tinted (setSelected).
export default class ScaleFigureManager {
  constructor({ sceneManager }) {
    this.sceneManager = sceneManager;

    this.enabled = false;
    this.imageUrl = null;
    this.heightM = DEFAULT_HEIGHT_M;

    this.root = null;
    this.mesh = null;
    this.selected = false;
    // Walk mode stands in the figure's eyes: its card is hidden meanwhile.
    this.walkHidden = false;
    // imageUrl -> Texture
    this._textures = new Map();
    // imageUrl -> alpha map (buildAlphaMap) | null
    this._alphaMaps = new Map();
    this._loader = new TextureLoader();
    this._tmpToViewer = new Vector3();
    this._tmpWorld = new Vector3();
  }

  init() {
    if (this.root) return;
    const geometry = new PlaneGeometry(1, 1);
    geometry.translate(0, 0.5, 0);

    const material = new MeshBasicMaterial({
      alphaTest: ALPHA_TEST,
      side: DoubleSide,
      toneMapped: false,
    });

    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.onBeforeRender = (_renderer, _scene, camera) =>
      this._faceCamera(camera);

    const root = new Group();
    root.visible = false;
    root.userData.isGizmo = true;
    root.userData.isScaleFigure = true;
    root.userData.noVertexSnap = true;
    root.add(mesh);

    this.sceneManager.scene.add(root);
    this.root = root;
    this.mesh = mesh;
    this._applySize(DEFAULT_ASPECT);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this._applyVisibility();
  }

  // Hidden for the time of a first-person walk started from the figure
  // (useWalkMode): the camera stands in its eyes.
  setWalkHidden(hidden) {
    this.walkHidden = Boolean(hidden);
    this._applyVisibility();
  }

  // The character shown: `imageUrl` (transparent cut-out, cropped to the
  // character), `heightM` (metres).
  setFigure({ imageUrl, heightM } = {}) {
    this.heightM = heightM > 0 ? heightM : DEFAULT_HEIGHT_M;
    this.imageUrl = imageUrl ?? null;
    const material = this.mesh?.material;
    if (!material) return;

    if (!this.imageUrl) {
      material.map = null;
      material.needsUpdate = true;
      this._applyVisibility();
      return;
    }

    const cached = this._textures.get(this.imageUrl);
    if (cached) {
      this._applyTexture(cached);
      return;
    }
    const url = this.imageUrl;
    this._applyVisibility(); // hidden until its image is there
    this._loader.load(url, (texture) => {
      texture.colorSpace = SRGBColorSpace;
      this._textures.set(url, texture);
      this._alphaMaps.set(url, buildAlphaMap(texture.image));
      // Another character was picked while this one was loading.
      if (this.imageUrl !== url) return;
      this._applyTexture(texture);
      this.sceneManager.renderScene?.();
    });
  }

  // World position [x, y, z] of the feet.
  setPosition(position) {
    if (!this.root) return;
    const [x, y, z] = position ?? [0, 0, 0];
    this.root.position.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
    this.root.updateMatrixWorld(true);
  }

  // World position of the feet (a new Vector3), null before init.
  getPosition() {
    return this.root ? this.root.position.clone() : null;
  }

  isShown() {
    return Boolean(this.root?.visible);
  }

  // World box of the shown character, whatever its current yaw (the card
  // turns with the camera: the box is the upright cylinder it sweeps). Null
  // when the figure is not shown.
  getBox3() {
    if (!this.isShown()) return null;
    const halfWidth = this.mesh.scale.x / 2;
    const height = this.mesh.scale.y;
    const { x, y, z } = this.root.position;
    return new Box3(
      new Vector3(x - halfWidth, y, z - halfWidth),
      new Vector3(x + halfWidth, y + height, z + halfWidth)
    );
  }

  // Selected state (selection slice): the card is tinted.
  setSelected(selected) {
    this.selected = Boolean(selected);
    this.mesh?.material.color.set(this.selected ? SELECTED_TINT : DEFAULT_TINT);
  }

  // Hit of the figure's card under the ray of a THREE.Raycaster:
  // { point: Vector3 (world), distance } — null when the figure is hidden or
  // missed. By default the whole card counts, transparent margins included;
  // options.opaqueOnly keeps the hits on the character itself (image alpha).
  intersectRay(raycaster, { opaqueOnly = false } = {}) {
    if (!this.isShown() || !this.mesh || !raycaster) return null;
    const hits = [];
    Mesh.prototype.raycast.call(this.mesh, raycaster, hits);
    if (!hits.length) return null;
    hits.sort((a, b) => a.distance - b.distance);
    const hit = hits[0];
    if (opaqueOnly && !this._isOpaqueAt(hit.uv)) return null;
    return { point: hit.point, distance: hit.distance };
  }

  // Image alpha under a card uv (v = 0 at the feet). True when unknown.
  _isOpaqueAt(uv) {
    const alphaMap = this._alphaMaps.get(this.imageUrl);
    if (!alphaMap || !uv) return true;
    const { width, height, data } = alphaMap;
    const x = Math.min(width - 1, Math.max(0, Math.floor(uv.x * width)));
    const y = Math.min(
      height - 1,
      Math.max(0, Math.floor((1 - uv.y) * height))
    );
    return data[y * width + x] / 255 >= ALPHA_TEST;
  }

  dispose() {
    for (const texture of this._textures.values()) texture.dispose();
    this._textures.clear();
    this._alphaMaps.clear();
    if (this.root) this.sceneManager.scene?.remove(this.root);
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
    this.root = null;
    this.mesh = null;
  }

  _applyTexture(texture) {
    const material = this.mesh.material;
    material.map = texture;
    material.needsUpdate = true;
    const { width, height } = texture.image ?? {};
    this._applySize(width > 0 && height > 0 ? width / height : DEFAULT_ASPECT);
    this._applyVisibility();
  }

  _applySize(aspect) {
    this.mesh.scale.set(this.heightM * aspect, this.heightM, 1);
    this.root.updateMatrixWorld(true);
  }

  _applyVisibility() {
    if (!this.root) return;
    this.root.visible =
      this.enabled && !this.walkHidden && Boolean(this.mesh.material.map);
  }

  // Turns the card around the world vertical towards the camera. Runs in
  // onBeforeRender, after the scene matrices were updated for this frame:
  // the world matrices are refreshed here.
  _faceCamera(camera) {
    const root = this.root;
    if (!root || !camera) return;
    const toViewer = this._tmpToViewer;
    if (camera.isOrthographicCamera) {
      camera.getWorldDirection(toViewer).negate();
    } else {
      toViewer
        .setFromMatrixPosition(camera.matrixWorld)
        .sub(root.getWorldPosition(this._tmpWorld));
    }
    const yaw = getBillboardYaw(toViewer, root.rotation.y);
    if (yaw === root.rotation.y) return;
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
  }
}
