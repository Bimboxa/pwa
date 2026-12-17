// Chains the segments one click of the brush covers into the lines to
// create: segments sharing an end are walked end to end, a walk stopping at
// a free end or at a junction (3 segments or more on a point). A loop gives
// a closed line.
//
// segments: [{ startPointId, endPointId }];
// typeById: Map(pointId → point type) — "circle" = through point of an arc,
//   kept on the refs so the created line is curved like its source.
// => [{ refs: [{ id, type? }], closeLine }]
//
// Pure: node-testable.
export default function chainBrushSegments(segments, typeById = null) {
  const list = (segments ?? []).filter(
    (s) => s?.startPointId && s?.endPointId && s.startPointId !== s.endPointId
  );
  const byPoint = new Map();
  const link = (id, segment) => {
    if (!byPoint.has(id)) byPoint.set(id, []);
    byPoint.get(id).push(segment);
  };
  for (const segment of list) {
    link(segment.startPointId, segment);
    link(segment.endPointId, segment);
  }

  const toRef = (id) => {
    const type = typeById?.get(id);
    return type ? { id, type } : { id };
  };
  const other = (segment, id) =>
    segment.startPointId === id ? segment.endPointId : segment.startPointId;

  const visited = new Set();
  const walk = (startId, first) => {
    const ids = [startId];
    let segment = first;
    let at = startId;
    while (segment && !visited.has(segment)) {
      visited.add(segment);
      at = other(segment, at);
      ids.push(at);
      if (at === startId) break;
      const around = byPoint.get(at);
      segment =
        around.length === 2 ? around.find((s) => !visited.has(s)) : null;
    }
    return ids;
  };

  const chains = [];
  // open chains: from the free ends and the junctions
  for (const [id, around] of byPoint) {
    if (around.length === 2) continue;
    for (const segment of around) {
      if (visited.has(segment)) continue;
      const ids = walk(id, segment);
      const closeLine = ids.length > 3 && ids[0] === ids[ids.length - 1];
      if (closeLine) ids.pop();
      chains.push({ refs: ids.map(toRef), closeLine });
    }
  }
  // what is left: plain loops
  for (const segment of list) {
    if (visited.has(segment)) continue;
    const ids = walk(segment.startPointId, segment);
    const closeLine = ids.length > 3 && ids[0] === ids[ids.length - 1];
    if (closeLine) ids.pop();
    chains.push({ refs: ids.map(toRef), closeLine });
  }
  return chains.filter((chain) => chain.refs.length >= 2);
}
