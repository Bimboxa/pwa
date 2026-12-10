import { test } from "node:test";
import assert from "node:assert/strict";

import getTagLinksPatch from "./getTagLinksPatch.js";

const templates = [
  { id: "t1", mappingCategories: ["OUVRAGE:SOL"] },
  {
    id: "t2",
    mappingCategories: [{ nomenclatureKey: "OUVRAGE", categoryKey: "VCT" }],
  },
  { id: "t3", mappingCategories: ["OUVRAGE:SOL", "OUVRAGE:VCT"] },
  { id: "t4", mappingCategories: ["PSC:EAU"] },
  { id: "t5" },
];

const object = (props) => ({ id: "o1", unit: "M²", ...props });

test("no tag link: nothing to do", () => {
  assert.equal(getTagLinksPatch(object(), templates), null);
});

test("links the templates carrying the tag, default formula not stored", () => {
  const patch = getTagLinksPatch(
    object({ tagLinks: [{ tagKey: "OUVRAGE:SOL", formula: "" }] }),
    templates,
    { defaultFormula: "S" }
  );
  assert.deepEqual(patch.changes, { linkedTemplateIds: ["t1", "t3"] });
  assert.equal(patch.linkedCount, 2);
});

test("add only: existing template links are kept", () => {
  const patch = getTagLinksPatch(
    object({
      linkedTemplateIds: ["t4", "t1"],
      tagLinks: [{ tagKey: "OUVRAGE:SOL", formula: "" }],
    }),
    templates,
    { defaultFormula: "S" }
  );
  assert.deepEqual(patch.changes.linkedTemplateIds, ["t4", "t1", "t3"]);
  assert.equal(patch.linkedCount, 1);
});

test("the tag formula overwrites the template formula", () => {
  const patch = getTagLinksPatch(
    object({
      linkedTemplateIds: ["t1", "t3"],
      qtyFormulas: [
        { annotationTemplateId: "t1", formula: "S*2" },
        { annotationTemplateId: "t4", formula: "L" },
      ],
      tagLinks: [{ tagKey: "OUVRAGE:SOL", formula: "S * 1.1" }],
    }),
    templates,
    { defaultFormula: "S" }
  );
  assert.equal(patch.linkedCount, 0);
  assert.equal(patch.changes.linkedTemplateIds, undefined);
  const byId = Object.fromEntries(
    patch.changes.qtyFormulas.map((f) => [f.annotationTemplateId, f.formula])
  );
  assert.deepEqual(byId, { t4: "L", t1: "S * 1.1", t3: "S * 1.1" });
});

test("an empty tag formula resets a custom formula to the default", () => {
  const patch = getTagLinksPatch(
    object({
      linkedTemplateIds: ["t1", "t3"],
      qtyFormulas: [{ annotationTemplateId: "t1", formula: "S*2" }],
      tagLinks: [{ tagKey: "OUVRAGE:SOL", formula: "" }],
    }),
    templates,
    { defaultFormula: "S" }
  );
  assert.deepEqual(patch.changes, { qtyFormulas: [] });
});

test("several linked tags on one template: the first tag wins", () => {
  const patch = getTagLinksPatch(
    object({
      tagLinks: [
        { tagKey: "OUVRAGE:VCT", formula: "L*H" },
        { tagKey: "OUVRAGE:SOL", formula: "S*2" },
      ],
    }),
    templates,
    { defaultFormula: "S" }
  );
  assert.deepEqual(patch.changes.linkedTemplateIds, ["t2", "t3", "t1"]);
  const byId = Object.fromEntries(
    patch.changes.qtyFormulas.map((f) => [f.annotationTemplateId, f.formula])
  );
  assert.deepEqual(byId, { t2: "L*H", t3: "L*H", t1: "S*2" });
});

test("already in sync: null", () => {
  const patch = getTagLinksPatch(
    object({
      linkedTemplateIds: ["t1", "t3"],
      tagLinks: [{ tagKey: "OUVRAGE:SOL", formula: "s" }],
    }),
    templates,
    { defaultFormula: "S" }
  );
  assert.equal(patch, null);
});
