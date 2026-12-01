import { test } from "node:test";
import assert from "node:assert/strict";

import buildPromptIaDpgfSection from "./buildPromptIaDpgfSection.js";

test("DPGF section: one template per drawing, files and csv sheets named", () => {
  const text = buildPromptIaDpgfSection({
    attachments: [
      { file: "DPGF.xlsx", csvs: [{ file: "DPGF__lot-03.csv" }] },
      { file: "CCTP.pdf" },
    ],
  }).join("\n");
  assert.match(text, /^## Modèles dérivés de la DPGF/);
  assert.match(text, /`DPGF\.xlsx`, `DPGF__lot-03\.csv`, `CCTP\.pdf`/);
  assert.match(text, /pas un article/);
  assert.match(text, /`description`/);
  // nothing about existing templates when the listing has none
  assert.doesNotMatch(text, /contient déjà des modèles/);
});

test("DPGF section: existing templates are reused", () => {
  const text = buildPromptIaDpgfSection({ hasTemplates: true }).join("\n");
  assert.match(text, /contient déjà des modèles/);
  assert.match(text, /Pas de doublon de modèle/);
});
