import {
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";

import getDisplayedGrid, {
  FIXED_MAJOR_EVERY,
} from "Features/editorGrid/utils/getDisplayedGrid";
import getGroundGridFrame from "Features/editorGrid/utils/getGroundGridFrame";
import getGroundGridSnap3d from "Features/editorGrid/utils/getGroundGridSnap3d";

import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";

// Same grey family as the 2D editor grid (editorGrid/LayerEditorGrid).
const MINOR_COLOR = "#78828f";
const MAJOR_COLOR = "#6e7887";
const MINOR_OPACITY = 0.32;
const MAJOR_OPACITY = 0.55;
const AXIS_OPACITY = 0.85;

// Perspective: the grid fades out at FADE_HEIGHT_RATIO x the height of the
// camera above the grid plane (never less than a share of the orbit
// distance, so a camera lying on the plane still sees a grid), around the
// foot of the camera.
const FADE_HEIGHT_RATIO = 30;
const FADE_ORBIT_RATIO = 0.2;
const MIN_FADE_HEIGHT_M = 0.5;
// The fade must be over before the far plane cuts the quad.
const FADE_FAR_RATIO = 0.9;
// Orthographic: the grid fades out at FADE_ORTHO_RATIO x the visible size
// around the centre of the view.
const FADE_ORTHO_RATIO = 4;
// Below this |cos| between the view direction and the plane normal the plane
// is seen edge-on: the centre ray is not used to anchor the fade.
const MIN_VIEW_COS = 0.15;

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorld;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// Lines are computed per fragment from the grid coordinates (u, v) of the
// fragment, anti-aliased with the screen-space derivatives: a hairline
// whatever the distance. A family of lines whose cells get smaller than a few
// pixels fades away by itself (far from the camera only the main grid is
// left, then nothing) — no moiré at the horizon.
const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uOrigin;
  uniform vec2 uAxisU;
  uniform vec2 uAxisV;
  uniform float uStep;
  uniform float uMajorEvery;
  uniform vec3 uFocus;
  uniform float uFadeRadius;
  uniform vec3 uMinorColor;
  uniform vec3 uMajorColor;
  uniform vec3 uAxisUColor;
  uniform vec3 uAxisVColor;
  uniform float uMinorOpacity;
  uniform float uMajorOpacity;
  uniform float uAxisOpacity;

  varying vec3 vWorld;

  // coverage of the lines of a "cell"-sized grid, faded while the cells are
  // only a few pixels wide
  float gridLines(vec2 uv, float cell) {
    vec2 c = uv / cell;
    vec2 fw = max(fwidth(c), vec2(1e-6));
    vec2 distPx = abs(fract(c - 0.5) - 0.5) / fw;
    float line = 1.0 - clamp(min(distPx.x, distPx.y), 0.0, 1.0);
    float cellPx = 1.0 / max(fw.x, fw.y);
    return line * smoothstep(4.0, 14.0, cellPx);
  }

  // coverage of the single line coord = 0, about 1.5 px wide
  float axisLine(float coord) {
    float fw = max(fwidth(coord), 1e-6);
    return 1.0 - clamp(abs(coord) / fw - 0.5, 0.0, 1.0);
  }

  void main() {
    vec2 d = vWorld.xz - uOrigin.xz;
    vec2 uv = vec2(dot(d, uAxisU), dot(d, uAxisV));

    // fade with the distance to the focus point of the view
    float dist = length(vWorld.xz - uFocus.xz);
    float fade = 1.0 - smoothstep(0.25 * uFadeRadius, uFadeRadius, dist);

    // fade at grazing angles
    vec3 viewDir = isOrthographic
      ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
      : normalize(cameraPosition - vWorld);
    fade *= smoothstep(0.0, 0.12, abs(viewDir.y));

    float minor = gridLines(uv, uStep) * uMinorOpacity;
    float major = gridLines(uv, uStep * uMajorEvery) * uMajorOpacity;
    // the u axis is the line v = 0, the v axis the line u = 0
    float axisU = axisLine(uv.y) * uAxisOpacity;
    float axisV = axisLine(uv.x) * uAxisOpacity;

    vec3 color = uMinorColor;
    float alpha = minor;
    if (major > alpha) {
      color = uMajorColor;
      alpha = major;
    }
    if (axisU > alpha) {
      color = uAxisUColor;
      alpha = axisU;
    }
    if (axisV > alpha) {
      color = uAxisVColor;
      alpha = axisV;
    }

    alpha *= fade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

// Ground grid of the 3D editor (« Grille » command, Features/editorGrid):
// an endless metric grid on the horizontal plane of the user frame — through
// its origin, turned by its yaw (threedEditor.axesSettings) — that fades
// away with the distance. A main grid and a thinner secondary grid like the
// 2D editor grid, plus the two horizontal axes of the frame in their colours.
//
// One quad + one shader: the quad is re-centred under the view and scaled to
// the fade radius before every draw (onBeforeRender), the lines are computed
// per fragment. Nothing is rebuilt while the camera moves.
//
// The grid actually drawn (cell size + main grid) is the one of
// editorGrid/utils/getDisplayedGrid, fed with the screen scale at the orbit
// distance: getDisplayedGrid() is the single source of truth of the display
// and of the grid snap (editorGrid/utils/getGroundGridSnap3d).
//
// A pure view helper: never picked (no raycast), not a snap vertex, not part
// of the scene box, the exports nor the captures (withHidden). It still
// catches the camera gestures (intersectRay): the orbit point / zoom to
// cursor land on the grid where nothing else is under the cursor.
export default class GroundGridManager {
  constructor({ sceneManager }) {
    this.sceneManager = sceneManager;

    this.enabled = false;
    this.stepM = 1;
    this.dynamic = false;
    this.origin = new Vector3();
    this.yawDeg = 0;

    this.mesh = null;
    this._tmpDir = new Vector3();
    this._tmpFocus = new Vector3();
  }

  init() {
    if (this.mesh) return;
    const geometry = new PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);

    const material = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uOrigin: { value: new Vector3() },
        uAxisU: { value: new Vector2(1, 0) },
        uAxisV: { value: new Vector2(0, 1) },
        uStep: { value: 1 },
        uMajorEvery: { value: FIXED_MAJOR_EVERY },
        uFocus: { value: new Vector3() },
        uFadeRadius: { value: 100 },
        uMinorColor: { value: new Color(MINOR_COLOR) },
        uMajorColor: { value: new Color(MAJOR_COLOR) },
        uAxisUColor: { value: new Color(AXIS_COLORS.X) },
        uAxisVColor: { value: new Color(AXIS_COLORS.Y) },
        uMinorOpacity: { value: MINOR_OPACITY },
        uMajorOpacity: { value: MAJOR_OPACITY },
        uAxisOpacity: { value: AXIS_OPACITY },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });

    const mesh = new Mesh(geometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.userData.isGizmo = true;
    mesh.userData.isGroundGrid = true;
    mesh.userData.noVertexSnap = true;
    mesh.onBeforeRender = (_renderer, _scene, camera) => this._update(camera);

    this.sceneManager.scene.add(mesh);
    this.mesh = mesh;
    this._applyFrame();
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.mesh) this.mesh.visible = this.enabled;
  }

  setSettings({ stepM, dynamic }) {
    if (stepM > 0) this.stepM = stepM;
    this.dynamic = Boolean(dynamic);
  }

  // Frame of the grid: `origin` world [x, y, z], `yawDeg` around world Y
  // (threedEditor.axesSettings).
  setFrame({ origin, yawDeg }) {
    const [x, y, z] = origin ?? [0, 0, 0];
    this.origin.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
    this.yawDeg = Number(yawDeg) || 0;
    this._applyFrame();
  }

  // { origin: Vector3, axisU: Vector3, axisV: Vector3 } — see
  // editorGrid/utils/getGroundGridFrame.
  getFrame() {
    return getGroundGridFrame({ origin: this.origin, yawDeg: this.yawDeg });
  }

  // The grid displayed for the current camera: { stepM, majorEvery } | null
  // (off, or cells too small to be drawn). Also the snap grid.
  getDisplayedGrid() {
    if (!this.enabled) return null;
    return this._computeDisplayedGrid();
  }

  // Grid node under the cursor (snap of the 3D tools), on the grid
  // DISPLAYED: null | { position: Vector3, kind: "GRID" }. Null while the
  // grid is off.
  findSnap(mouseNdc, camera, canvasSize) {
    const grid = this.getDisplayedGrid();
    if (!grid) return null;
    return getGroundGridSnap3d({
      mouseNdc,
      camera,
      canvasSize,
      origin: this.origin,
      yawDeg: this.yawDeg,
      stepM: grid.stepM,
    });
  }

  // Point of the grid plane under a ray (THREE.Ray), written to `target`:
  // the grid is a surface the camera gestures can anchor on (orbit point,
  // zoom to cursor — ControlsManager._computePivotPoint). Only where the grid
  // is DRAWN: null while it is off, and beyond the radius where it has faded
  // out (focus / radius of the last draw).
  intersectRay(ray, target) {
    const mesh = this.mesh;
    if (!this.enabled || !mesh?.visible || !ray) return null;
    if (Math.abs(ray.direction.y) < 1e-6) return null;
    const t = (this.origin.y - ray.origin.y) / ray.direction.y;
    if (t < 0) return null;
    const point = target.copy(ray.origin).addScaledVector(ray.direction, t);
    const { uFocus, uFadeRadius } = mesh.material.uniforms;
    const dx = point.x - uFocus.value.x;
    const dz = point.z - uFocus.value.z;
    if (Math.hypot(dx, dz) > uFadeRadius.value) return null;
    return point;
  }

  // Runs `fn` with the grid hidden (captures render the scene themselves).
  withHidden(fn) {
    const mesh = this.mesh;
    const visible = mesh?.visible;
    if (mesh) mesh.visible = false;
    try {
      return fn();
    } finally {
      if (mesh) mesh.visible = visible;
    }
  }

  dispose() {
    const mesh = this.mesh;
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    this.mesh = null;
  }

  ///////////   INTERNALS   ///////////

  _applyFrame() {
    const uniforms = this.mesh?.material.uniforms;
    if (!uniforms) return;
    const { axisU, axisV } = this.getFrame();
    uniforms.uOrigin.value.copy(this.origin);
    uniforms.uAxisU.value.set(axisU.x, axisU.z);
    uniforms.uAxisV.value.set(axisV.x, axisV.z);
  }

  _computeDisplayedGrid() {
    const sceneManager = this.sceneManager;
    const heightPx = sceneManager.containerEl?.clientHeight;
    const heightM = sceneManager.getVisibleHeightM?.();
    const pxPerMeter = heightPx > 0 && heightM > 0 ? heightPx / heightM : null;
    return getDisplayedGrid({
      stepM: this.stepM,
      dynamic: this.dynamic,
      pxPerMeter,
    });
  }

  // Before every draw: cell size, focus point and fade radius for the camera
  // that renders, then the quad is laid over the faded disc.
  _update(camera) {
    const mesh = this.mesh;
    if (!mesh || !camera) return;
    const uniforms = mesh.material.uniforms;

    // Fixed grid too small on screen: nothing is snappable, but the shader
    // still draws what remains readable in the foreground (perspective).
    const grid = this._computeDisplayedGrid();
    uniforms.uStep.value = grid?.stepM ?? this.stepM * FIXED_MAJOR_EVERY;
    uniforms.uMajorEvery.value = grid ? grid.majorEvery : 1;

    const planeY = this.origin.y;
    const focus = this._tmpFocus;
    const dir = camera.getWorldDirection(this._tmpDir);
    const cos = Math.abs(dir.y);
    let radius;

    if (camera.isOrthographicCamera) {
      const zoom = camera.zoom || 1;
      const visible = Math.max(
        (camera.top - camera.bottom) / zoom,
        (camera.right - camera.left) / zoom
      );
      // centre of the view on the plane (the camera point itself is
      // meaningless in a parallel projection)
      if (cos > MIN_VIEW_COS) {
        const t = (planeY - camera.position.y) / dir.y;
        focus.copy(camera.position).addScaledVector(dir, t);
      } else {
        focus.copy(camera.position);
      }
      radius = (FADE_ORTHO_RATIO * visible) / Math.max(cos, MIN_VIEW_COS);
    } else {
      focus.copy(camera.position);
      const orbit = this.sceneManager.controlsManager?.cameraControls?.distance;
      const height = Math.max(
        Math.abs(camera.position.y - planeY),
        FADE_ORBIT_RATIO * (orbit > 0 ? orbit : 0),
        MIN_FADE_HEIGHT_M
      );
      radius = Math.min(
        FADE_HEIGHT_RATIO * height,
        FADE_FAR_RATIO * camera.far
      );
    }

    focus.y = planeY;
    uniforms.uFocus.value.copy(focus);
    uniforms.uFadeRadius.value = radius;

    mesh.position.copy(focus);
    mesh.scale.set(radius, 1, radius);
    mesh.updateMatrixWorld(true);
  }
}
