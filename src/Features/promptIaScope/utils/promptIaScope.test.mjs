import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import buildPromptIaScopeContext from "./buildPromptIaScopeContext.js";
import buildPromptIaScopeInstructions, {
  ANNOTATION_SECTIONS,
  BUSINESS_OBJECTS_SECTION,
  ISSUES_SECTION,
} from "./buildPromptIaScopeInstructions.js";
import extractMarkdownSection from "./extractMarkdownSection.js";
import applyPromptIaImportOptions, {
  getBaseMapsWithoutAnnotations,
} from "./filterPromptIaBaseMaps.js";
import getPromptIaZoomTiles, {
  getZoomTileFrame,
} from "./getPromptIaZoomTiles.js";
import buildPromptIaEmptyScopeInstructions, {
  buildPromptIaEmptyScopeContext,
} from "./buildPromptIaEmptyScopeInstructions.js";
import preparePromptIaScopeOutput, {
  preparePromptIaScopeCreationOutput,
} from "./preparePromptIaScopeOutput.js";
import {
  getAvailablePromptIaScopeKinds,
  getPromptIaScopeRequest,
} from "./promptIaScopeListingKinds.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const scopeDeltas = read(
  "../../promptIaProject/docs/PROMPT_IA_SCOPE_INSTRUCTIONS.md"
);
const scopeBody = read("../docs/PROMPT_IA_EXISTING_SCOPE_INSTRUCTIONS.md");
const projectBody = read(
  "../../promptIaProject/docs/PROMPT_IA_PROJECT_INSTRUCTIONS.md"
);

let counter = 0;
const newId = () => `new_${++counter}`;

const MODULES = [
  { key: "SCOPE", label: "Krto" },
  { key: "MAP", label: "Dessin" },
  { key: "BUSINESS_OBJECTS_QUANTITY", label: "Quantités" },
];

function buildContext(selectedKeys, { modules = MODULES, format, zooms } = {}) {
  const kinds = getAvailablePromptIaScopeKinds(modules);
  return buildPromptIaScopeContext({
    project: { name: "La Deume", clientRef: "24-118" },
    scopeName: "Repérage",
    description: "Reprendre la DPGF.",
    requested: getPromptIaScopeRequest(kinds, selectedKeys),
    format,
    baseMaps: [
      {
        id: "bm_real_1",
        name: "Plan RdC",
        folder: "Plans",
        image: { file: "plan-01-plan-rdc.png", width: 3000, height: 2000 },
        refSize: { width: 6000, height: 4000 },
        meterByPx: 0.01,
        zooms,
        source: {
          file: "plan-01-plan-rdc.pdf",
          pageNumber: 1,
          sourcePageNumber: 3,
          rotation: 0,
          bboxInRatio: { x1: 0, y1: 0, x2: 1, y2: 1 },
          page: { view: [0, 0, 1190, 842], rotate: 0 },
        },
      },
    ],
    attachments: [{ name: "DPGF.pdf", file: "DPGF.pdf", pageCount: 4 }],
  });
}

const answer = () => ({
  version: "1.0",
  coordinateSpace: "image",
  baseMaps: [{ id: "x", name: "ignored", source: { file: "nope.pdf" } }],
  scopes: [
    {
      name: "Repérage",
      listings: [
        {
          name: "Étanchéité",
          annotationTemplates: [
            { id: "tpl_membrane", label: "Membrane", type: "POLYGON" },
          ],
          annotations: [
            {
              id: "a1",
              type: "POLYGON",
              baseMapId: "bm_real_1",
              annotationTemplateId: "tpl_membrane",
              closeLine: true,
              points: [
                { x: 0.1, y: 0.1 },
                { x: 0.4, y: 0.1 },
                { x: 0.4, y: 0.4 },
              ],
            },
          ],
        },
      ],
      businessObjectListings: [
        {
          name: "DPGF",
          type: "QUANTITY",
          businessObjects: [
            { id: "o1", parentId: null, label: "Étanchéité", isTitle: true },
            {
              id: "o2",
              parentId: "o1",
              label: "Membrane bicouche",
              unit: "M²",
              refQty: 404,
              annotationTemplateIds: ["tpl_membrane", "tpl_inconnu"],
            },
          ],
        },
      ],
      issues: [{ label: "Échelle à vérifier", annotationIds: ["a1"] }],
    },
  ],
});

const OPTIONS = {
  existingBaseMapIds: ["bm_real_1"],
  scope: { id: "scope_1", name: "Repérage" },
  businessObjectListingTypes: ["QUANTITY"],
  issuesEnabled: false,
  newId,
};

test("offers only the kinds of the active modules", () => {
  const kinds = getAvailablePromptIaScopeKinds(MODULES);
  assert.deepEqual(
    kinds.map((k) => k.key),
    ["ANNOTATIONS", "QUANTITY"]
  );
  assert.equal(kinds[1].label, "Quantités");
  assert.deepEqual(getPromptIaScopeRequest(kinds, ["QUANTITY", "ISSUE"]), {
    annotations: false,
    businessObjectListingTypes: ["QUANTITY"],
    issues: false,
  });
});

test("extracts a level-2 section with its sub-sections", () => {
  const md = "## A\n\ntext\n\n### A.1\n\nmore\n\n## B\n\nother";
  assert.equal(
    extractMarkdownSection(md, "A"),
    "## A\n\ntext\n\n### A.1\n\nmore"
  );
  assert.equal(extractMarkdownSection(md, "C"), null);
  for (const name of [
    ...ANNOTATION_SECTIONS,
    BUSINESS_OBJECTS_SECTION,
    ISSUES_SECTION,
  ])
    assert.ok(extractMarkdownSection(projectBody, name), name);
});

test("instructions only carry the sections of the kinds asked", () => {
  const full = buildPromptIaScopeInstructions({
    context: buildContext(["ANNOTATIONS", "QUANTITY"]),
    scopeBody,
    projectBody,
  });
  assert.match(full, /## Annotations/);
  assert.match(full, /## Ouvrages \(DPGF\)/);
  assert.match(full, /## Lien par modèle/);
  assert.match(full, /"type": "QUANTITY"/);
  assert.doesNotMatch(full, /## Points d'attention/);
  assert.doesNotMatch(full, /## Fonds de plan\n/);
  assert.match(full, /resultat\.zip/);

  const annotationsOnly = buildPromptIaScopeInstructions({
    context: buildContext(["ANNOTATIONS"], { format: "json" }),
    scopeBody,
    projectBody,
  });
  assert.doesNotMatch(annotationsOnly, /## Ouvrages \(DPGF\)/);
  assert.doesNotMatch(annotationsOnly, /"refQty"/);
  assert.match(annotationsOnly, /une seule ligne/);
});

test("contexte.json keeps the real base map ids and the answer format", () => {
  const context = buildContext(["ANNOTATIONS", "QUANTITY"], { format: "json" });
  assert.equal(context.baseMaps[0].id, "bm_real_1");
  assert.equal(context.baseMaps[0].widthMeters, 60);
  assert.equal(context.baseMaps[0].pixelsPerCm, 0.5);
  assert.deepEqual(context.output.coordinateSpaces, [
    "image",
    "pdf_user_space",
  ]);
  assert.equal(context.output.format, "json");
  assert.deepEqual(context.output.scopeKeys, [
    "name",
    "listings",
    "businessObjectListings",
  ]);
});

test("annotates existing base maps and links articles to templates", () => {
  const prepared = preparePromptIaScopeOutput(answer(), OPTIONS);
  assert.equal(prepared.ok, true, prepared.error);
  const { scope } = prepared;
  assert.equal(scope.id, "scope_1");
  const [listing] = scope.listings;
  assert.equal(listing.annotations[0].baseMapId, "bm_real_1");
  const templateId = listing.annotationTemplates[0].id;
  assert.notEqual(templateId, "tpl_membrane");

  const [quantities] = scope.businessObjectListings;
  assert.equal(quantities.type, "QUANTITY");
  const article = quantities.items.find((item) => !item.isTitle);
  assert.deepEqual(article.linkedTemplateIds, [templateId]);
  assert.deepEqual(quantities.items[0].linkedTemplateIds, []);

  // « Points » module inactive: the issues are dropped, with a warning
  assert.deepEqual(scope.issues, []);
  assert.ok(prepared.warnings.some((w) => /point d'attention ignoré/.test(w)));
  assert.ok(prepared.warnings.some((w) => /modèle\(s\)/.test(w)));
  assert.ok(prepared.chips.includes("1 article relié"));
});

test("drops the listings of an inactive module, rejects unknown base maps", () => {
  const dropped = preparePromptIaScopeOutput(answer(), {
    ...OPTIONS,
    businessObjectListingTypes: [],
  });
  assert.equal(dropped.ok, true);
  assert.equal(dropped.scope.businessObjectListings.length, 0);

  const unknown = preparePromptIaScopeOutput(answer(), {
    ...OPTIONS,
    existingBaseMapIds: [],
  });
  assert.equal(unknown.ok, false);
  assert.match(unknown.error, /baseMapId inconnu/);
});

test("accepts the bare scope keys at the root", () => {
  const [scope] = answer().scopes;
  const prepared = preparePromptIaScopeOutput(
    { version: "1.0", listings: scope.listings },
    OPTIONS
  );
  assert.equal(prepared.ok, true, prepared.error);
  assert.equal(prepared.scope.listings.length, 1);
});

test("zoom tiles cover the base map, overlap and stay readable", () => {
  const size = { width: 4778, height: 3378 };
  const tiles = getPromptIaZoomTiles(size);
  assert.equal(tiles.length, 12);
  assert.deepEqual(
    tiles.slice(0, 5).map((tile) => tile.key),
    ["L1C1", "L1C2", "L1C3", "L1C4", "L2C1"]
  );
  for (const tile of tiles) {
    assert.ok(Math.max(tile.out.width, tile.out.height) <= 1500);
    // full resolution: one px of the tile is one px of the base map
    assert.equal(tile.out.width, tile.px.width);
  }
  const [first, second] = tiles;
  assert.equal(first.px.x, 0);
  assert.ok(second.px.x < first.px.x + first.px.width);
  const last = tiles.at(-1);
  assert.equal(last.px.x + last.px.width, size.width);
  assert.equal(last.px.y + last.px.height, size.height);
  assert.deepEqual(getZoomTileFrame(last, size).x1, 1);

  // a small base map is already seen at full resolution
  assert.deepEqual(getPromptIaZoomTiles({ width: 1400, height: 900 }), []);
  // a huge one is capped, its tiles scaled down
  const huge = getPromptIaZoomTiles({ width: 20000, height: 10000 });
  assert.equal(huge.length, 16);
  assert.ok(huge.every((tile) => tile.out.width <= 1500));
});

test("instructions impose the zoom procedure only when zooms are sent", () => {
  const zooms = [
    {
      file: "plan-01-plan-rdc-zoom-L1C1.png",
      row: 1,
      col: 1,
      width: 1500,
      height: 1400,
      frame: { x0: 0, y0: 0, x1: 0.26, y1: 0.35 },
    },
  ];
  const withZooms = buildContext(["ANNOTATIONS"], { zooms });
  assert.deepEqual(withZooms.baseMaps[0].zooms, zooms);
  const text = buildPromptIaScopeInstructions({
    context: withZooms,
    scopeBody,
    projectBody,
  });
  assert.match(text, /## Zooms haute définition/);
  assert.match(text, /`x = 0\.13`, `y = 0\.175`/);

  const without = buildContext(["ANNOTATIONS"]);
  assert.equal("zooms" in without.baseMaps[0], false);
  assert.doesNotMatch(
    buildPromptIaScopeInstructions({
      context: without,
      scopeBody,
      projectBody,
    }),
    /## Zooms haute définition/
  );
  // no annotation asked: nothing to read on the zooms
  assert.doesNotMatch(
    buildPromptIaScopeInstructions({
      context: buildContext(["QUANTITY"], { zooms }),
      scopeBody,
      projectBody,
    }),
    /## Zooms haute définition/
  );
});

test("empty Krto: flat files, base maps asked, only the ticked kinds", () => {
  const kinds = getAvailablePromptIaScopeKinds(MODULES);
  const context = buildPromptIaEmptyScopeContext({
    project: { name: "La Deume", clientRef: "24-118" },
    scopeName: "Repérage",
    description: "Créer les plans et la DPGF.",
    files: [
      { path: "plans.pdf", pageCount: 3, pages: [] },
      { path: "DPGF.xlsx", csvs: [{ file: "DPGF__lot-05.csv" }] },
    ],
    requested: getPromptIaScopeRequest(kinds, ["QUANTITY"]),
  });
  assert.equal(context.kind, "EMPTY_SCOPE");
  assert.equal(context.scope.name, "Repérage");
  assert.equal(context.requested.baseMaps, true);
  assert.deepEqual(context.output.businessObjectListingTypes, ["QUANTITY"]);
  assert.equal(context.output.scopeKeys.includes("issues"), false);
  assert.ok(context.output.zipEntries.includes("pdfs/<nom>.pdf"));

  const text = buildPromptIaEmptyScopeInstructions({
    context,
    scopeDeltas,
    projectBody,
  });
  assert.match(text, /`plans\.pdf` — 3 page\(s\)/);
  assert.match(text, /`DPGF__lot-05\.csv`/);
  assert.match(text, /## Listes demandées/);
  assert.match(text, /\*\*Aucune annotation\*\*/);
  assert.match(text, /\*\*Aucun point d'attention\*\*/);
  // the base maps and the answer zip stay described
  assert.match(text, /\n## Fonds de plan\n/);
  assert.match(text, /\n## Forme de la réponse\n/);
  assert.match(text, /\n## Ouvrages \(DPGF\)\n/);
  // the sections of the kinds not asked are gone
  assert.doesNotMatch(text, /\n## Annotations\n/);
  assert.doesNotMatch(text, /\n## Points d'attention\n/);

  const full = buildPromptIaEmptyScopeInstructions({
    context: buildPromptIaEmptyScopeContext({
      project: {},
      scopeName: "Repérage",
      files: [],
      requested: getPromptIaScopeRequest(kinds, ["ANNOTATIONS", "QUANTITY"]),
    }),
    scopeDeltas,
    projectBody,
  });
  assert.match(full, /\n## Annotations\n/);
  assert.match(full, /## Lien par modèle/);
});

test("an answer that creates its base maps lands in the Krto", () => {
  const data = {
    coordinateSpace: "image",
    warnings: [],
    baseMaps: [{ id: "bm_new_1", name: "RDC", listing: "PLAN" }],
    scopes: [
      {
        id: "s_ai",
        name: "Autre nom",
        listings: [
          {
            id: "l1",
            name: "Étanchéité",
            annotationTemplates: [{ id: "t1" }],
            annotations: [{ id: "a1", baseMapId: "bm_new_1" }],
          },
        ],
        businessObjectListings: [
          {
            type: "QUANTITY",
            items: [{ id: "o1", linkedTemplateIds: ["t1"] }],
          },
          { type: "STANDARD", items: [{ id: "o2" }] },
        ],
        issues: [{ label: "À vérifier" }],
      },
    ],
  };
  const prepared = preparePromptIaScopeCreationOutput(data, {
    scope: { id: "scope_1", name: "Repérage" },
    businessObjectListingTypes: ["QUANTITY"],
    issuesEnabled: false,
  });
  assert.equal(prepared.ok, true);
  assert.equal(prepared.scope.id, "scope_1");
  assert.equal(prepared.scope.businessObjectListings.length, 1);
  assert.deepEqual(prepared.scope.issues, []);
  assert.equal(prepared.chips[0], "1 fond de plan");
  assert.equal(prepared.warnings.length, 2);

  // plans alone are worth importing
  const plansOnly = preparePromptIaScopeCreationOutput(
    { ...data, scopes: [] },
    { scope: { id: "scope_1", name: "Repérage" } }
  );
  assert.equal(plansOnly.ok, true);
  assert.deepEqual(plansOnly.chips, ["1 fond de plan"]);
});

test("import option: base maps without annotations are left out", () => {
  const data = {
    baseMaps: [{ id: "b1" }, { id: "b2" }, { id: "b3" }, { id: "b4" }],
    site: { reference: { type: "BASE_MAP", baseMapId: "b3" } },
  };
  const scope = {
    listings: [
      { annotations: [{ baseMapId: "b1" }, { baseMapId: "b1" }] },
      { annotations: [] },
    ],
  };
  assert.deepEqual(
    getBaseMapsWithoutAnnotations(data, scope).map((b) => b.id),
    ["b2", "b4"]
  );
  // option off: untouched
  assert.equal(applyPromptIaImportOptions(data, scope), data);
  const filtered = applyPromptIaImportOptions(data, scope, {
    skipBaseMapsWithoutAnnotations: true,
  });
  // the placement reference is kept
  assert.deepEqual(
    filtered.baseMaps.map((b) => b.id),
    ["b1", "b3"]
  );
  assert.equal(data.baseMaps.length, 4);
});

const EXISTING_LISTINGS = [
  {
    id: "listing_real",
    name: "Repérage ITE",
    templates: [
      { id: "tpl_real_facade", label: "Façade", type: "POLYLINE", height: 3 },
      {
        id: "tpl_real_window",
        label: "Fenêtre A",
        type: "POLYGON",
        subtractOnContact: true,
      },
    ],
    annotations: [
      {
        annotationTemplateId: "tpl_real_facade",
        baseMapId: "bm_real_1",
        type: "POLYLINE",
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.6, y: 0.1 },
        ],
      },
    ],
    annotationsTotal: 1,
  },
];

const continuedAnswer = () => ({
  version: "1.0",
  coordinateSpace: "image",
  scopes: [
    {
      name: "Repérage",
      listings: [
        {
          existingListingId: "listing_real",
          annotationTemplates: [
            // an existing template copied back, and a new one
            { id: "tpl_real_window", label: "Fenêtre A", type: "POLYGON" },
            { id: "tpl_door", label: "Porte", type: "POLYGON" },
          ],
          annotations: [
            {
              id: "a1",
              type: "POLYGON",
              baseMapId: "bm_real_1",
              annotationTemplateId: "tpl_real_window",
              closeLine: true,
              points: [
                { x: 0.2, y: 0.2 },
                { x: 0.3, y: 0.2 },
                { x: 0.3, y: 0.3 },
              ],
            },
            {
              id: "a2",
              type: "POLYGON",
              baseMapId: "bm_real_1",
              annotationTemplateId: "tpl_door",
              closeLine: true,
              points: [
                { x: 0.5, y: 0.2 },
                { x: 0.6, y: 0.2 },
                { x: 0.6, y: 0.3 },
              ],
            },
          ],
        },
      ],
      businessObjectListings: [
        {
          name: "DPGF",
          type: "QUANTITY",
          businessObjects: [
            {
              id: "o1",
              parentId: null,
              label: "Façades",
              unit: "ML",
              annotationTemplateIds: ["tpl_real_facade"],
            },
          ],
        },
      ],
    },
  ],
});

test("contexte.json carries what is drawn already and the base map geometry", () => {
  const kinds = getAvailablePromptIaScopeKinds(MODULES);
  const context = buildPromptIaScopeContext({
    project: { name: "ITE Danton" },
    scopeName: "Métré ITE",
    requested: getPromptIaScopeRequest(kinds, ["ANNOTATIONS"]),
    baseMaps: [
      {
        id: "bm_real_1",
        name: "Etage 1",
        image: { file: "plan-01.png", width: 100, height: 100 },
        refSize: { width: 100, height: 100 },
        meterByPx: 0.1,
        source: null,
        geometry: { orientation: "HORIZONTAL", altitude: 3 },
      },
      {
        id: "bm_real_2",
        name: "Façade 1",
        image: { file: "plan-02.png", width: 100, height: 100 },
        refSize: { width: 100, height: 100 },
        meterByPx: 0.1,
        source: null,
        geometry: {
          orientation: "VERTICAL",
          altitudeTop: 26,
          altitudeBottom: -1,
          traces: [
            {
              baseMapId: "bm_real_1",
              a: { x: 0.1, y: 0.2 },
              b: { x: 0.9, y: 0.2 },
              offsetPerMeter: { x: 0, y: -0.01 },
            },
          ],
          offsetZones: [
            {
              label: "Z-01",
              offset: -0.4,
              polygon: [
                [0, 0],
                [0.5, 0],
                [0.5, 1],
                [0, 1],
              ],
            },
          ],
        },
      },
    ],
    existingListings: EXISTING_LISTINGS,
  });

  const [plan, facade] = context.baseMaps;
  assert.equal(plan.orientation, "HORIZONTAL");
  assert.equal(plan.altitude, 3);
  assert.equal(plan.traces, undefined);
  assert.equal(facade.orientation, "VERTICAL");
  assert.equal(facade.altitudeTop, 26);
  assert.equal(facade.traces[0].baseMapId, "bm_real_1");
  assert.equal(facade.offsetZones[0].offset, -0.4);

  const [listing] = context.existingListings;
  assert.equal(listing.id, "listing_real");
  assert.equal(listing.templates[1].subtractOnContact, true);
  assert.equal(listing.annotations.length, 1);
  assert.equal(listing.annotationsTotal, 1);
  assert.equal(context.output.existingListingKey, "existingListingId");

  const markdown = buildPromptIaScopeInstructions({
    context,
    scopeBody,
    projectBody,
  });
  assert.match(markdown, /## Poursuivre un repérage existant/);
  assert.match(markdown, /## Géométrie des fonds de plan/);
  assert.match(markdown, /## Modèles « au contact »/);
  assert.match(markdown, /« Repérage ITE », `id` `listing_real`/);
  assert.match(markdown, /chaque `existingListingId` est un `id`/);
});

test("a listing of the answer continues an existing one", () => {
  const prepared = preparePromptIaScopeOutput(continuedAnswer(), {
    ...OPTIONS,
    existingListings: EXISTING_LISTINGS,
  });
  assert.equal(prepared.ok, true, prepared.error);
  const [listing] = prepared.scope.listings;
  assert.equal(listing.isExisting, true);
  // the real ids are kept: listing, existing template
  assert.equal(listing.id, "listing_real");
  assert.equal(listing.name, "Repérage ITE");
  assert.equal(listing.annotations[0].annotationTemplateId, "tpl_real_window");
  // only the NEW template is created, with a fresh id
  assert.equal(listing.annotationTemplates.length, 1);
  assert.notEqual(listing.annotationTemplates[0].id, "tpl_door");
  assert.equal(
    listing.annotations[1].annotationTemplateId,
    listing.annotationTemplates[0].id
  );
  // the existing templates its annotations use, for the import
  assert.deepEqual(
    listing.existingAnnotationTemplates.map((t) => t.id),
    ["tpl_real_window"]
  );
  // an article linked to an existing template by its real id
  const [quantities] = prepared.scope.businessObjectListings;
  assert.deepEqual(quantities.items[0].linkedTemplateIds, ["tpl_real_facade"]);
  assert.ok(prepared.chips.includes("1 liste complétée"));
  assert.ok(!prepared.chips.some((chip) => /^1 liste$/.test(chip)));
});

test("an unknown existingListingId falls back to a new listing", () => {
  const json = continuedAnswer();
  json.scopes[0].listings[0].existingListingId = "listing_gone";
  json.scopes[0].listings[0].name = "Ouvertures";
  json.scopes[0].businessObjectListings = [];
  const prepared = preparePromptIaScopeOutput(json, {
    ...OPTIONS,
    existingListings: EXISTING_LISTINGS,
  });
  assert.equal(prepared.ok, true, prepared.error);
  const [listing] = prepared.scope.listings;
  assert.equal(listing.isExisting, undefined);
  assert.notEqual(listing.id, "listing_gone");
  assert.equal(listing.annotationTemplates.length, 2);
  assert.ok(prepared.warnings.some((w) => /existingListingId inconnu/.test(w)));
});

test("a continued listing may only correct existing annotations", () => {
  const prepared = preparePromptIaScopeOutput(
    {
      version: "1.0",
      scopes: [
        {
          name: "Repérage",
          listings: [
            {
              existingListingId: "listing_real",
              annotationUpdates: [
                { id: "ann_real_1", height: 24.6, offsetZ: 1.2 },
                // same annotation again: the changes add up
                { id: "ann_real_1", label: "Façade nord" },
                // unusable: no id, no valid value
                { height: 3 },
                { id: "ann_real_2", height: "haut" },
              ],
            },
            // a new listing cannot correct anything
            {
              name: "Nouvelle",
              annotationTemplates: [
                { id: "tpl_x", label: "X", type: "POLYLINE" },
              ],
              annotationUpdates: [{ id: "ann_real_3", height: 1 }],
            },
          ],
        },
      ],
    },
    { ...OPTIONS, existingListings: EXISTING_LISTINGS }
  );
  assert.equal(prepared.ok, true, prepared.error);
  const [continued, created] = prepared.scope.listings;
  assert.deepEqual(continued.annotationUpdates, [
    {
      id: "ann_real_1",
      changes: { height: 24.6, offsetZ: 1.2, label: "Façade nord" },
    },
  ]);
  assert.equal(continued.annotations.length, 0);
  assert.equal(created.annotationUpdates, undefined);
  assert.ok(prepared.chips.includes("1 annotation corrigée"));
  assert.ok(prepared.warnings.some((w) => /2 correction\(s\) ignorée/.test(w)));
  assert.ok(
    prepared.warnings.some((w) => /réservé à une liste existante/.test(w))
  );
});
