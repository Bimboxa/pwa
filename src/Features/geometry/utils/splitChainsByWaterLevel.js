import { findGuideEdgeForSubEdge } from "./classifyRingByGuideEdges.js";

// Heights are rounded before run-grouping so float noise never fragments a
// run into spurious single-segment VCT annotations.
const HEIGHT_ROUND = 1e4;

function roundHeight(h) {
  return Math.round(h * HEIGHT_ROUND) / HEIGHT_ROUND;
}

// Two tops closer than this (meters) are the same top.
const TOP_EPS = 1e-3;

// Absolute top of the guide wall at the projection of `p` on the guide edge.
// Edges without per-end tops (topA / topB) have the constant `fallbackTop`.
// A contour running at a distance d from the guide (inner face of a wall
// drawn on its axis) meets the next wall d before the guide vertex: the
// abscissa is rescaled over [d, L − d] so the contour corner gets the top of
// the guide vertex itself, and the top stays continuous around the corner.
function guideTopAt(edge, p, fallbackTop) {
  if (!Number.isFinite(edge.topA) || !Number.isFinite(edge.topB)) {
    return fallbackTop;
  }
  const dx = edge.bx - edge.ax;
  const dy = edge.by - edge.ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return Math.max(edge.topA, edge.topB);
  const s = ((p.x - edge.ax) * dx + (p.y - edge.ay) * dy) / len;
  const d = Math.abs((p.x - edge.ax) * dy - (p.y - edge.ay) * dx) / len;
  const span = len - 2 * d;
  const t =
    span > 1e-6
      ? Math.max(0, Math.min(1, (s - d) / span))
      : Math.max(0, Math.min(1, s / len));
  return edge.topA + t * (edge.topB - edge.topA);
}

/**
 * Classify one sub-edge against the water level and return its emission
 * class, or null when the segment must be dropped (polygon floor at or above
 * the water level, or wall top at or below the floor). Heights are measured
 * from the polygon floor (fallback.bottomZ); a matching guide provides the
 * absolute wall top (bottomZ + wallHeight).
 *
 * The wall reference comes from the adjacent guide edge when one matches
 * (enriched with bottomZ / wallHeight), else from the polygon fallback.
 * Unknown wall height (all fallbacks null) is treated as an emerging wall:
 * capped at the water level, no RTP.
 */
function classifySegment(
  a,
  b,
  waterRel,
  guideEdges,
  tolPx,
  fallback,
  fullHeightMargin,
  passthroughHeight
) {
  const edge = guideEdges.length
    ? findGuideEdgeForSubEdge(a, b, guideEdges, tolPx)
    : null;
  // The VCT foot is the polygon floor (the emitted annotation sits at
  // polygon.offsetZ): a guide wall whose base lies below that floor is
  // buried there and must not lengthen the VCT. The guide only provides the
  // wall TOP (absolute); heights are measured from the floor.
  const floor = fallback.bottomZ;
  const wallBottom = edge ? (edge.bottomZ ?? 0) : floor;
  const wallHeight = (edge ? edge.wallHeight : null) ?? fallback.wallHeight;
  const wallTop =
    wallHeight != null
      ? (edge && edge.wallHeight != null ? wallBottom : floor) + wallHeight
      : null;

  // Full-height rule: the VCT climbs to the top of the wall it runs along,
  // minus the margin, whatever the water level; nothing rests on it (no RTP).
  // Only a real wall (matching guide with a height) is measured: with none,
  // the fallback height is kept as is. A guide whose top varies along its
  // length (per-vertex offsetTop → edge.topA / topB) gives the segment a
  // start and an end top instead of a single height.
  if (fullHeightMargin != null) {
    const hasWall = edge != null && edge.wallHeight != null;
    if (!hasWall) {
      if (wallTop == null) return { height: null, rtpEligible: false };
      if (wallTop <= floor) return null;
      return { height: roundHeight(wallTop - floor), rtpEligible: false };
    }
    const topAtA = guideTopAt(edge, a, wallTop) - fullHeightMargin - floor;
    const topAtB = guideTopAt(edge, b, wallTop) - fullHeightMargin - floor;
    if (topAtA <= 0 && topAtB <= 0) return null;
    const startTop = roundHeight(Math.max(topAtA, 0));
    const endTop = roundHeight(Math.max(topAtB, 0));
    if (Math.abs(startTop - endTop) <= TOP_EPS) {
      return { height: startTop, rtpEligible: false };
    }
    return {
      height: Math.max(startTop, endTop),
      startTop,
      endTop,
      rtpEligible: false,
    };
  }

  // Real top of the guide wall at the two ends of the segment (per-vertex
  // offsetTop included); null when no guide wall with a height matches.
  const ends = guideEndTops(edge, a, b, wallTop);
  const isSlanted = ends != null && Math.abs(ends.topA - ends.topB) > TOP_EPS;

  // No water level: the wall stops at its nominal top, or at the top of the
  // guide wall it runs along where that one is lower — slanted (sloped RTP
  // where the wall follows it, none above) or flat (horizontal RTP). Without
  // a measurable guide wall the height passes through verbatim.
  if (waterRel == null) {
    const cap = nominalCapLevel(fallback, passthroughHeight);
    if (ends == null || cap == null) {
      return { height: passthroughHeight, rtpEligible: true };
    }
    if (isSlanted) return slantedClass(ends, cap, floor);
    const flatTop = (ends.topA + ends.topB) / 2;
    // Guide wall lower than the nominal top (and above the floor): stop there.
    if (flatTop > floor + TOP_EPS && flatTop < cap - TOP_EPS) {
      return { height: roundHeight(flatTop - floor), rtpEligible: true };
    }
    return { height: passthroughHeight, rtpEligible: true };
  }

  if (floor >= waterRel) return null;
  // Slanted wall top: the VCT follows it, capped at the water level. An RTP
  // only exists along the top edge of the wall: sloped where the VCT follows
  // that edge, none where the wall emerges above the water.
  if (isSlanted) return slantedClass(ends, waterRel, floor);
  // Flat wall top (per-vertex offsets included when the guide carries them).
  const flatTop = ends != null ? (ends.topA + ends.topB) / 2 : wallTop;
  if (flatTop != null && flatTop <= floor) return null;
  if (flatTop != null && flatTop <= waterRel) {
    return { height: roundHeight(flatTop - floor), rtpEligible: true };
  }
  return { height: roundHeight(waterRel - floor), rtpEligible: false };
}

// Absolute tops of the guide wall at the ends of the sub-edge (a, b), or null
// when the edge carries no measurable wall (no guide, or no wall height).
function guideEndTops(edge, a, b, fallbackTop) {
  if (edge == null || edge.wallHeight == null || fallbackTop == null) {
    return null;
  }
  return {
    topA: guideTopAt(edge, a, fallbackTop),
    topB: guideTopAt(edge, b, fallbackTop),
  };
}

// Level (absolute) the wall stops at when no water level is given: the
// procedure height, else the fallback wall height, above the floor.
function nominalCapLevel(fallback, passthroughHeight) {
  const nominal = passthroughHeight ?? fallback.wallHeight;
  return nominal != null ? fallback.bottomZ + nominal : null;
}

// Class of a segment running along a slanted wall top, capped at `cap`
// (absolute). Flat when the wall stays above the cap over the whole segment
// (emerging wall: no RTP), else a start and an end top. A segment that
// follows the wall top over its whole length (wall at or below the cap) runs
// along the top edge of the wall: it carries a sloped RTP.
function slantedClass(ends, cap, floor) {
  const followsWallTop =
    ends.topA <= cap + TOP_EPS && ends.topB <= cap + TOP_EPS;
  const topAtA = Math.min(ends.topA, cap) - floor;
  const topAtB = Math.min(ends.topB, cap) - floor;
  if (topAtA <= 0 && topAtB <= 0) return null;
  const startTop = roundHeight(Math.max(topAtA, 0));
  const endTop = roundHeight(Math.max(topAtB, 0));
  if (Math.abs(startTop - endTop) <= TOP_EPS) {
    return { height: startTop, rtpEligible: false };
  }
  return {
    height: Math.max(startTop, endTop),
    startTop,
    endTop,
    rtpEligible: followsWallTop,
  };
}

/**
 * Insert a vertex where a slanted guide wall top crosses the cap level
 * (water level, or nominal top without water level), so the wall follows the
 * slanted top on one side and stays flat at the cap on the other. Returns
 * the chain itself when nothing is inserted (a cyclic chain keeps its
 * first === last reference either way).
 */
function splitChainAtCapCrossings(chain, cap, guideEdges, tolPx) {
  if (cap == null || guideEdges.length === 0) return chain;
  let out = null;
  for (let i = 0; i + 1 < chain.length; i++) {
    const a = chain[i];
    const b = chain[i + 1];
    out?.push(a);
    const edge = findGuideEdgeForSubEdge(a, b, guideEdges, tolPx);
    if (edge == null || edge.wallHeight == null) continue;
    const ends = guideEndTops(
      edge,
      a,
      b,
      (edge.bottomZ ?? 0) + edge.wallHeight
    );
    const da = ends.topA - cap;
    const db = ends.topB - cap;
    if (Math.abs(da) <= TOP_EPS || Math.abs(db) <= TOP_EPS) continue;
    if (da > 0 === db > 0) continue;
    const t = da / (da - db);
    if (!out) out = chain.slice(0, i + 1);
    out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  }
  if (!out) return chain;
  out.push(chain[chain.length - 1]);
  return out;
}

// Tops (above the polygon floor) at the two ends of a classified segment: a
// constant class has a single height, a variable one a start and an end top.
function startTopOf(c) {
  return c.startTop ?? c.height;
}
function endTopOf(c) {
  return c.endTop ?? c.height;
}

/**
 * True when `next` extends the run `prev` belongs to: same class for
 * constant-height segments; as soon as one of the two has a variable top, the
 * top must be continuous at their shared vertex.
 */
function continuesRun(prev, next) {
  if (prev === null || next === null) return prev === next;
  if (prev.rtpEligible !== next.rtpEligible) return false;
  if (prev.startTop == null && next.startTop == null) {
    return prev.height === next.height;
  }
  // RTP-bearing runs: a flat top (horizontal RTP) and a slanted one (sloped
  // RTP) never share a run, even when their tops meet.
  if (prev.rtpEligible && (prev.startTop == null) !== (next.startTop == null)) {
    return false;
  }
  const end = endTopOf(prev);
  const start = startTopOf(next);
  if (end == null || start == null) return false;
  return Math.abs(end - start) <= TOP_EPS;
}

// Run of consecutive segments. `tops` (one top per chain vertex, above the
// polygon floor) is only set when the top varies along the run; `height` is
// then its highest top.
function makeRun(chain, classes) {
  const first = classes[0];
  if (classes.every((c) => c.startTop == null)) {
    return { chain, height: first.height, rtpEligible: first.rtpEligible };
  }
  const tops = [startTopOf(first), ...classes.map(endTopOf)];
  return {
    chain,
    height: Math.max(...tops),
    rtpEligible: first.rtpEligible,
    tops,
  };
}

/**
 * Split exterior contour chains into constant-height runs against a water
 * level (cuvelage waterHeight option). Runs on the tessellated chains, BEFORE
 * the S-C-S arc re-fit (collapseChainArcs), so per-segment guide matching
 * sees plain segments; each returned run is re-fitted independently by the
 * caller.
 *
 * @param {Array<Array<{x,y}>>} chains - tessellated chains; a cyclic chain has
 *   chain[0] === chain[last] (same object reference)
 * @param {number|null} waterRel - water level relative to the baseMap
 *   (offsetZ space); null → strict passthrough (current behavior)
 * @param {Array<{ax,ay,bx,by,padPx?,bottomZ?,wallHeight?,topA?,topB?}>} guideEdges -
 *   enriched COTE:EXT guide edges (pixels); [] in non-guide mode. `topA` /
 *   `topB` = absolute wall top at each end (walls of variable height). A
 *   flat top lower than the nominal height stops the run there, without water
 *   level too (RTP-eligible). A
 *   slanted top (topA ≠ topB) is followed by the run in every mode: capped at
 *   the water level (or, without water level, at the nominal height), split
 *   where the top crosses that cap; RTP-eligible only where the run follows
 *   the wall top (wall at or below the cap), its `tops` then give the slope
 *   of the RTP
 * @param {number} tolPx - guide detection tolerance (pixels)
 * @param {number} fallbackBottomZ - wall bottom when no guide matches
 * @param {number|null} fallbackWallHeight - wall height when no guide matches
 * @param {number|null} passthroughHeight - height emitted verbatim when
 *   waterRel is null
 * @param {number|null} [fullHeightMargin] - "full height" option (meters,
 *   0 allowed): when set, every run takes the height (wall top − margin −
 *   floor) of the guide wall it runs along, is never RTP-eligible, and the
 *   water level is ignored; null → off. Along a guide wall whose top varies,
 *   the run carries `tops` (one top above the floor per chain vertex) and
 *   `height` is its highest top
 * @returns {{runs: Array<{chain, height, rtpEligible, tops?}>, splitOccurred: boolean}}
 *   `splitOccurred` is true when any segment was dropped or any chain yielded
 *   more than one run — a formerly closed ring can no longer auto-close.
 */
export default function splitChainsByWaterLevel({
  chains,
  waterRel,
  guideEdges,
  tolPx,
  fallbackBottomZ,
  fallbackWallHeight,
  passthroughHeight,
  fullHeightMargin = null,
}) {
  // Guide walls with a height are measured even without water level (the
  // runs stop at their top where it is lower than the nominal one): with
  // none, strict passthrough.
  const hasMeasuredGuide = guideEdges.some((e) => e.wallHeight != null);
  const hasSlantedGuide = guideEdges.some(
    (e) =>
      e.wallHeight != null &&
      Number.isFinite(e.topA) &&
      Number.isFinite(e.topB) &&
      Math.abs(e.topA - e.topB) > TOP_EPS
  );
  if (waterRel == null && fullHeightMargin == null && !hasMeasuredGuide) {
    return {
      runs: chains.map((chain) => ({
        chain,
        height: passthroughHeight,
        rtpEligible: true,
      })),
      splitOccurred: false,
    };
  }

  const fallback = {
    bottomZ: fallbackBottomZ ?? 0,
    wallHeight: fallbackWallHeight ?? null,
  };

  const runs = [];
  let splitOccurred = false;

  // Level the walls are capped at along a slanted wall top (full-height mode
  // has no cap: the wall follows the top everywhere).
  const capLevel =
    fullHeightMargin != null
      ? null
      : (waterRel ?? nominalCapLevel(fallback, passthroughHeight));

  for (const rawChain of chains) {
    if (!rawChain || rawChain.length < 2) continue;
    const chain = hasSlantedGuide
      ? splitChainAtCapCrossings(rawChain, capLevel, guideEdges, tolPx)
      : rawChain;

    const segClasses = [];
    for (let i = 0; i + 1 < chain.length; i++) {
      segClasses.push(
        classifySegment(
          chain[i],
          chain[i + 1],
          waterRel,
          guideEdges,
          tolPx,
          fallback,
          fullHeightMargin,
          passthroughHeight
        )
      );
    }

    const isCyclic = chain[0] === chain[chain.length - 1];
    const M = segClasses.length;
    // One single run: every segment extends the previous one (and, on a
    // closed loop, the first one extends the last one across the seam).
    let allSame = !isCyclic || continuesRun(segClasses[M - 1], segClasses[0]);
    for (let i = 1; allSame && i < M; i++) {
      allSame = continuesRun(segClasses[i - 1], segClasses[i]);
    }
    if (allSame) {
      if (segClasses[0] === null) {
        // whole chain above water → dropped
        splitOccurred = true;
        continue;
      }
      // uniform class → chain returned untouched (a cyclic chain keeps its
      // first === last convention, so closed rings survive with one height)
      runs.push(makeRun(chain, segClasses));
      continue;
    }

    splitOccurred = true;

    if (isCyclic) {
      // Closed loop: split cyclically so a run can wrap across the seam.
      // Work on the unique vertices (same walk as the RTP mixed-height split).
      const V = chain.slice(0, chain.length - 1); // V.length === M
      let start = 0;
      for (let i = 0; i < M; i++) {
        if (!continuesRun(segClasses[(i - 1 + M) % M], segClasses[i])) {
          start = i;
          break;
        }
      }
      let i = 0;
      while (i < M) {
        const classes = [segClasses[(start + i) % M]];
        const runPoints = [V[(start + i) % M], V[(start + i + 1) % M]];
        let j = i + 1;
        while (
          j < M &&
          continuesRun(
            segClasses[(start + j - 1) % M],
            segClasses[(start + j) % M]
          )
        ) {
          classes.push(segClasses[(start + j) % M]);
          runPoints.push(V[(start + j + 1) % M]);
          j++;
        }
        if (classes[0] !== null) runs.push(makeRun(runPoints, classes));
        i = j;
      }
    } else {
      // Open chain: split linearly. Adjacent runs share their boundary point
      // objects (array slices), preserving intra-polygon point sharing.
      let runStart = 0;
      for (let i = 1; i <= M; i++) {
        if (i === M || !continuesRun(segClasses[i - 1], segClasses[i])) {
          if (segClasses[runStart] !== null) {
            runs.push(
              makeRun(
                chain.slice(runStart, i + 1),
                segClasses.slice(runStart, i)
              )
            );
          }
          runStart = i;
        }
      }
    }
  }

  return { runs, splitOccurred };
}
