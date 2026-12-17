// Blanks the quantity of the rows hidden one by one in a qtiesById map
// ({ [templateId]: { mainQtyLabel, ... } }): the legend draws an empty qty
// cell for them, the other rows keep theirs.
// - qtyHiddenById: { [rowId]: true }
export default function applyHiddenQties(qtiesById, qtyHiddenById) {
  const ids = Object.keys(qtyHiddenById ?? {}).filter(
    (id) => qtyHiddenById[id]
  );
  if (!ids.length) return qtiesById;

  const result = { ...(qtiesById ?? {}) };
  ids.forEach((id) => {
    result[id] = { ...result[id], mainQtyLabel: "" };
  });
  return result;
}
