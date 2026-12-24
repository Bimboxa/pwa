import createDefaultTable, { createTable } from "../utils/createDefaultTable";

// Ready-made tables offered by the editor (« Préréglages »). Each `create`
// returns a fresh table (new ids).
const TABLE_PRESETS = [
  {
    key: "EMPTY",
    label: "Tableau vide (3 x 3)",
    create: createDefaultTable,
  },
  {
    // Parts list of a construction detail: mark, designation, product
    // reference, and an « out of the work package » tick column.
    key: "NOMENCLATURE",
    label: "Nomenclature (Rep. / Désignation / Référence / Hors lot)",
    create: () =>
      createTable({
        columns: [
          { label: "REP.", width: 46, align: "CENTER", bold: true },
          { label: "DESIGNATION", width: 210, align: "LEFT" },
          { label: "REFERENCE", width: 154, align: "LEFT" },
          {
            label: "HORS LOT",
            note: "à cocher si hors lot\nspécifier le lot concerné\ns'il est connu",
            width: 52,
            align: "CENTER",
            bold: true,
          },
        ],
        rows: [["1"], ["2"], ["3"]],
        style: { fontSize: 6.5, verticalAlign: "MIDDLE" },
        header: { fontSize: 9, align: "CENTER" },
      }),
  },
  {
    key: "LEGEND",
    label: "Légende (Symbole / Description)",
    create: () =>
      createTable({
        columns: [
          { label: "Symbole", width: 60, align: "CENTER" },
          { label: "Description", width: 220, align: "LEFT" },
        ],
        rows: [[], [], []],
      }),
  },
];

export default TABLE_PRESETS;
