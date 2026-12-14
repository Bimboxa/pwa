import db from "App/db/db";

import buildLinkHostModel, {
  isLinkHostAnnotation,
} from "../utils/buildLinkHostModel";

// {host, model} of a host of the 2D "Lien par partie" (flat POLYGON or
// POLYLINE) — `model` in NORMALIZED coordinates (db.points). Both null when
// the annotation is gone or cannot host a part.
export default async function loadLinkHostContext(hostId) {
  const host = hostId ? await db.annotations.get(hostId) : null;
  if (!isLinkHostAnnotation(host)) return { host: null, model: null };
  const ids = new Set();
  const add = (refs) => (refs ?? []).forEach((r) => r?.id && ids.add(r.id));
  add(host.points);
  add(host.innerPoints);
  (host.cuts ?? []).forEach((cut) => add(cut?.points));
  const rows = ids.size ? await db.points.bulkGet([...ids]) : [];
  const positions = new Map(
    rows.filter((p) => p && !p.deletedAt).map((p) => [p.id, { x: p.x, y: p.y }])
  );
  return { host, model: buildLinkHostModel(host, positions) };
}
