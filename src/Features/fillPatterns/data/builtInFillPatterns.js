import buildLatticePattern, {
  getLatticeTriangle,
} from "../utils/buildLatticePattern.js";

// Patterns shipped with the app. Units: mm on the sheet.
// `key` is also the pattern name written in the DXF HATCH.

const HATCH_SPACING = 3;

const hatch = (angle) => ({
  angle,
  x: 0,
  y: 0,
  dx: 0,
  dy: HATCH_SPACING,
  dashes: [],
});

// « Béton »: small triangles (aggregates) and dots (sand) in a 20 mm tile.
const CONCRETE = buildLatticePattern({
  tileSize: 20,
  segments: [
    ...getLatticeTriangle({ x: 2.5, y: 3, v1: [1, 0], m1: 2, v2: [1, 2], s: 0.9 }),
    ...getLatticeTriangle({ x: 13, y: 6.5, v1: [1, 1], v2: [2, -1], s: 0.8 }),
    ...getLatticeTriangle({ x: 7, y: 13, v1: [0, 1], m1: 2, v2: [2, 1], s: 0.8 }),
    ...getLatticeTriangle({ x: 16, y: 16.5, v1: [1, 0], m1: 2, v2: [1, -2], s: 0.7 }),
    ...getLatticeTriangle({ x: 4.5, y: 17, v1: [2, 1], v2: [-1, 2], s: 0.7 }),
  ],
  dots: [
    [0.8, 9.2],
    [5.6, 7.4],
    [9.3, 2.1],
    [10.8, 9.6],
    [15.2, 2.8],
    [18.4, 8.9],
    [1.9, 13.6],
    [11.9, 15.1],
    [14.3, 11.2],
    [9.2, 18.3],
    [18.8, 18.6],
    [6.4, 10.9],
    [17.1, 12.4],
    [12.6, 0.9],
  ],
});

// « Béton armé »: the concrete marks under a 45° hatch whose spacing makes
// it repeat with the 20 mm tile (2 lines per tile).
const REINFORCED_HATCH = {
  angle: 45,
  x: 0,
  y: 0,
  dx: 0,
  dy: 20 / (2 * Math.SQRT2),
  dashes: [],
};

const BUILT_IN_FILL_PATTERNS = [
  { key: "KRTO_HACH_45", name: "Hachures 45°", lines: [hatch(45)] },
  { key: "KRTO_HACH_135", name: "Hachures 135°", lines: [hatch(135)] },
  {
    key: "KRTO_HACH_CROISEES",
    name: "Hachures croisées",
    lines: [hatch(45), hatch(135)],
  },
  { key: "KRTO_QUADRILLAGE", name: "Quadrillage", lines: [hatch(0), hatch(90)] },
  { key: "KRTO_BETON", name: "Béton", ...CONCRETE },
  {
    key: "KRTO_BETON_ARME",
    name: "Béton armé",
    lines: [REINFORCED_HATCH, ...CONCRETE.lines],
    tile: {
      ...CONCRETE.tile,
      // the 45° hatch, cut at the borders of the tile
      segments: [
        ...CONCRETE.tile.segments,
        [0, 0, 20, 20],
        [10, 0, 20, 10],
        [0, 10, 10, 20],
      ],
    },
  },
  {
    key: "KRTO_POINTILLES",
    name: "Pointillés",
    lines: [{ angle: 0, x: 0, y: 0, dx: 2, dy: 2, dashes: [0, -4] }],
  },
];

export default BUILT_IN_FILL_PATTERNS;

export const BUILT_IN_FILL_PATTERN_BY_KEY = Object.fromEntries(
  BUILT_IN_FILL_PATTERNS.map((pattern) => [pattern.key, pattern])
);

// Patterns exported in place of the two historical screen-size hatchings
// (fillType HATCHING / HATCHING_LEFT), which have no real-world size.
export const LEGACY_HATCHING_PATTERN_KEYS = {
  HATCHING: "KRTO_HACH_45",
  HATCHING_LEFT: "KRTO_HACH_135",
};
