import db from "App/db/db";

import { sanitizeLayoutLineSamplePosition } from "Features/annotations/utils/computeLayoutLineBars";

// Writes the position (in % of the bar distribution) of the two sample bars
// of ONE layout line ("ligne de calepinage") of an annotation. `null` goes
// back to the default position.
export default async function updateLayoutLineSamplePositionService({
  annotationId,
  index,
  samplePosition,
}) {
  if (!annotationId || !Number.isInteger(index) || index < 0) return;
  const raw = await db.annotations.get(annotationId);
  if (!raw || !Array.isArray(raw.layoutLines) || !raw.layoutLines[index])
    return;

  const value = sanitizeLayoutLineSamplePosition(samplePosition);
  const layoutLines = raw.layoutLines.map((l, i) =>
    i === index ? { ...l, samplePosition: value } : l
  );
  await db.annotations.update(annotationId, { layoutLines });
}
