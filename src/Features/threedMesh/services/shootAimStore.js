// Tiny external store connecting the imperative walk-mode code to the
// ShootLanceOverlayThreed DOM overlay (HUD + weapon image). Walk-local,
// ephemeral state — reseeded on every walk entry, so it lives here rather
// than in Redux (written at 10 Hz by the aim poll, single consumer):
// - `tool`: the active walk tool (WALK_TOOLS) — O switches. On entry: the
//   paint tool when a brush is armed (`paintAvailable`), else the laser
//   meter;
// - `paintAvailable`: a brush (« Pinceau » / « 1ère personne ») is armed in
//   the Dessin module — the PAINT tool is offered (useWalkMode keeps it in
//   sync);
// - `paintHasTemplate`: the paint tool knows a template G can switch to
//   (from « sans gabarit »);
// - `firingUntil` drives the weapon recoil/shake animation (far ahead while
//   Space is held with the lance, reset on release);
// - `jetMode` + `spreadDeg` feed the nozzle HUD readout (B / + / - tuning);
// - `targetDistM`: crosshair-to-surface distance (null = aiming the void);
// - `measureHasStart` / `measureLiveM` / `measureCount`: measure tool state
//   (pending first point, live length from it to the crosshair, number of
//   committed measures);
// - `freeClimb`: C toggle of the WalkModeController — obstacles no longer
//   block and the ground is the highest surface under the walker.

// Order of the HUD tabs (and of the O cycle). PAINT is only offered while a
// brush is armed; it is then the tool on walk entry, else the laser meter.
export const PAINT_WALK_TOOL = "PAINT";
export const WALK_TOOLS = [PAINT_WALK_TOOL, "MEASURE", "LANCE"];
export const DEFAULT_WALK_TOOL = "MEASURE";

// Tool after `tool` in the O cycle (PAINT skipped when not available).
export function getNextWalkTool(tool, paintAvailable) {
  const tools = WALK_TOOLS.filter(
    (key) => key !== PAINT_WALK_TOOL || paintAvailable
  );
  return tools[(tools.indexOf(tool) + 1) % tools.length];
}

const INITIAL_STATE = {
  tool: DEFAULT_WALK_TOOL,
  paintAvailable: false,
  paintHasTemplate: false,
  firingUntil: 0,
  jetMode: null,
  spreadDeg: null,
  targetDistM: null,
  measureHasStart: false,
  measureLiveM: null,
  measureCount: 0,
  freeClimb: false,
};

let _state = { ...INITIAL_STATE };
const _listeners = new Set();

export function emitShoot(partial) {
  _state = { ..._state, ...partial };
  _listeners.forEach((listener) => listener());
}

export function resetShoot() {
  emitShoot({ ...INITIAL_STATE });
}

export function getShootState() {
  return _state;
}

export function subscribeShoot(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}
