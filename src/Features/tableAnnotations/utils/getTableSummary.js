// Short size summary of a stored table (« 4 colonnes x 9 lignes »), or the
// "not configured yet" text when there is none.
export default function getTableSummary(rawTable) {
  const columnCount = Array.isArray(rawTable?.columns)
    ? rawTable.columns.length
    : 0;
  const rowCount = Array.isArray(rawTable?.rows) ? rawTable.rows.length : 0;
  if (columnCount === 0) return "Par défaut (3 x 3)";
  const columnsS = columnCount > 1 ? "colonnes" : "colonne";
  const rowsS = rowCount > 1 ? "lignes" : "ligne";
  return `${columnCount} ${columnsS} x ${rowCount} ${rowsS}`;
}
