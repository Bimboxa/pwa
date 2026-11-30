// Capture session: the `session.json` written by the iPhone capture app next
// to the photos of a shooting session — the sensor readings of each shot
// (lens intrinsics, gravity / attitude, heading, GPS, barometer, exposure).
//
//   { schema, id, name, device, startedAt, endedAt, baroReference, locks,
//     notes, photos: [{ id, seq, file, width, height, capturedAt, lens,
//     motion, heading, location, baro, exposure, sha256 }] }
//
// The readings are kept AS IS on the orthophoto row (`capture`) and handed to
// the AI chat in the Prompt IA zip: they are priors with their own error
// (see docs/PROMPT_IA_ORTHOPHOTO_INSTRUCTIONS.md), never a placement.

const isObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Same rewriting as the stored file names (orthophotoServices), so that a
// name read back from a db.files key still matches.
const normalizeName = (name) =>
  String(name ?? "")
    .split("/")
    .pop()
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w.-]+/g, "_")
    .toLowerCase();

// "0001_15A068C5-….jpg" → "15a068c5-…": the capture app prefixes the exported
// file with the shot number, the Photos export does not.
const stripSeqPrefix = (key) => key.replace(/^\d+[_-]/, "");

/**
 * @param {*} json - parsed content of a dropped .json file
 * @returns {{session: Object, photos: Object[]} | null} null: not a capture
 *   session
 */
export function parseCaptureSession(json) {
  if (!isObject(json) || !Array.isArray(json.photos)) return null;
  const photos = json.photos.filter(
    (photo) =>
      isObject(photo) &&
      (typeof photo.file === "string" || typeof photo.id === "string") &&
      // at least one sensor block: any other json listing photos is not one
      ["lens", "motion", "heading", "location", "baro"].some((key) =>
        isObject(photo[key])
      )
  );
  if (photos.length === 0) return null;
  // eslint-disable-next-line no-unused-vars
  const { photos: _photos, ...session } = json;
  return { session, photos };
}

// Lookup of the shots of a session by photo file name.
export function buildCapturePhotoIndex(photos) {
  const index = new Map();
  const add = (key, photo) => {
    if (key && !index.has(key)) index.set(key, photo);
  };
  for (const photo of photos) {
    const fileKey = normalizeName(photo.file);
    add(fileKey, photo);
    add(stripSeqPrefix(fileKey), photo);
    add(normalizeName(photo.id), photo);
  }
  return index;
}

/**
 * The shot of a photo file, matched on its name (extension and case left
 * out, with or without the shot number prefix).
 *
 * @param {Array<{session: Object, photos: Object[], index?: Map}>} sessions
 * @param {string} fileName
 * @returns {{session: Object, photo: Object} | null} the `capture` value of
 *   an orthophoto row
 */
export function findCapture(sessions, fileName) {
  const key = normalizeName(fileName);
  if (!key) return null;
  for (const item of sessions ?? []) {
    item.index ??= buildCapturePhotoIndex(item.photos);
    const photo = item.index.get(key) ?? item.index.get(stripSeqPrefix(key));
    if (photo) return { session: item.session, photo };
  }
  return null;
}

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Values the app derives from the raw readings, for the photo file as it is
 * sent (`width` × `height` px).
 * - `tiltDeg`: angle between the optical axis of the back camera and the
 *   downward vertical, from `motion.gravity` (device frame, camera along -z);
 * - `focalPx`: focal length in pixels of the sent photo, from
 *   `lens.intrinsics` (given for refWidth × refHeight, possibly rotated by
 *   90° vs the photo: the long sides are matched).
 */
export function getCaptureDerivedValues(photo, { width, height } = {}) {
  const derived = {};
  const gravity = photo?.motion?.gravity;
  if (Array.isArray(gravity) && gravity.length === 3) {
    const norm = Math.hypot(...gravity);
    if (norm > 0) {
      const cos = Math.min(1, Math.max(-1, -gravity[2] / norm));
      derived.tiltDeg = round((Math.acos(cos) * 180) / Math.PI, 2);
    }
  }
  const { fx, fy, refWidth, refHeight } = photo?.lens?.intrinsics ?? {};
  const refLong = Math.max(refWidth ?? 0, refHeight ?? 0);
  const long = Math.max(width ?? 0, height ?? 0);
  if (fx > 0 && fy > 0 && refLong > 0 && long > 0)
    derived.focalPx = round((((fx + fy) / 2) * long) / refLong, 1);
  return derived;
}

/**
 * Capture data of the Prompt IA zip (contexte.json).
 *
 * @param {Array<{name, width, height, capture}>} items - photos of the zip
 * @returns {{sessions: Object[], byName: Map<string, Object>}} `sessions`:
 *   the sessions the photos come from, once each; `byName`: the `capture`
 *   value of each photo that has one
 */
export function buildCaptureContext(items) {
  const sessions = [];
  const byName = new Map();
  for (const item of items) {
    const { session, photo } = item.capture ?? {};
    if (!isObject(photo)) continue;
    const sessionId = session?.id ?? session?.name ?? "session";
    if (isObject(session) && !sessions.some((s) => s.id === sessionId))
      sessions.push({ ...session, id: sessionId });
    // `file` is the name in the capture folder, not the one in this zip
    // eslint-disable-next-line no-unused-vars
    const { file, sha256, ...readings } = photo;
    byName.set(item.name, {
      ...(isObject(session) && { sessionId }),
      ...(file && { originalFile: file }),
      ...readings,
      derived: getCaptureDerivedValues(photo, item),
    });
  }
  return { sessions, byName };
}
