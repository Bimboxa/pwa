import simplifyPolylineRdp from "../../geometry/utils/simplifyPolylineRdp.js";

// « Auto » tool of the POLYGON group (POLYGON_COLOR_DETECT): from the colour
// picked on the base map image, the polygons of EVERY zone of that colour in
// the image — plain (filled) zones or hatched ones.
//
// Pure and isolated: no DOM, no store — an ImageData-like object in, plain
// polygons out (source-image px). The paper is assumed white.
//
// Colour match — a stroke drawn in colour P over white paper is anti-aliased
// as a blend of P and white: a pixel matches when its offset from white
// points the same way as P's (same hue) with a comparable strength.
//
// Plain zones   mask → small closing (anti-aliasing seams) → opening (drops
//               the strokes of the same colour) → connected components.
//
// Hatched zones a hatched zone is a family of thin parallel strokes, often
//               (not always) inside an outline of the same colour:
//   1. the long horizontal / vertical runs of the mask are the OUTLINES (and
//      the filled blobs); the rest are the HATCH strokes;
//   2. the hatch spacing is the most frequent gap between two hatch strokes
//      along the rows / columns;
//   3. a closing of the mask by that spacing fills the zones — and
//      overflows in whatever is narrower than the spacing next to them (a
//      wall between two hatched rooms, a notch);
//   4. the outlines are barriers: removed from the filled mask, they detach
//      those overflows, which carry no hatch stroke and are dropped
//      (component hatch density);
//   5. each remaining component grows back over the outline pixels around
//      it, so two rooms sharing one outline stay two polygons.
//
// A zone is hatched everywhere: a long band no stroke crosses — a wall
// between two hatched rooms is narrower than the hatch spacing, the closing
// fills it — is never part of a zone, outline or not (markStrokeFreeBands).
//
// Rooms (`rooms` option) — the zones are rooms: polygons whose sides mostly
// follow the two axes of the image, apart from one another (walls between
// them):
//   - whatever links two zones through a passage narrower than a door
//     (ROOM_MIN_WIDTH_M, an opening by half of it) is cut — a zone part
//     narrower than that is lost with it;
//   - two zones sharing one outline no longer touch (a pixel is left free
//     between them);
//   - the polygons are rectilinear: the pixel contour is kept as horizontal
//     and vertical sides; only its pixel-noise jogs are flattened
//     (rectifyRing, ROOM_JOG_*) — a real step of the outline, however small
//     (a wall lining, a column), is kept. A slanted side comes out as stairs.
//
// Input
//   imageData  { width, height, data } (RGBA)
//   seed       { x, y } clicked point, source-image px
//   hatched    true: hatched zones, false: plain zones
//   pickRadius radius (image px) searched around the seed for a coloured
//              pixel — hatch strokes are thin, the click rarely lands on one
//   rooms      true: room detection (see above)
//   meterByPx  metres per source-image px (rooms: sizes the door width and
//              the smallest room; without it they follow the hatch spacing)
//   maxSide    the analysis grid is the image reduced (OR pooling, strokes
//              are kept) so that its longest side stays under this
//
// Output
//   { zones: [{ points: [{x, y}], cuts: [{ points }] }], color: "#rrggbb" }
//   or { zones: [], reason, color? } — reason: "NO_COLOR" (no coloured pixel
//   around the seed), "NO_HATCH" (no hatch stroke of that colour), "NO_ZONE".

const WHITE_DISTANCE_MIN = 36; // offset from white (0..441) of a "coloured" pixel
const CHROMA_MIN = 20; // chroma (offset minus its grey part) of a "hued" pixel
// Hue tolerance: angle between the white offsets of the pixel and of the
// picked colour, as a share of the angle between the picked colour and the
// grey axis (a washed-out colour must not match the greys), with a floor.
const HUE_TOLERANCE_RATIO = 0.5;
const HUE_TOLERANCE_MIN = 0.08;
const STRENGTH_MIN = 0.4;
// Hatched zones: a row / column run without any stroke longer than this
// many hatch spacings is a band outside the zones.
const BAND_GAP_RATIO = 2.5;
const STRENGTH_MAX = 1.35;
// Rooms: narrowest passage kept between two parts of a zone (a door is
// narrower), smallest room, and slope under which a side follows an axis.
const ROOM_MIN_WIDTH_M = 1;
const ROOM_MIN_AREA_M2 = 1;
// Rooms: longest step of the contour flattened as a jog. Pixel noise only:
// the stroke thickness + 1, at most ROOM_JOG_MAX_CELLS cells and (with a
// scale) ROOM_JOG_MAX_M, 2 cells at least — real steps of 15-20 cm exist
// (wall linings).
const ROOM_JOG_MAX_CELLS = 4;
const ROOM_JOG_MAX_M = 0.05;

export default function detectColorZones({
  imageData,
  seed,
  hatched = true,
  pickRadius = 6,
  rooms = false,
  meterByPx = null,
  maxSide = 4096,
} = {}) {
  if (!imageData?.data || !seed) return { zones: [], reason: "NO_COLOR" };
  const picked = pickColor(imageData, seed, pickRadius);
  if (!picked) return { zones: [], reason: "NO_COLOR" };
  const color = toHex(picked);

  const factor = Math.max(
    1,
    Math.ceil(Math.max(imageData.width, imageData.height) / maxSide)
  );
  const grid = buildColorMask(imageData, picked, factor);
  // rooms: metres per grid cell (null without scale)
  const room = rooms
    ? { meterByCell: meterByPx > 0 ? meterByPx * factor : null }
    : null;
  const result = hatched
    ? detectHatchedZones(grid, room)
    : detectPlainZones(grid, room);
  if (!result.labels) return { zones: [], reason: result.reason, color };
  if (room) separateLabels(result.labels, result.keep, grid.W, grid.H);

  const maxJog = Math.max(
    1,
    Math.min(
      (result.thickness ?? 1) + 1,
      ROOM_JOG_MAX_CELLS,
      room?.meterByCell
        ? Math.max(2, Math.floor(ROOM_JOG_MAX_M / room.meterByCell))
        : Infinity
    )
  );
  const zones = traceZones(
    { ...result, rooms: room ? { maxJog } : null },
    grid,
    factor
  );
  if (zones.length === 0) return { zones: [], reason: "NO_ZONE", color };
  return { zones, color };
}

// ---------------------------------------------------------------------------
// colour
// ---------------------------------------------------------------------------

function whiteOffset(data, i) {
  if (data[i + 3] < 128) return null; // transparent = paper
  return [255 - data[i], 255 - data[i + 1], 255 - data[i + 2]];
}

// Chroma of a white offset: what is left once its grey part is removed.
function chromaOf(o) {
  const mean = (o[0] + o[1] + o[2]) / 3;
  return [o[0] - mean, o[1] - mean, o[2] - mean];
}

// Colour picked around the seed: the nearest pixel with a real hue (else the
// nearest grey one), then the most saturated pixel of the same hue right
// around it (the core of the stroke rather than its anti-aliased rim).
function pickColor({ width, height, data }, seed, pickRadius) {
  const sx = Math.round(seed.x);
  const sy = Math.round(seed.y);
  const radius = Math.max(1, Math.round(pickRadius));
  let hued = null;
  let grey = null;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) continue;
      const x = sx + dx;
      const y = sy + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const o = whiteOffset(data, (y * width + x) * 4);
      if (!o || Math.hypot(o[0], o[1], o[2]) < WHITE_DISTANCE_MIN) continue;
      const c = chromaOf(o);
      const isHued = Math.hypot(c[0], c[1], c[2]) >= CHROMA_MIN;
      if (isHued && (!hued || d2 < hued.d2)) hued = { x, y, o, d2 };
      if (!isHued && (!grey || d2 < grey.d2)) grey = { x, y, o, d2 };
    }
  }
  const best = hued ?? grey;
  if (!best) return null;

  const strength = (o) => {
    const v = hued ? chromaOf(o) : o;
    return Math.hypot(v[0], v[1], v[2]);
  };
  const ref = hued ? chromaOf(best.o) : best.o;
  const refNorm = Math.hypot(ref[0], ref[1], ref[2]);
  let core = best.o;
  let coreStrength = strength(core);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = best.x + dx;
      const y = best.y + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const o = whiteOffset(data, (y * width + x) * 4);
      if (!o) continue;
      const s = strength(o);
      if (s <= coreStrength) continue;
      const v = hued ? chromaOf(o) : o;
      const dot = v[0] * ref[0] + v[1] * ref[1] + v[2] * ref[2];
      if (dot < 0.95 * s * refNorm) continue;
      if (!hued) {
        const c = chromaOf(o);
        if (Math.hypot(c[0], c[1], c[2]) >= CHROMA_MIN) continue;
      }
      core = o;
      coreStrength = s;
    }
  }
  return [255 - core[0], 255 - core[1], 255 - core[2]];
}

// Colour ("#rrggbb") a click at `seed` would pick, null when there is no
// coloured pixel within `pickRadius` — the live read-out of the tool.
export function pickColorHex(imageData, seed, pickRadius = 6) {
  if (!imageData?.data || !seed) return null;
  const picked = pickColor(imageData, seed, pickRadius);
  return picked ? toHex(picked) : null;
}

function toHex(rgb) {
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// Mask of the pixels of the picked colour, OR-pooled by `factor`.
function buildColorMask({ width, height, data }, picked, factor) {
  const W = Math.ceil(width / factor);
  const H = Math.ceil(height / factor);
  const mask = new Uint8Array(W * H);
  const pr = 255 - picked[0];
  const pg = 255 - picked[1];
  const pb = 255 - picked[2];
  const pNorm2 = pr * pr + pg * pg + pb * pb;
  const min2 = STRENGTH_MIN * STRENGTH_MIN * pNorm2;
  const maxNorm = STRENGTH_MAX * Math.sqrt(pNorm2) + 20;
  const max2 = maxNorm * maxNorm;
  const pNorm = Math.sqrt(pNorm2);
  const greyDistance = Math.sqrt(
    Math.max(0, 2 - (2 * (pr + pg + pb)) / (pNorm * Math.sqrt(3)))
  );
  const hueTolerance = Math.max(
    HUE_TOLERANCE_MIN,
    HUE_TOLERANCE_RATIO * greyDistance
  );
  const cosMin = 1 - (hueTolerance * hueTolerance) / 2;
  const cos2 = cosMin * cosMin;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / factor) * W;
    let i = y * width * 4;
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i + 3] < 128) continue;
      const r = 255 - data[i];
      const g = 255 - data[i + 1];
      const b = 255 - data[i + 2];
      const norm2 = r * r + g * g + b * b;
      if (norm2 < min2 || norm2 > max2) continue;
      const dot = r * pr + g * pg + b * pb;
      if (dot <= 0 || dot * dot < cos2 * norm2 * pNorm2) continue;
      mask[row + Math.floor(x / factor)] = 1;
    }
  }
  return { mask, W, H };
}

// ---------------------------------------------------------------------------
// morphology (square structuring element of half-size r, separable)
// ---------------------------------------------------------------------------

// grow: true = dilation, false = erosion (the outside of the image counts
// as set, so a zone touching the border is not eaten).
function boxMorph(src, W, H, r, grow) {
  if (r <= 0) return src;
  const tmp = new Uint8Array(W * H);
  const out = new Uint8Array(W * H);
  const pass = (from, to, length, lines, stride, lineStride) => {
    for (let l = 0; l < lines; l++) {
      const base = l * lineStride;
      let count = 0;
      // window [k - r, k + r] clipped to the line
      for (let k = 0; k < Math.min(r, length); k++)
        count += from[base + k * stride];
      for (let k = 0; k < length; k++) {
        if (k + r < length) count += from[base + (k + r) * stride];
        if (k - r - 1 >= 0) count -= from[base + (k - r - 1) * stride];
        const size = Math.min(length - 1, k + r) - Math.max(0, k - r) + 1;
        to[base + k * stride] = grow
          ? count > 0
            ? 1
            : 0
          : count === size
            ? 1
            : 0;
      }
    }
  };
  pass(src, tmp, W, H, 1, W);
  pass(tmp, out, H, W, W, 1);
  return out;
}

const dilate = (m, W, H, r) => boxMorph(m, W, H, r, true);
const erode = (m, W, H, r) => boxMorph(m, W, H, r, false);
const close = (m, W, H, r) => erode(dilate(m, W, H, r), W, H, r);
const open = (m, W, H, r) => dilate(erode(m, W, H, r), W, H, r);

// ---------------------------------------------------------------------------
// runs
// ---------------------------------------------------------------------------

// Calls onRun(start index, length, stride) for every run of set pixels along
// the rows (horizontal = true) or the columns; onGap(length) for the gap
// between two consecutive runs of a line.
function forEachRun(mask, W, H, horizontal, onRun, onGap) {
  const lines = horizontal ? H : W;
  const length = horizontal ? W : H;
  const stride = horizontal ? 1 : W;
  const lineStride = horizontal ? W : 1;
  for (let l = 0; l < lines; l++) {
    const base = l * lineStride;
    let runStart = -1;
    let lastEnd = -1;
    for (let k = 0; k <= length; k++) {
      const set = k < length && mask[base + k * stride] === 1;
      if (set && runStart < 0) {
        runStart = k;
        if (lastEnd >= 0 && onGap) onGap(k - lastEnd);
      } else if (!set && runStart >= 0) {
        onRun(base + runStart * stride, k - runStart, stride);
        lastEnd = k;
        runStart = -1;
      }
    }
  }
}

// Mask of the pixels lying on a horizontal or vertical run of at least
// `minRun` pixels, the gaps of `bridge` pixels or less being part of the run
// (and of the result).
function markLongRuns(mask, W, H, minRun, bridge) {
  const out = new Uint8Array(W * H);
  for (const horizontal of [true, false]) {
    const lines = horizontal ? H : W;
    const length = horizontal ? W : H;
    const stride = horizontal ? 1 : W;
    const lineStride = horizontal ? W : 1;
    for (let l = 0; l < lines; l++) {
      const base = l * lineStride;
      let start = -1;
      let last = -1;
      for (let k = 0; k <= length; k++) {
        const set = k < length && mask[base + k * stride] === 1;
        if (set) {
          if (start < 0) start = k;
          last = k;
        } else if (start >= 0 && (k === length || k - last > bridge)) {
          if (last - start + 1 >= minRun) {
            for (let q = start; q <= last; q++) out[base + q * stride] = 1;
          }
          start = -1;
        }
      }
    }
  }
  return out;
}

// Mask of the bands no stroke crosses. Inside a hatched zone a row / column
// meets a stroke at every hatch spacing: a run of `minRun` pixels or more
// WITHOUT any pixel of the colour is a band (or the outside). The `trim`
// pixels next to the stroke ending the run are spared — the zone may reach
// that far past its last stroke (a door, the rim of a hole); a run ending
// at an outline or at the image border is not trimmed.
function markStrokeFreeBands(mask, outline, W, H, minRun, trim) {
  const out = new Uint8Array(W * H);
  for (const horizontal of [true, false]) {
    const lines = horizontal ? H : W;
    const length = horizontal ? W : H;
    const stride = horizontal ? 1 : W;
    const lineStride = horizontal ? W : 1;
    for (let l = 0; l < lines; l++) {
      const base = l * lineStride;
      let start = 0;
      for (let k = 0; k <= length; k++) {
        if (k < length && !mask[base + k * stride]) continue;
        if (k - start >= minRun) {
          // (the pixel ending the run: a stroke, or an outline / the border)
          const isStroke = (i) =>
            i >= 0 && i < length && !outline[base + i * stride];
          const from = isStroke(start - 1) ? start + trim : start;
          const to = isStroke(k) ? k - trim : k;
          for (let q = from; q < to; q++) out[base + q * stride] = 1;
        }
        start = k + 1;
      }
    }
  }
  return out;
}

function medianOfHistogram(histogram, total) {
  let acc = 0;
  for (let v = 0; v < histogram.length; v++) {
    acc += histogram[v];
    if (acc * 2 >= total) return v;
  }
  return 0;
}

// Median length of the runs of the mask along the rows.
function medianRunLength(mask, W, H) {
  const histogram = new Uint32Array(W + 1);
  let total = 0;
  forEachRun(mask, W, H, true, (start, length) => {
    histogram[length]++;
    total++;
  });
  return total ? medianOfHistogram(histogram, total) : 0;
}

// Most frequent gap (2..maxGap) between two runs along the rows / columns:
// { gap, count }.
function dominantGap(mask, W, H, horizontal, maxGap) {
  const histogram = new Float64Array(maxGap + 2);
  forEachRun(
    mask,
    W,
    H,
    horizontal,
    () => {},
    (gap) => {
      if (gap >= 2 && gap <= maxGap) histogram[gap]++;
    }
  );
  let best = 0;
  let bestCount = 0;
  for (let g = 2; g <= maxGap; g++) {
    // hatch gaps vary by a pixel from a row to the next: 3-bin window
    const count = histogram[g - 1] + histogram[g] + histogram[g + 1];
    if (count > bestCount) {
      bestCount = count;
      best = g;
    }
  }
  return { gap: best, count: bestCount };
}

// ---------------------------------------------------------------------------
// components
// ---------------------------------------------------------------------------

// 4-connected components of the mask: { labels (Int32Array, 0 = none),
// areas (index = label) }.
function labelComponents(mask, W, H) {
  const labels = new Int32Array(W * H);
  const areas = [0];
  const stack = new Int32Array(W * H);
  let next = 0;
  for (let start = 0; start < W * H; start++) {
    if (!mask[start] || labels[start]) continue;
    next++;
    let area = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = next;
    while (top > 0) {
      const p = stack[--top];
      area++;
      const x = p % W;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) {
        labels[p - 1] = next;
        stack[top++] = p - 1;
      }
      if (x < W - 1 && mask[p + 1] && !labels[p + 1]) {
        labels[p + 1] = next;
        stack[top++] = p + 1;
      }
      if (p >= W && mask[p - W] && !labels[p - W]) {
        labels[p - W] = next;
        stack[top++] = p - W;
      }
      if (p < W * (H - 1) && mask[p + W] && !labels[p + W]) {
        labels[p + W] = next;
        stack[top++] = p + W;
      }
    }
    areas.push(area);
  }
  return { labels, areas };
}

// Kept labels spread over the neighbouring `allowed` pixels (8 neighbours: a
// corner of the outline is one diagonal step away), `steps` times. A pixel
// reached by two labels goes to the first one.
function growLabels(labels, keep, allowed, W, H, steps) {
  let frontier = [];
  for (let p = 0; p < W * H; p++) {
    if (labels[p] && keep[labels[p]]) frontier.push(p);
  }
  for (let step = 0; step < steps && frontier.length; step++) {
    const nextFrontier = [];
    for (const p of frontier) {
      const label = labels[p];
      const x = p % W;
      const y = (p - x) / W;
      for (let dy = -1; dy <= 1; dy++) {
        if (y + dy < 0 || y + dy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= W || (dx === 0 && dy === 0)) continue;
          const q = p + dy * W + dx;
          if (!allowed[q]) continue;
          if (labels[q] && keep[labels[q]]) continue;
          labels[q] = label;
          nextFrontier.push(q);
        }
      }
    }
    frontier = nextFrontier;
  }
}

// ---------------------------------------------------------------------------
// detection
// ---------------------------------------------------------------------------

// Rooms: half-width (cells) of the opening that cuts the passages narrower
// than a door, and smallest room area (cells²). `fallback`: the half-width
// without scale.
function getRoomSizes(room, W, H, fallback) {
  const maxRadius = Math.round(0.03 * Math.max(W, H));
  if (!room.meterByCell) {
    return { radius: Math.min(maxRadius, fallback), minArea: 0 };
  }
  return {
    radius: Math.max(
      2,
      Math.min(maxRadius, Math.round(ROOM_MIN_WIDTH_M / 2 / room.meterByCell))
    ),
    minArea: ROOM_MIN_AREA_M2 / room.meterByCell ** 2,
  };
}

// Rooms never touch: the pixels of a kept label next to another kept label
// (8 neighbours) are released on both sides.
function separateLabels(labels, keep, W, H) {
  const released = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const label = labels[p];
      if (!label || !keep[label]) continue;
      let touches = false;
      for (let dy = -1; dy <= 1 && !touches; dy++) {
        if (y + dy < 0 || y + dy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= W) continue;
          const other = labels[p + dy * W + dx];
          if (other && other !== label && keep[other]) {
            touches = true;
            break;
          }
        }
      }
      if (touches) released.push(p);
    }
  }
  for (const p of released) labels[p] = 0;
}

// Rooms of a hatched plan: a room is usually drawn as ONE closed outline
// around its hatch. The areas enclosed by the outlines (components of what
// the outlines, thickened by a pixel against leaks, leave free) are compared
// with the zones found so far (`labels` / `keep`, cut at the door-wide
// passages — parts narrower than a door are missing from them):
//   - an enclosed area holding one zone (or none) and carrying hatch IS the
//     room: it replaces the zone, narrow parts included;
//   - an enclosed area holding several zones leaks, or groups rooms: the
//     zones are kept as they are;
//   - the area open to the image border is the outside: zones without a
//     closed outline are kept as they are.
// `labels` and `keep` are updated in place (new labels appended). Returns
// the thickened outline mask. The stroke-free `bands` are never part of an
// enclosed area.
function adoptOutlinedRooms({
  labels,
  keep,
  outline,
  bands,
  hatch,
  W,
  H,
  minArea,
  minDensity,
}) {
  const barrier = dilate(outline, W, H, 1);
  const free = barrier.map((v, p) => (v || bands[p] ? 0 : 1));
  const { labels: areaOf, areas } = labelComponents(free, W, H);
  const count = areas.length;
  const hatchCount = new Float64Array(count);
  const open = new Uint8Array(count); // touches the image border
  // zone held by each area: 0 none, -1 several
  const zoneOf = new Int32Array(count);
  // area holding each zone: 0 none, -1 several
  const areaOfZone = new Int32Array(keep.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const area = areaOf[p];
      if (!area) continue;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) open[area] = 1;
      if (hatch[p]) hatchCount[area]++;
      const zone = labels[p];
      if (!zone || !keep[zone]) continue;
      if (zoneOf[area] === 0) zoneOf[area] = zone;
      else if (zoneOf[area] !== zone) zoneOf[area] = -1;
      if (areaOfZone[zone] === 0) areaOfZone[zone] = area;
      else if (areaOfZone[zone] !== area) areaOfZone[zone] = -1;
    }
  }

  const base = keep.length;
  const adopted = new Uint8Array(count);
  for (let area = 1; area < count; area++) {
    const zone = zoneOf[area];
    if (open[area] || zone === -1) continue;
    if (zone > 0 && areaOfZone[zone] !== area) continue;
    if (areas[area] < minArea) continue;
    if (hatchCount[area] / areas[area] < minDensity) continue;
    adopted[area] = 1;
    if (zone > 0) keep[zone] = false;
  }
  for (let area = 0; area < count; area++) keep.push(adopted[area] === 1);
  for (let p = 0; p < W * H; p++) {
    const area = areaOf[p];
    if (area && adopted[area]) labels[p] = base + area;
  }
  return barrier;
}

function detectPlainZones({ mask, W, H }, room) {
  const minSide = Math.max(8, Math.round(0.006 * Math.max(W, H)));
  const sizes = room ? getRoomSizes(room, W, H, 2 * minSide) : null;
  const filled = open(close(mask, W, H, 1), W, H, sizes?.radius ?? 2);
  const { labels, areas } = labelComponents(filled, W, H);
  const minArea = Math.max(minSide ** 2, sizes?.minArea ?? 0);
  const keep = areas.map((area, label) => label > 0 && area >= minArea);
  if (!keep.some(Boolean)) return { labels: null, reason: "NO_ZONE" };
  return { labels, keep, minHoleArea: minSide ** 2 };
}

function detectHatchedZones({ mask, W, H }, room) {
  // 1. outlines (long horizontal / vertical runs) vs hatch strokes
  const thickness = Math.max(1, medianRunLength(mask, W, H));
  const outlineRun = Math.max(10, 5 * thickness + 2);
  // an anti-aliased outline crossed by the hatch strokes comes in pieces:
  // gaps of a pixel or two are bridged (never as much as the hatch spacing)
  const maxGap = Math.max(16, Math.round(0.05 * Math.max(W, H)));
  const rawGap = Math.min(
    dominantGap(mask, W, H, true, maxGap).gap || maxGap,
    dominantGap(mask, W, H, false, maxGap).gap || maxGap
  );
  const bridge = Math.max(0, Math.min(2, Math.floor((rawGap - 2) / 2)));
  const outline = markLongRuns(mask, W, H, outlineRun, bridge);
  // a short side of an outline (the end of a narrow recess) is no long run:
  // a run held by the outline at both ends, longer than a hatch stroke
  // crossing a line, is part of it
  const shortRun = 2 * thickness + 2;
  for (let pass = 0; pass < 2; pass++) {
    for (const horizontal of [true, false]) {
      forEachRun(mask, W, H, horizontal, (start, length, stride) => {
        if (length < shortRun || length >= outlineRun) return;
        if (!outline[start] || !outline[start + (length - 1) * stride]) return;
        for (let k = 0; k < length; k++) outline[start + k * stride] = 1;
      });
    }
  }
  // the anti-aliased rim of an outline comes as short broken runs along it:
  // not hatch strokes
  const outlineRim = dilate(outline, W, H, Math.min(3, thickness));
  const hatch = new Uint8Array(W * H);
  let hatchCount = 0;
  for (let p = 0; p < W * H; p++) {
    if (mask[p] && !outlineRim[p]) {
      hatch[p] = 1;
      hatchCount++;
    }
  }
  if (hatchCount === 0) return { labels: null, reason: "NO_HATCH" };

  // 2. hatch spacing
  const gapH = dominantGap(hatch, W, H, true, maxGap);
  const gapV = dominantGap(hatch, W, H, false, maxGap);
  const gaps = [gapH, gapV].filter((g) => g.count >= 20);
  if (gaps.length === 0) return { labels: null, reason: "NO_HATCH" };
  const gap = Math.min(...gaps.map((g) => g.gap));
  const radius = Math.ceil(gap / 2) + 1;

  // 3. fill (outlines included: the corner between the last stroke and the
  //    outline is filled too), 4. cut along the outlines and drop what
  //    carries no hatch
  const filled = close(mask, W, H, radius);
  // a zone is hatched everywhere: a band no stroke crosses (a wall between
  // two hatched rooms, narrower than the hatch spacing) is not part of it
  const widestGap = Math.max(...gaps.map((g) => g.gap));
  // (a band is at least 3 pixels wide: a lone row / column slipping between
  // the strokes of a narrow passage is not one)
  const bands = open(
    markStrokeFreeBands(
      mask,
      outline,
      W,
      H,
      Math.ceil(BAND_GAP_RATIO * widestGap),
      widestGap
    ),
    W,
    H,
    1
  );
  for (let p = 0; p < W * H; p++) if (outline[p] || bands[p]) filled[p] = 0;
  const sizes = room ? getRoomSizes(room, W, H, gap) : null;
  const cleaned = open(
    filled,
    W,
    H,
    Math.max(sizes?.radius ?? 0, Math.min(6, Math.max(2, thickness)))
  );
  const { labels, areas } = labelComponents(cleaned, W, H);
  const hatchByLabel = new Float64Array(areas.length);
  for (let p = 0; p < W * H; p++) {
    if (hatch[p] && labels[p]) hatchByLabel[labels[p]]++;
  }
  const strokeRun = Math.max(1, medianRunLength(hatch, W, H));
  const expectedDensity = strokeRun / (strokeRun + gap);
  const minArea = Math.max((2 * gap) ** 2, sizes?.minArea ?? 0);
  const keep = areas.map(
    (area, label) =>
      label > 0 &&
      area >= minArea &&
      hatchByLabel[label] / area >= 0.3 * expectedDensity
  );
  // rooms: the closed outline of a room is its polygon
  let allowed = mask;
  const steps = Math.min(8, thickness + 1);
  if (room) {
    const barrier = adoptOutlinedRooms({
      labels,
      keep,
      outline,
      bands,
      hatch,
      W,
      H,
      minArea: (2 * gap) ** 2,
      minDensity: 0.3 * expectedDensity,
    });
    // first over the free pixel left inside the thickened outline, then
    // over the outline itself — never past it
    growLabels(labels, keep, barrier, W, H, 1);
    allowed = mask.map((v, p) => (v || outline[p] ? 1 : 0));
  }
  if (!keep.some(Boolean)) return { labels: null, reason: "NO_ZONE" };

  // 5. back over the outline
  growLabels(labels, keep, allowed, W, H, steps);
  return { labels, keep, minHoleArea: (1.5 * gap) ** 2, thickness };
}

// ---------------------------------------------------------------------------
// contours
// ---------------------------------------------------------------------------

const TOP = 1;
const RIGHT = 2;
const BOTTOM = 4;
const LEFT = 8;
// directions: 0 right, 1 down, 2 left, 3 up (clockwise on screen, the zone
// on the right-hand side)
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

// Boundary loops of every kept label, followed on the pixel-corner lattice:
// outer rings and holes → zones in source-image px.
function traceZones(
  { labels, keep, minHoleArea, thickness, rooms },
  { W, H },
  factor
) {
  const at = (x, y) =>
    x < 0 || y < 0 || x >= W || y >= H ? 0 : labels[y * W + x];
  const visited = new Uint8Array(W * H);

  // Does a boundary edge of `label` leave corner (vx, vy) in direction `dir`?
  // Returns the owning pixel index and side bit, or null.
  const edgeFrom = (label, vx, vy, dir) => {
    let px;
    let py;
    let ox;
    let oy;
    let side;
    if (dir === 0) [px, py, ox, oy, side] = [vx, vy, vx, vy - 1, TOP];
    else if (dir === 1) [px, py, ox, oy, side] = [vx - 1, vy, vx, vy, RIGHT];
    else if (dir === 2)
      [px, py, ox, oy, side] = [vx - 1, vy - 1, vx - 1, vy, BOTTOM];
    else [px, py, ox, oy, side] = [vx, vy - 1, vx - 1, vy - 1, LEFT];
    if (at(px, py) !== label || at(ox, oy) === label) return null;
    return { index: py * W + px, side };
  };

  const traceLoop = (label, startX, startY, startDir) => {
    const points = [];
    let x = startX;
    let y = startY;
    let dir = startDir;
    let previousDir = -1;
    for (;;) {
      const edge = edgeFrom(label, x, y, dir);
      visited[edge.index] |= edge.side;
      if (dir !== previousDir) points.push({ x, y });
      previousDir = dir;
      x += DX[dir];
      y += DY[dir];
      if (x === startX && y === startY) break;
      // right turn first: keeps to the same pixel at a diagonal contact
      // (4-connected zones)
      const candidates = [(dir + 1) % 4, dir, (dir + 3) % 4];
      dir = candidates.find((d) => edgeFrom(label, x, y, d));
      if (dir === undefined) break;
    }
    // the start corner may sit in the middle of a straight side
    if (points.length > 2 && previousDir === startDir) points.shift();
    return points;
  };

  const ringsByLabel = new Map();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const label = labels[y * W + x];
      if (!label || !keep[label]) continue;
      const index = y * W + x;
      const starts = [
        [TOP, x, y, 0],
        [RIGHT, x + 1, y, 1],
        [BOTTOM, x + 1, y + 1, 2],
        [LEFT, x, y + 1, 3],
      ];
      for (const [side, vx, vy, dir] of starts) {
        if (visited[index] & side) continue;
        if (!edgeFrom(label, vx, vy, dir)) continue;
        const ring = traceLoop(label, vx, vy, dir);
        if (ring.length < 4) continue;
        if (!ringsByLabel.has(label)) ringsByLabel.set(label, []);
        ringsByLabel.get(label).push(ring);
      }
    }
  }

  // staircases of the slanted sides and anti-aliasing wobble of the others
  const tolerance = Math.max(2, Math.min(4, (thickness ?? 1) / 2 + 1));
  const toImage = (ring) =>
    (rooms
      ? rectifyRing(ring, rooms.maxJog)
      : simplifyRing(ring, tolerance)
    ).map((p) => ({
      x: p.x * factor,
      y: p.y * factor,
    }));
  const zones = [];
  for (const rings of ringsByLabel.values()) {
    // clockwise on screen (positive area, y down) = outer ring, the others
    // are holes. A zone is one component, but the outline pixels it grew
    // over may only touch it by a corner (rings of their own): the largest
    // ring is the zone.
    let outer = null;
    let outerArea = 0;
    for (const ring of rings) {
      const area = signedArea(ring);
      if (area > outerArea) {
        outer = ring;
        outerArea = area;
      }
    }
    if (!outer) continue;
    const points = toImage(outer);
    if (points.length < 3) continue;
    const cuts = rings
      .filter((ring) => ring !== outer && -signedArea(ring) >= minHoleArea)
      .map((ring) => ({ points: toImage(ring) }))
      .filter(
        (cut) =>
          cut.points.length >= 3 &&
          Math.abs(signedArea(cut.points)) >= (minHoleArea * factor ** 2) / 2
      );
    zones.push({ points, cuts });
  }
  return zones;
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

// RDP on a closed ring: split at two far-apart vertices (the one farthest
// from the centroid — a real corner rather than a wobble of the contour —
// and the one farthest from it), simplify each half, then square the result.
function simplifyRing(ring, tolerance) {
  if (ring.length <= 4) return ring;
  const farthestFrom = (cx, cy) => {
    let best = 0;
    let bestD2 = -1;
    for (let i = 0; i < ring.length; i++) {
      const d2 = (ring[i].x - cx) ** 2 + (ring[i].y - cy) ** 2;
      if (d2 > bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  };
  const cx = ring.reduce((sum, p) => sum + p.x, 0) / ring.length;
  const cy = ring.reduce((sum, p) => sum + p.y, 0) / ring.length;
  const start = farthestFrom(cx, cy);
  const rotated = [...ring.slice(start), ...ring.slice(0, start)];
  ring = rotated;
  const far = farthestFrom(ring[0].x, ring[0].y);
  const first = simplifyPolylineRdp(ring.slice(0, far + 1), tolerance);
  const second = simplifyPolylineRdp([...ring.slice(far), ring[0]], tolerance);
  return squareRing([...first.slice(0, -1), ...second.slice(0, -1)], tolerance);
}

// Squares a simplified ring: the sides within `tolerance` of the horizontal
// / vertical become exactly so, and the short chamfer the anti-aliasing
// leaves between a horizontal and a vertical side becomes their corner.
// Slanted sides are left as they are.
function squareRing(ring, tolerance) {
  const axisOf = (a, b) => {
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    // (a long side may drift by 2 % more: about 1°)
    if (dy <= tolerance + 0.02 * dx && dx > 3 * tolerance) return "H";
    if (dx <= tolerance + 0.02 * dy && dy > 3 * tolerance) return "V";
    return null;
  };

  // 1. chamfers → corners
  let points = ring;
  for (let pass = 0; pass < 2 && points.length > 4; pass++) {
    const n = points.length;
    const kept = [];
    const dropped = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (dropped[i]) continue;
      const a = points[i];
      const b = points[(i + 1) % n];
      const before = axisOf(points[(i - 1 + n) % n], a);
      const after = axisOf(b, points[(i + 2) % n]);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const isChamfer =
        !axisOf(a, b) &&
        length <= 3 * tolerance &&
        before &&
        after &&
        before !== after &&
        !dropped[(i + 1) % n];
      if (!isChamfer) {
        kept.push(a);
        continue;
      }
      kept.push(before === "H" ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
      dropped[(i + 1) % n] = 1;
    }
    // the chamfer closing the ring drops the first vertex, already pushed
    points = dropped[0] ? kept.slice(1) : kept;
  }

  // 2. axis-aligned sides: one coordinate per side
  const n = points.length;
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const axis = axisOf(points[i], points[j]);
    if (axis === "H") {
      const y = Math.round((points[i].y + points[j].y) / 2);
      out[i].y = y;
      out[j].y = y;
    } else if (axis === "V") {
      const x = Math.round((points[i].x + points[j].x) / 2);
      out[i].x = x;
      out[j].x = x;
    }
  }
  return out.filter((p, i) => {
    const q = out[(i + 1) % n];
    return p.x !== q.x || p.y !== q.y;
  });
}

// Rooms: the pixel contour (horizontal / vertical steps only) made into a
// clean rectilinear ring — every jog, i.e. a step no longer than `maxJog`
// between two sides perpendicular to it, is flattened, the smallest ones
// first: the shorter of its two neighbours moves onto the line of the longer
// one. A slanted side comes out as stairs of more than `maxJog`.
function rectifyRing(ring, maxJog) {
  const n = ring.length;
  if (n <= 4) return ring;
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const next = ring.map((_, i) => (i + 1) % n);
  const prev = ring.map((_, i) => (i - 1 + n) % n);
  let count = n;
  let head = 0;
  const remove = (i) => {
    next[prev[i]] = next[i];
    prev[next[i]] = prev[i];
    if (head === i) head = next[i];
    count--;
  };
  // drops `i` when it doubles its successor or sits on a straight line
  const tidy = (i) => {
    if (count <= 4) return false;
    const q = prev[i];
    const r = next[i];
    const doubled = xs[i] === xs[r] && ys[i] === ys[r];
    const straight =
      (xs[q] === xs[i] && xs[i] === xs[r]) ||
      (ys[q] === ys[i] && ys[i] === ys[r]);
    if (!doubled && !straight) return false;
    remove(i);
    return true;
  };

  for (let jog = 1; jog <= maxJog; jog++) {
    let changed = true;
    while (changed && count > 4) {
      changed = false;
      let a = head;
      for (let visited = 0; visited < count && count > 4; visited++) {
        const b = next[a];
        const before = prev[a];
        const after = next[b];
        const vertical = xs[a] === xs[b];
        const length = Math.abs(xs[b] - xs[a]) + Math.abs(ys[b] - ys[a]);
        const isJog =
          length > 0 &&
          length <= jog &&
          (vertical
            ? ys[before] === ys[a] && ys[after] === ys[b]
            : ys[a] === ys[b] && xs[before] === xs[a] && xs[after] === xs[b]);
        if (!isJog) {
          a = b;
          continue;
        }
        const lengthBefore =
          Math.abs(xs[a] - xs[before]) + Math.abs(ys[a] - ys[before]);
        const lengthAfter =
          Math.abs(xs[after] - xs[b]) + Math.abs(ys[after] - ys[b]);
        if (lengthBefore >= lengthAfter) {
          if (vertical) ys[after] = ys[a];
          else xs[after] = xs[a];
        } else if (vertical) ys[before] = ys[b];
        else xs[before] = xs[b];
        remove(a);
        remove(b);
        // the moved side may now double / prolong its neighbours
        let cursor = before;
        for (let k = 0; k < 4 && count > 4; k++) {
          const following = next[cursor];
          if (tidy(cursor)) cursor = prev[following];
          else cursor = following;
        }
        changed = true;
        // resume a few (live) vertices back: their sides changed
        a = cursor;
        for (let k = 0; k < 6; k++) a = prev[a];
      }
    }
  }

  const out = [];
  let i = head;
  for (let k = 0; k < count; k++) {
    out.push({ x: xs[i], y: ys[i] });
    i = next[i];
  }
  return out;
}
