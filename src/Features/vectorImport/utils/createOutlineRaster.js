// « Contour auto » (AUTO_OUTLINE command) — raster reading of what is
// OUTSIDE a set of walls.
//
// The walls (convex quads, editor pixels) are painted on a grid; the outside
// is what a flood started at the border of the grid reaches. `read(closePx)`
// answers for one closing distance:
//
//   1. clearance — the flood only runs through the cells further than
//      `closePx` from every wall, so a gap narrower than 2 × closePx (a
//      missing bit of wall, a corner that does not quite close) lets nothing
//      in;
//   2. growth — the flooded zone then grows back through the free cells, by
//      √2 × closePx (geodesic distance): it reaches the faces of the walls
//      and the bottom of their right-angled corners, without entering the
//      closed gaps by more than a fraction of closePx;
//   3. components — what is left (walls and enclosed rooms) is labelled by
//      connected component: one component per building.
//
// Returns { cellSize, read(closePx) → { isExterior(x, y), getComponent(x, y),
// getComponentArea(label) (px²), largestComponent } }. A point out of the
// grid is outside (component 0). Pure, no import: unit tested with
// `node --test`.

// Chamfer distance: 5 per orthogonal step, 7 per diagonal step.
const ORTHO = 5;
const DIAG = 7;
const FAR = 60000;

export default function createOutlineRaster({ quads, cellSize, maxClosePx }) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const quad of quads)
    for (const p of quad) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  if (!Number.isFinite(minX + minY + maxX + maxY) || !(cellSize > 0))
    return null;

  // The border of the grid stays clear of every wall, whatever the closing.
  const pad = Math.ceil((1.5 * maxClosePx) / cellSize) + 4;
  const x0 = minX - pad * cellSize;
  const y0 = minY - pad * cellSize;
  const cols = Math.ceil((maxX - minX) / cellSize) + 2 * pad + 1;
  const rows = Math.ceil((maxY - minY) / cellSize) + 2 * pad + 1;
  const count = cols * rows;
  const col = (x) => Math.floor((x - x0) / cellSize);
  const row = (y) => Math.floor((y - y0) / cellSize);

  // walls
  const wall = new Uint8Array(count);
  const mark = (c, r) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) wall[r * cols + c] = 1;
  };
  const paintLine = (a, b) => {
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cellSize / 2))
    );
    for (let k = 0; k <= steps; k++)
      mark(
        col(a.x + ((b.x - a.x) * k) / steps),
        row(a.y + ((b.y - a.y) * k) / steps)
      );
  };
  for (const quad of quads) {
    let top = Infinity;
    let bottom = -Infinity;
    for (const p of quad) {
      if (p.y < top) top = p.y;
      if (p.y > bottom) bottom = p.y;
    }
    // Rows whose centre line crosses the quad, filled between its edges.
    for (let r = row(top); r <= row(bottom); r++) {
      const y = y0 + (r + 0.5) * cellSize;
      let from = Infinity;
      let to = -Infinity;
      for (let k = 0; k < quad.length; k++) {
        const a = quad[k];
        const b = quad[(k + 1) % quad.length];
        if (a.y > y === b.y > y) continue;
        const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
        if (x < from) from = x;
        if (x > to) to = x;
      }
      for (let c = col(from); c <= col(to); c++) mark(c, r);
    }
    for (let k = 0; k < quad.length; k++)
      paintLine(quad[k], quad[(k + 1) % quad.length]);
  }

  // distance of every cell to the walls (two-pass chamfer)
  const distance = new Uint16Array(count);
  for (let i = 0; i < count; i++) distance[i] = wall[i] ? 0 : FAR;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let d = distance[i];
      if (d === 0) continue;
      if (c > 0 && distance[i - 1] + ORTHO < d) d = distance[i - 1] + ORTHO;
      if (r > 0) {
        const up = i - cols;
        if (distance[up] + ORTHO < d) d = distance[up] + ORTHO;
        if (c > 0 && distance[up - 1] + DIAG < d) d = distance[up - 1] + DIAG;
        if (c < cols - 1 && distance[up + 1] + DIAG < d)
          d = distance[up + 1] + DIAG;
      }
      distance[i] = d;
    }
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      let d = distance[i];
      if (d === 0) continue;
      if (c < cols - 1 && distance[i + 1] + ORTHO < d)
        d = distance[i + 1] + ORTHO;
      if (r < rows - 1) {
        const down = i + cols;
        if (distance[down] + ORTHO < d) d = distance[down] + ORTHO;
        if (c < cols - 1 && distance[down + 1] + DIAG < d)
          d = distance[down + 1] + DIAG;
        if (c > 0 && distance[down - 1] + DIAG < d)
          d = distance[down - 1] + DIAG;
      }
      distance[i] = d;
    }

  const stack = new Int32Array(count);

  function read(closePx) {
    const clearance = Math.min(maxClosePx, Math.max(0, closePx)) / cellSize;

    // 1. flood through the cells clear of the walls, from the border
    const outside = new Uint8Array(count);
    const minDistance = clearance * ORTHO;
    let size = 0;
    outside[0] = 1;
    stack[size++] = 0;
    const visit = (i) => {
      if (outside[i] || distance[i] <= minDistance) return;
      outside[i] = 1;
      stack[size++] = i;
    };
    while (size > 0) {
      const i = stack[--size];
      const c = i % cols;
      if (c > 0) visit(i - 1);
      if (c < cols - 1) visit(i + 1);
      if (i >= cols) visit(i - cols);
      if (i < count - cols) visit(i + cols);
    }

    // 2. growth back to the faces of the walls (Dial's algorithm)
    const limit = Math.ceil((Math.SQRT2 * clearance + 1.5) * ORTHO);
    const reached = new Uint16Array(count).fill(FAR);
    const buckets = Array.from({ length: limit + 1 }, () => []);
    for (let i = 0; i < count; i++) {
      if (!outside[i]) continue;
      reached[i] = 0;
      const c = i % cols;
      // Only the rim of the flooded zone grows.
      if (
        (c > 0 && !outside[i - 1]) ||
        (c < cols - 1 && !outside[i + 1]) ||
        (i >= cols && !outside[i - cols]) ||
        (i < count - cols && !outside[i + cols])
      )
        buckets[0].push(i);
    }
    const grow = (i, d) => {
      if (wall[i] || d > limit || d >= reached[i]) return;
      reached[i] = d;
      buckets[d].push(i);
    };
    for (let d = 0; d <= limit; d++) {
      const bucket = buckets[d];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        if (reached[i] !== d) continue;
        outside[i] = 1;
        const c = i % cols;
        const left = c > 0;
        const right = c < cols - 1;
        const up = i >= cols;
        const down = i < count - cols;
        if (left) grow(i - 1, d + ORTHO);
        if (right) grow(i + 1, d + ORTHO);
        if (up) grow(i - cols, d + ORTHO);
        if (down) grow(i + cols, d + ORTHO);
        // A diagonal step never slips between two wall cells.
        if (up && left && !wall[i - 1] && !wall[i - cols])
          grow(i - cols - 1, d + DIAG);
        if (up && right && !wall[i + 1] && !wall[i - cols])
          grow(i - cols + 1, d + DIAG);
        if (down && left && !wall[i - 1] && !wall[i + cols])
          grow(i + cols - 1, d + DIAG);
        if (down && right && !wall[i + 1] && !wall[i + cols])
          grow(i + cols + 1, d + DIAG);
      }
    }

    // 3. components of what is not outside (8-connected)
    const labels = new Int32Array(count);
    const sizes = [0];
    let largestComponent = 0;
    for (let start = 0; start < count; start++) {
      if (outside[start] || labels[start]) continue;
      const label = sizes.length;
      let cells = 0;
      size = 0;
      labels[start] = label;
      stack[size++] = start;
      while (size > 0) {
        const i = stack[--size];
        cells += 1;
        const c = i % cols;
        for (let dr = -1; dr <= 1; dr++) {
          const j0 = i + dr * cols;
          if (j0 < 0 || j0 >= count) continue;
          for (let dc = -1; dc <= 1; dc++) {
            if (c + dc < 0 || c + dc >= cols) continue;
            const j = j0 + dc;
            if (outside[j] || labels[j]) continue;
            labels[j] = label;
            stack[size++] = j;
          }
        }
      }
      sizes.push(cells);
      if (cells > sizes[largestComponent]) largestComponent = label;
    }

    const indexOf = (x, y) => {
      const c = col(x);
      const r = row(y);
      return c < 0 || c >= cols || r < 0 || r >= rows ? -1 : r * cols + c;
    };
    return {
      isExterior(x, y) {
        const i = indexOf(x, y);
        return i < 0 || outside[i] === 1;
      },
      getComponent(x, y) {
        const i = indexOf(x, y);
        return i < 0 ? 0 : labels[i];
      },
      getComponentArea: (label) => (sizes[label] ?? 0) * cellSize * cellSize,
      largestComponent,
    };
  }

  return { cellSize, read };
}
