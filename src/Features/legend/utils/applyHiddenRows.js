// Flags `hiddenInLegend` the legend rows removed one by one from a legend:
// filterHiddenLegendItems then drops them (and the headers they leave empty).
// - rowHiddenById: { [rowId]: true }
export default function applyHiddenRows(legendItems, rowHiddenById) {
  const hasHidden = Object.values(rowHiddenById ?? {}).some(Boolean);
  if (!hasHidden) return legendItems;

  return (legendItems ?? []).map((item) =>
    item.id && rowHiddenById[item.id] ? { ...item, hiddenInLegend: true } : item
  );
}
