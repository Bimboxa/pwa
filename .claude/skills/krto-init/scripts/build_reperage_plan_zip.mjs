// Builds a « Plan de repérage » file: a WHITE PAGE base map and the
// annotations drawn on it, as the zip read by the « Plan de repérage » source
// of the base map creation section (docs/baseMaps/REPERAGE_PLAN_FILE.md).
//
// This build redraws page 5 of « KRTO - CATALOGUE TOITURE TERRASSE - BETON -
// 1 - LIT.pdf » (« RELEVE - BANDE DE RIVE », A3 landscape) with scope-level
// annotations (no template, no listing): surfaces, pattern fills, dashed
// strips (membranes), lines, a cote, texts, and two nomenclatures (tables +
// numbered discs).
//
// The script imports the app's own pure utils (table factory, fill patterns),
// so it is bundled before it runs — from the repository root:
//
//   node_modules/.bin/esbuild .claude/skills/krto-init/scripts/build_reperage_plan_zip.mjs \
//     --bundle --platform=node --format=esm --alias:Features=./src/Features \
//     --outfile=/tmp/build_reperage_plan_zip.bundle.mjs
//   node /tmp/build_reperage_plan_zip.bundle.mjs --out plan.zip [--preview plan.svg]
//
// Ids only need to be consistent inside the file: the loader gives every row
// a new id and moves the rows to the opened project / scope.

import fs from "node:fs";
import path from "node:path";

import JSZip from "jszip";
import { nanoid } from "@reduxjs/toolkit";

import { createTable } from "Features/tableAnnotations/utils/createDefaultTable";
import { BUILT_IN_FILL_PATTERN_BY_KEY } from "Features/fillPatterns/data/builtInFillPatterns";

// --- sheet -------------------------------------------------------------------

const PX_PER_MM = 150 / 25.4; // getBlankBaseMapGeometry
const PT_PER_MM = 72 / 25.4;
const SHEET_MM = { width: 420, height: 297 }; // A3 landscape
const SCALE = 5; // 1:5

const IMAGE = {
  width: Math.round(SHEET_MM.width * PX_PER_MM),
  height: Math.round(SHEET_MM.height * PX_PER_MM),
};
const SHEET_PT = {
  width: SHEET_MM.width * PT_PER_MM,
  height: SHEET_MM.height * PT_PER_MM,
};
const METER_BY_PX = SCALE / (PX_PER_MM * 1000);

// Coordinates below are PAGE POINTS of the PDF page (origin top-left, y down).
const norm = ([x, y]) => ({ x: x / SHEET_PT.width, y: y / SHEET_PT.height });
// real millimetres → page points at the sheet scale
const mm = (value) => (value / SCALE) * PT_PER_MM;
// page points → real centimetres (stroke widths in CM follow the plan)
const ptToCm = (pt) => ((pt / PT_PER_MM) * SCALE) / 10;

const CREATED_BY = "reperage-plan-builder";

// --- row builders ------------------------------------------------------------

function createBuilder({ projectId, scopeId, baseMapId }) {
  const points = [];
  const annotations = [];
  const startMs = Date.now();

  // Valid fractional-indexing keys, in draw order (a0…az, then b00…).
  const ALPHABET =
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const orderKey = (i) =>
    i < ALPHABET.length
      ? `a${ALPHABET[i]}`
      : `b${ALPHABET[Math.floor(i / ALPHABET.length)]}${ALPHABET[i % ALPHABET.length]}`;

  const stamp = (index) => {
    const date = new Date(startMs + index).toISOString();
    return {
      createdAt: date,
      updatedAt: date,
      createdByUserIdMaster: CREATED_BY,
    };
  };

  function addPoint(pt) {
    const id = nanoid();
    points.push({
      id,
      ...norm(pt),
      baseMapId,
      projectId,
      ...stamp(points.length),
    });
    return { id };
  }

  function add(type, props) {
    const index = annotations.length;
    const row = {
      id: nanoid(),
      type,
      drawingShape: type === "STRIP" ? "POLYLINE" : type,
      isTemplateless: true,
      scopeId,
      listingId: null,
      baseMapId,
      projectId,
      orderIndex: orderKey(index),
      ...props,
      ...stamp(index),
    };
    annotations.push(row);
    return row;
  }

  const refs = (pts) => pts.map(addPoint);

  return {
    points,
    annotations,

    polygon(
      pts,
      { label, fillColor, fillOpacity = 1, border = true, pattern }
    ) {
      return add("POLYGON", {
        points: refs(pts),
        closeLine: true,
        ...(label ? { label } : {}),
        fillColor,
        fillOpacity,
        fillType: pattern ? "PATTERN" : "SOLID",
        ...(pattern
          ? {
              fillPattern: pattern.fillPattern,
              fillPatternScale: pattern.scale,
            }
          : {}),
        strokeColor: fillColor,
        strokeWidth: 2,
        strokeOpacity: 1,
        hideSlope: true,
        border: border
          ? { enabled: true, type: "SOLID", color: "#000000", width: 1 }
          : { enabled: false },
      });
    },

    // Membrane: a band on ONE side of the drawn line. `side` −1 puts it on
    // the left of the travel direction as seen on screen (above a line drawn
    // left to right), +1 on the right.
    strip(pts, { label, thicknessPt, side, color = "#656565" }) {
      return add("STRIP", {
        points: refs(pts),
        label,
        strokeColor: color,
        strokeWidth: round(ptToCm(thicknessPt), 3),
        strokeWidthUnit: "CM",
        strokeOpacity: 1,
        strokeType: "DASHED",
        dashLength: round(ptToCm(thicknessPt * 2.2), 3),
        dashGap: round(ptToCm(thicknessPt * 1.2), 3),
        stripOrientation: side,
      });
    },

    line(
      pts,
      { label, widthPt = 0.5, color = "#000000", dashed, closed } = {}
    ) {
      return add("POLYLINE", {
        points: refs(pts),
        ...(label ? { label } : {}),
        ...(closed ? { closeLine: true } : {}),
        strokeColor: color,
        strokeWidth: round(ptToCm(widthPt), 3),
        strokeWidthUnit: "CM",
        strokeOpacity: 1,
        strokeType: dashed ? "DASHED" : "SOLID",
        ...(dashed
          ? {
              dashLength: round(ptToCm(dashed[0]), 3),
              dashGap: round(ptToCm(dashed[1]), 3),
            }
          : {}),
      });
    },

    cote(from, to, { unit = "MM", decimals = 0, fontSize = 10 } = {}) {
      return add("COTE", {
        points: refs([from, to]),
        strokeColor: "#000000",
        strokeWidth: 1,
        strokeWidthUnit: "PX",
        strokeOpacity: 1,
        strokeType: "SOLID",
        unit,
        decimals,
        fontSize,
        extensionOffset: 8,
        extensionOffsetUnit: "PX",
        showUnitLabel: true,
        showValueCard: true,
        coteStyle: "STANDARD",
        showIn3d: false,
      });
    },

    // Text box whose LEFT edge and baseline sit where the PDF text does: the
    // box is stored by its centre, with a fixed width so the font actually
    // used does not move the left edge.
    text(content, { x, baseline, widthPt, fontSize, bold = false }) {
      const width = Math.ceil(widthPt * 1.15) + 4;
      const centre = norm([x + width / 2, baseline - fontSize * 0.35]);
      return add("FREE_TEXT", {
        label: "",
        textContent: content,
        targetPoint: centre,
        labelPoint: centre,
        width,
        fillColor: "#ffffff",
        hasBackground: false,
        textColor: "#000000",
        borderColor: "#000000",
        fontFamily: "Arial",
        fontSize,
        pageFormat: "A3",
        fontWeight: bold ? "bold" : "normal",
        fontItalic: false,
        fontUnderline: false,
        textAlign: "LEFT",
        hasBorder: false,
        hasPadding: false,
        hasConnector: false,
      });
    },

    // Nomenclature: a TABLE whose first two columns are the item number and
    // the designation; `items`: [{ number, target, at, disc }] — one row and
    // one numbered disc per item, the disc pointing at `at` on `target`.
    nomenclature({ topLeft, columns, items }) {
      const table = createTable({
        columns,
        rows: items.map((item) => [item.number, item.target.label]),
        hasHeader: true,
        header: { fontSize: 10, bold: false, align: "CENTER" },
        style: {
          fontFamily: "Arial",
          fontSize: 6.8,
          borderColor: "#000000",
          borderWidth: 0.5,
          paddingX: 3,
          paddingY: 3.6,
          verticalAlign: "MIDDLE",
        },
      });
      const corner = norm(topLeft);
      const nomenclature = add("TABLE", {
        label: "",
        targetPoint: corner,
        labelPoint: corner,
        pageFormat: "A3",
        table,
        nomenclature: {
          items: items.map((item, index) => ({
            rowId: table.rows[index].id,
            key: `A:${item.target.id}`,
            label: item.target.label,
          })),
        },
      });
      items.forEach((item, index) => {
        add("LABEL", {
          drawingShape: "LABEL",
          isNomenclatureItem: true,
          nomenclatureId: nomenclature.id,
          nomenclatureRowId: table.rows[index].id,
          targetAnnotationId: item.target.id,
          pointerStyle: "DOT",
          label: item.number,
          targetPoint: norm(item.at),
          labelPoint: norm(item.disc),
        });
      });
      return nomenclature;
    },
  };
}

function round(value, digits) {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
}

// --- drawing: « RELEVE - BANDE DE RIVE » ---------------------------------------

function drawPage(b) {
  const concrete = {
    fillPattern: BUILT_IN_FILL_PATTERN_BY_KEY.KRTO_BETON,
    scale: 0.6,
  };

  // Structure (page points read on the PDF page)
  const XL = 131.8; // outer face of the acroterion
  const XF = 233.8; // inner face of the acroterion
  const XR = 517.2; // break line of the slab
  const Y_TOP = 269.8; // top of the acroterion
  const Y_SLAB = 354.9; // top of the slab
  const Y_SLAB_BOTTOM = 468.3;
  const Y_BOTTOM = 561.8; // break line of the wall

  const T = mm(5); // drawn thickness of a membrane (oversized, as on the page)
  const Y_INSULATION = Y_SLAB - T - mm(100); // top of the insulation
  const Y_CURRENT = Y_INSULATION - 2 * T; // top of the two membrane layers

  // page frame
  b.line(
    [
      [37.4, 21.6],
      [1171.5, 21.6],
      [1171.5, 820.4],
      [37.4, 820.4],
    ],
    { widthPt: 0.5, closed: true }
  );
  b.line(
    [
      [51.8, 36],
      [1157, 36],
      [1157, 806],
      [51.8, 806],
    ],
    { widthPt: 0.5, closed: true }
  );

  // concrete: a plain fill, then the same contour with the concrete pattern
  const acroterionContour = [
    [XL, Y_TOP],
    [XF, Y_TOP],
    [XF, Y_SLAB],
    [XL, Y_SLAB],
  ];
  const slabContour = [
    [XL, Y_SLAB],
    [XR, Y_SLAB],
    [XR, Y_SLAB_BOTTOM],
    [XL, Y_SLAB_BOTTOM],
  ];
  const wallContour = [
    [XL, Y_SLAB_BOTTOM],
    [XF, Y_SLAB_BOTTOM],
    [XF, Y_BOTTOM],
    [XL, Y_BOTTOM],
  ];
  b.polygon(wallContour, {
    label: "Voile béton",
    fillColor: "#e6e6e6",
  });
  const slab = b.polygon(slabContour, {
    label: "Support béton",
    fillColor: "#cfd6d6",
  });
  const acroterion = b.polygon(acroterionContour, {
    label: "Acrotère béton",
    fillColor: "#e6e6e6",
  });
  for (const contour of [wallContour, slabContour, acroterionContour]) {
    b.polygon(contour, {
      fillColor: "#5f6b6b",
      border: false,
      pattern: concrete,
    });
  }

  // break lines (dash-dot on the page)
  b.line(
    [
      [XR, 267],
      [XR, 491],
    ],
    { widthPt: 1.7, dashed: [18, 7] }
  );
  b.line(
    [
      [109.1, Y_BOTTOM],
      [256.4, Y_BOTTOM],
    ],
    { widthPt: 1.7, dashed: [18, 7] }
  );

  // insulation
  const insulation = b.polygon(
    [
      [XF + T, Y_INSULATION],
      [XR, Y_INSULATION],
      [XR, Y_SLAB - T],
      [XF + T, Y_SLAB - T],
    ],
    { label: "Isolant", fillColor: "#fde8a8" }
  );

  // membranes of the running part
  const vapourBarrier = b.strip(
    [
      [XF, Y_SLAB],
      [XR, Y_SLAB],
    ],
    {
      label: "Pare-vapeur sur Enduit d'Imprégnation à Froid",
      thicknessPt: T,
      side: -1,
    }
  );
  const layer1 = b.strip(
    [
      [XF + T, Y_INSULATION],
      [XR, Y_INSULATION],
    ],
    { label: "1ère couche d'étanchéité", thicknessPt: T, side: -1 }
  );
  const layer2 = b.strip(
    [
      [XF + T, Y_INSULATION - T],
      [XR, Y_INSULATION - T],
    ],
    { label: "2ème couche d'étanchéité", thicknessPt: T, side: -1 }
  );

  // upstand: angle pieces on the inner face of the acroterion
  const priorAngle = b.strip(
    [
      [XF, Y_CURRENT],
      [XF, Y_SLAB - T],
      [XF + mm(60), Y_SLAB - T],
    ],
    {
      label:
        "Equerre préalable pour continuité du pare-vapeur sur Enduit d'Imprégnation à Froid",
      thicknessPt: T,
      side: -1,
    }
  );
  const reinforcementAngle = b.strip(
    [
      [XF, Y_TOP],
      [XF, Y_CURRENT],
      [XF + mm(100), Y_CURRENT],
    ],
    { label: "Equerre de renfort", thicknessPt: T, side: -1 }
  );

  // top of the acroterion: reinforcement plate, edge strip, reinforcement
  // strip, then the upstand membrane coming down on the running part
  const plate = b.strip(
    [
      [XF - 52, Y_TOP],
      [XF, Y_TOP],
    ],
    { label: "Plastron de renfort", thicknessPt: T, side: -1 }
  );
  const edgeStrip = b.line(
    [
      [XL - 15, Y_TOP + 24],
      [XL - 21, Y_TOP + 16],
      [XL - 21, Y_TOP - 1.2],
      [XF - 56, Y_TOP - 1.2],
    ],
    { label: "Bande de rive", widthPt: 2.4, color: "#8fa3a3" }
  );
  const reinforcementStrip = b.strip(
    [
      [XL + 22, Y_TOP - T],
      [XF, Y_TOP - T],
    ],
    { label: "Bande de renfort", thicknessPt: T, side: -1 }
  );
  const upstand = b.strip(
    [
      [XL + 8, Y_TOP - 2 * T],
      [XF + T, Y_TOP - 2 * T],
      [XF + T, Y_CURRENT - T],
      [XF + mm(150), Y_CURRENT - T],
    ],
    { label: "Relevé d'étanchéité", thicknessPt: T, side: -1 }
  );

  // dimensions: the insulation as a real cote, the minimum lengths as on the
  // page (a line and its text)
  b.cote([XR + 24, Y_INSULATION], [XR + 24, Y_SLAB - T]);
  [
    [60, 490],
    [100, 505.5],
    [150, 521],
  ].forEach(([length, y]) => {
    b.line(
      [
        [XF, y],
        [XF + mm(length), y],
      ],
      { widthPt: 0.4 }
    );
    b.text(`≥${length} mm`, {
      x: XF + 2,
      baseline: y - 2.5,
      widthPt: 50,
      fontSize: 9.7,
    });
  });
  b.line(
    [
      [340, Y_TOP - 3 * T],
      [340, Y_CURRENT],
    ],
    { widthPt: 0.4 }
  );
  b.text("≥50 mm", { x: 343, baseline: 280.5, widthPt: 43, fontSize: 9.7 });

  // texts of the sheet
  b.text("RELEVE - BANDE DE RIVE", {
    x: 64.1,
    baseline: 65.7,
    widthPt: 278.1,
    fontSize: 19.5,
    bold: true,
  });
  b.text("AUTOPROTECTION - BETON - 1 LIT - RELEVE - BANDE DE RIVE", {
    x: 64.1,
    baseline: 773.4,
    widthPt: 477.6,
    fontSize: 13.6,
    bold: true,
  });
  b.text(
    "Nota: La représentation des couches d'étanchéité est surdimensionnée.",
    { x: 66.5, baseline: 792.3, widthPt: 351.5, fontSize: 9.7 }
  );
  b.text("COMPLEXE D'ETANCHEITE EN RELEVE:", {
    x: 618,
    baseline: 287.4,
    widthPt: 209.7,
    fontSize: 9.7,
    bold: true,
  });
  b.text("COMPLEXE D'ETANCHEITE EN PARTIE COURANTE:", {
    x: 618,
    baseline: 442,
    widthPt: 272.8,
    fontSize: 9.7,
    bold: true,
  });

  // nomenclatures
  const columns = [
    { label: "REP.", width: 50.7, align: "CENTER", bold: true },
    { label: "DESIGNATION", width: 232.3, align: "LEFT" },
    { label: "REFERENCE", width: 171, align: "LEFT" },
    {
      label: "HORS LOT",
      note: "à cocher si hors lot, spécifier le lot concerné s'il est connu",
      width: 56,
      align: "CENTER",
    },
  ];
  b.nomenclature({
    topLeft: [618, 290.5],
    columns,
    items: [
      {
        number: "A",
        target: acroterion,
        at: [148, 340],
        disc: [100.5, 354],
      },
      {
        number: "B",
        target: priorAngle,
        at: [XF + T / 2, 322],
        disc: [100.5, 331.3],
      },
      {
        number: "C",
        target: reinforcementAngle,
        at: [XF + T / 2, 281],
        disc: [100.5, 308.6],
      },
      {
        number: "D",
        target: plate,
        at: [XF - 22, Y_TOP - T / 2],
        disc: [203, 221.7],
      },
      {
        number: "E",
        target: edgeStrip,
        at: [XL - 8, Y_TOP - 1.2],
        disc: [134.7, 221.7],
      },
      {
        number: "F",
        target: reinforcementStrip,
        at: [XL + 62, Y_TOP - 1.5 * T],
        disc: [180.2, 221.7],
      },
      {
        number: "G",
        target: upstand,
        at: [XL + 40, Y_TOP - 2.5 * T],
        disc: [157.5, 221.7],
      },
    ],
  });
  b.nomenclature({
    topLeft: [618, 445],
    columns,
    items: [
      { number: "1", target: slab, at: [372, 410], disc: [402.2, 258.4] },
      {
        number: "2",
        target: vapourBarrier,
        at: [408, Y_SLAB - T / 2],
        disc: [424.9, 258.4],
      },
      {
        number: "3",
        target: insulation,
        at: [440, 322],
        disc: [447.6, 258.4],
      },
      {
        number: "4",
        target: layer1,
        at: [468, Y_INSULATION - T / 2],
        disc: [470.3, 258.4],
      },
      {
        number: "5",
        target: layer2,
        at: [489, Y_INSULATION - 1.5 * T],
        disc: [493, 258.4],
      },
    ],
  });
}

// --- file --------------------------------------------------------------------

// Tables of the export, Dexie export format (schemas of the app database).
const TABLES_SCHEMA = [
  ["baseMaps", "id,listingId,projectId"],
  ["listings", "id,key,uniqueByProject,projectId,scopeId"],
  ["points", "id,projectId,listingId,baseMapId"],
  [
    "annotations",
    "id,projectId,baseMapId,listingId,entityId,annotationTemplateId",
  ],
  ["annotationTemplates", "id,projectId,listingId,code,label"],
  ["files", "fileName,projectId,listingId,entityId"],
  ["baseMapVersions", "id,baseMapId,projectId,listingId"],
  ["layers", "id,baseMapId,projectId,scopeId"],
];

function buildProjectData({ name }) {
  const projectId = nanoid();
  const scopeId = nanoid();
  const baseMapId = nanoid();
  const baseMapsListingId = nanoid();
  const now = new Date().toISOString();
  const audit = {
    createdAt: now,
    updatedAt: now,
    createdByUserIdMaster: CREATED_BY,
  };

  // White page: no file, the image is described by its size
  // (docs/baseMaps/WHITE_PAGE_BASE_MAPS.md).
  const strokeWidth = Math.max(IMAGE.width, IMAGE.height) / 100;
  const thumbnail =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${IMAGE.width} ${IMAGE.height}">` +
        `<rect width="${IMAGE.width}" height="${IMAGE.height}" fill="#ffffff" stroke="#aebccb" stroke-width="${strokeWidth}"/>` +
        "</svg>"
    );
  const image = {
    isImage: true,
    isWhitePage: true,
    imageSize: { ...IMAGE },
    thumbnail,
  };

  const rows = Object.fromEntries(TABLES_SCHEMA.map(([table]) => [table, []]));

  // Merged into the folder picked at load time (the row itself is dropped).
  rows.listings.push({
    id: baseMapsListingId,
    projectId,
    name: "Fonds de plan",
    entityModelKey: "baseMap",
    entityModel: {
      key: "baseMap",
      name: "Fonds de plan",
      type: "BASE_MAP",
      defaultTable: "baseMaps",
    },
    table: "baseMaps",
    canCreateItem: true,
    ...audit,
  });

  rows.baseMaps.push({
    id: baseMapId,
    listingId: baseMapsListingId,
    projectId,
    name,
    image,
    whitePage: {},
    meterByPx: METER_BY_PX,
    orientation: "HORIZONTAL",
    refWidth: IMAGE.width,
    refHeight: IMAGE.height,
    printZone: {
      format: "A3",
      orientation: "landscape",
      scale: SCALE,
      x: 0,
      y: 0,
      width: IMAGE.width,
      height: IMAGE.height,
    },
    ...audit,
  });
  rows.baseMapVersions.push({
    id: nanoid(),
    baseMapId,
    projectId,
    listingId: baseMapsListingId,
    label: "Image d'origine",
    fractionalIndex: "a0",
    isActive: true,
    image,
    transform: { x: 0, y: 0, rotation: 0, scale: 1 },
    ...audit,
  });

  const builder = createBuilder({ projectId, scopeId, baseMapId });
  drawPage(builder);
  rows.points = builder.points;
  rows.annotations = builder.annotations;

  return {
    formatName: "dexie",
    formatVersion: 1,
    data: {
      databaseName: "appDB",
      databaseVersion: 52,
      tables: TABLES_SCHEMA.map(([tableName, schema]) => ({
        name: tableName,
        schema,
        rowCount: rows[tableName].length,
      })),
      data: TABLES_SCHEMA.map(([tableName]) => ({
        tableName,
        inbound: true,
        rows: rows[tableName],
      })),
    },
  };
}

// --- checks --------------------------------------------------------------------

function validate(projectData) {
  const byTable = Object.fromEntries(
    projectData.data.data.map((t) => [t.tableName, t.rows])
  );
  const pointIds = new Set(byTable.points.map((p) => p.id));
  const annotationById = new Map(byTable.annotations.map((a) => [a.id, a]));
  const inUnit = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

  for (const point of byTable.points) {
    if (!inUnit(point)) throw new Error(`point out of the sheet: ${point.id}`);
  }
  for (const annotation of byTable.annotations) {
    for (const ref of annotation.points ?? []) {
      if (!pointIds.has(ref.id)) throw new Error("dangling point ref");
    }
    for (const key of ["targetPoint", "labelPoint"]) {
      if (annotation[key] && !inUnit(annotation[key])) {
        throw new Error(`${key} out of the sheet: ${annotation.type}`);
      }
    }
    if (annotation.isNomenclatureItem) {
      const table = annotationById.get(annotation.nomenclatureId);
      if (
        !table?.table.rows.some((r) => r.id === annotation.nomenclatureRowId)
      ) {
        throw new Error("nomenclature item without row");
      }
      if (!annotationById.has(annotation.targetAnnotationId)) {
        throw new Error("nomenclature item without target");
      }
    }
  }
  const counts = {};
  for (const annotation of byTable.annotations) {
    const key = annotation.isNomenclatureItem
      ? "LABEL (item)"
      : annotation.nomenclature
        ? "TABLE (nomenclature)"
        : annotation.type;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return { points: byTable.points.length, annotations: counts };
}

// --- preview (rough SVG, to check the geometry without the app) ---------------

function buildPreviewSvg(projectData) {
  const byTable = Object.fromEntries(
    projectData.data.data.map((t) => [t.tableName, t.rows])
  );
  const pointById = new Map(byTable.points.map((p) => [p.id, p]));
  const toPt = (p) => [p.x * SHEET_PT.width, p.y * SHEET_PT.height];
  const cmToPt = (cm) => ((cm * 10) / SCALE) * PT_PER_MM;
  const escape = (text) =>
    String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const out = [];

  for (const a of byTable.annotations) {
    const pts = (a.points ?? []).map((ref) => toPt(pointById.get(ref.id)));
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
    if (a.type === "POLYGON") {
      const isPattern = a.fillType === "PATTERN";
      out.push(
        `<path d="${d} Z" fill="${isPattern ? "url(#dots)" : a.fillColor}" stroke="${a.border?.enabled ? "#000" : "none"}" stroke-width="0.5"/>`
      );
    } else if (a.type === "STRIP") {
      // band on one side of the line: offset each point along the normals
      const width = cmToPt(a.strokeWidth) * a.stripOrientation;
      const offset = pts.map(([x, y], i) => {
        const normals = [];
        for (const j of [i - 1, i]) {
          if (j < 0 || j >= pts.length - 1) continue;
          const dx = pts[j + 1][0] - pts[j][0];
          const dy = pts[j + 1][1] - pts[j][1];
          const length = Math.hypot(dx, dy);
          normals.push([-dy / length, dx / length]);
        }
        const nx = normals.reduce((s, n) => s + n[0], 0);
        const ny = normals.reduce((s, n) => s + n[1], 0);
        return [x + nx * width, y + ny * width];
      });
      const ring = [...pts, ...offset.reverse()]
        .map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`)
        .join(" ");
      out.push(
        `<path d="${ring} Z" fill="${a.strokeColor}" fill-opacity="0.6" stroke="${a.strokeColor}" stroke-width="0.3"/>`
      );
    } else if (a.type === "POLYLINE" || a.type === "COTE") {
      out.push(
        `<path d="${d}${a.closeLine ? " Z" : ""}" fill="none" stroke="${a.type === "COTE" ? "#d32f2f" : a.strokeColor}" stroke-width="${a.type === "COTE" ? 0.6 : cmToPt(a.strokeWidth)}"${a.strokeType === "DASHED" ? ' stroke-dasharray="8 4"' : ""}/>`
      );
    } else if (a.type === "FREE_TEXT") {
      const [cx, cy] = toPt(a.labelPoint);
      out.push(
        `<text x="${cx - a.width / 2}" y="${cy + a.fontSize * 0.35}" font-family="Arial" font-size="${a.fontSize}" font-weight="${a.fontWeight}">${escape(a.textContent)}</text>`
      );
    } else if (a.type === "TABLE") {
      const [x0, y0] = toPt(a.labelPoint);
      const rowHeight = 15.3;
      const headerHeight = 24;
      let x = x0;
      const height = headerHeight + rowHeight * a.table.rows.length;
      for (const column of a.table.columns) {
        out.push(
          `<rect x="${x}" y="${y0}" width="${column.width}" height="${height}" fill="none" stroke="#000" stroke-width="0.5"/>`,
          `<text x="${x + column.width / 2}" y="${y0 + 15}" font-family="Arial" font-size="9" text-anchor="middle">${escape(column.label)}</text>`
        );
        a.table.rows.forEach((row, index) => {
          const y = y0 + headerHeight + rowHeight * index;
          out.push(
            `<line x1="${x}" y1="${y}" x2="${x + column.width}" y2="${y}" stroke="#000" stroke-width="0.5"/>`,
            `<text x="${x + 3}" y="${y + 10}" font-family="Arial" font-size="6.8">${escape(row.cells[column.id] ?? "")}</text>`
          );
        });
        x += column.width;
      }
    } else if (a.type === "LABEL") {
      const [tx, ty] = toPt(a.targetPoint);
      const [lx, ly] = toPt(a.labelPoint);
      out.push(
        `<line x1="${tx}" y1="${ty}" x2="${lx}" y2="${ly}" stroke="#000" stroke-width="0.4"/>`,
        `<circle cx="${tx}" cy="${ty}" r="1.6"/>`,
        `<circle cx="${lx}" cy="${ly}" r="7" fill="#fff" stroke="#000" stroke-width="0.6"/>`,
        `<text x="${lx}" y="${ly + 3}" font-family="Arial" font-size="8" text-anchor="middle">${escape(a.label)}</text>`
      );
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_PT.width * 2}" height="${SHEET_PT.height * 2}" viewBox="0 0 ${SHEET_PT.width} ${SHEET_PT.height}">` +
    '<defs><pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M1 4 L3 1 L4 4 Z" fill="none" stroke="#5f6b6b" stroke-width="0.3"/></pattern></defs>' +
    `<rect width="100%" height="100%" fill="#fff"/>${out.join("")}</svg>`
  );
}

// --- main ----------------------------------------------------------------------

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

const outPath = readArg("--out");
if (!outPath) {
  console.error("usage: --out <file.zip> [--preview <file.svg>]");
  process.exit(1);
}

const projectData = buildProjectData({ name: "RELEVE - BANDE DE RIVE" });
const report = validate(projectData);

const zip = new JSZip();
zip.file("project_data.json", JSON.stringify(projectData));
const buffer = await zip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
  compressionOptions: { level: 6 },
});
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, buffer);

const previewPath = readArg("--preview");
if (previewPath) fs.writeFileSync(previewPath, buildPreviewSvg(projectData));

console.log(
  JSON.stringify({ ...report, out: outPath, bytes: buffer.length }, null, 2)
);
