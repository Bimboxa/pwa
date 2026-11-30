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
import preparePromptIaScopeOutput from "./preparePromptIaScopeOutput.js";
import {
  getAvailablePromptIaScopeKinds,
  getPromptIaScopeRequest,
} from "./promptIaScopeListingKinds.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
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

function buildContext(selectedKeys, { modules = MODULES, format } = {}) {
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
