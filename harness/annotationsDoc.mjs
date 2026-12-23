// Builds the annotation catalogue document: for every entry of a catalogue
// folder, the 2D image, the 3D image, the key fields of the annotation and
// the quantities computed by the app next to the expected (theoretical) ones.
//
//   node harness/annotationsDoc.mjs harness/scenes/annotations output/annotations-doc
//
// Writes <out>/annotations.pdf, <out>/annotations.html, <out>/report.json and
// the images. Exits with code 1 when a computed quantity is off its theory.
//
// A catalogue entry is a map2d scene (see harness/README.md) plus:
//   doc: { group, title, description, keyFields, measuredId?, notes?,
//          theory?: { <qty>: { value, formula } } | { enabled: false },
//          pieces?: [{ label, theory }] }
//   threed: false | { camera?, renderMode? }
//   operation?: a command of the app run on the scene before it is drawn
//     and measured (see harness/scene3d/runOperation.js). `doc.pieces` then
//     gives the theory of each annotation the command leaves, the cutter
//     aside, from the largest surface to the smallest.
//
// The theory values are written by hand in the entries: they must stay
// independent of the app code they check.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { openSession } from "./lib/session.mjs";

// a computed quantity matches its theory within 0.5 % (or 1 mm / 1 cm²)
const RELATIVE_TOLERANCE = 0.005;
const ABSOLUTE_TOLERANCE = 0.001;

const QTY_LABELS = {
  count: "Nombre",
  length: "Longueur (m)",
  surface: "Surface (m²)",
  surfaceDeveloped: "Surface développée (m²)",
  surfaceVpp: "Surface vide pour plein (m²)",
  subtractedSurface: "Surface après soustraction (m²)",
};

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const formatNumber = (value) =>
  Number.isFinite(value)
    ? value.toLocaleString("fr-FR", { maximumFractionDigits: 3 })
    : "—";

// 3D twin of a catalogue entry: same base maps and annotations, seen from
// the front right of the 2D framing unless the entry gives a camera.
function toScene3d(entry) {
  const [cx, cy] = entry.view?.centerM ?? [0, 0];
  const widthM = entry.view?.widthM ?? 6;
  const topM = Math.max(
    0,
    ...entry.annotations.map(
      (a) => (Number(a.height) || 0) + (Number(a.offsetZ) || 0)
    )
  );
  const target = [cx, topM / 2, cy];
  return {
    kind: "scene3d",
    size: entry.size,
    renderMode: entry.threed.renderMode ?? "STANDARD",
    baseMaps: entry.baseMaps,
    annotations: entry.annotations,
    resolvedAnnotations: entry.resolvedAnnotations,
    grid: entry.grid,
    camera: entry.threed.camera ?? {
      position: [
        cx + 0.35 * widthM,
        topM / 2 + 0.5 * widthM,
        cy + 0.75 * widthM,
      ],
      target,
    },
  };
}

// Value of a key field: what the entry declares (metres for the geometry),
// else what the app resolved (defaults of the drawing shape).
function getFieldValue(key, spec, resolved, entry) {
  if (key === "@operation") return JSON.stringify(entry.operation);
  if (key === "@result") return JSON.stringify(entry.operationResult);
  const listMatch = key.match(/^(\w+)\[\]\.(\w+)$/);
  if (listMatch) {
    const [, listKey, itemKey] = listMatch;
    const items = spec[`${listKey}M`] ?? resolved[listKey] ?? [];
    const values = items
      .map((item) => (Array.isArray(item) ? undefined : item?.[itemKey]))
      .map((value) => (value === undefined ? "—" : value));
    return values.join(", ");
  }
  const value = spec[`${key}M`] ?? spec[key] ?? resolved[key];
  if (value === undefined || value === null) return "—";
  if (key === "image") return path.basename(value.imageUrlClient ?? "");
  if (typeof value === "object") {
    const json = JSON.stringify(value);
    return json.length > 90 ? `${json.slice(0, 87)}…` : json;
  }
  return value;
}

function compareQties(theory, qties) {
  if (!theory) return { rows: [], ok: null };
  if (theory.enabled === false) {
    const ok = !qties?.enabled;
    return { rows: [], ok, expectsNoQties: true };
  }
  const rows = Object.entries(theory).map(([key, { value, formula }]) => {
    const computed = qties?.[key];
    const gap = Number.isFinite(computed) ? computed - value : NaN;
    const tolerance = Math.max(
      ABSOLUTE_TOLERANCE,
      Math.abs(value) * RELATIVE_TOLERANCE
    );
    return {
      key,
      formula,
      theory: value,
      computed,
      gap,
      gapPercent: value ? (gap / value) * 100 : null,
      ok: Number.isFinite(gap) && Math.abs(gap) <= tolerance,
    };
  });
  return { rows, ok: rows.every((row) => row.ok) };
}

const VERDICTS = {
  true: ["ok", "conforme"],
  false: ["ko", "écart"],
  null: ["na", "sans quantité"],
};

function renderCheckHtml({ label, qties, comparison }) {
  const qtyRows = comparison.rows
    .map(
      (row) => `<tr>
        <td>${QTY_LABELS[row.key] ?? row.key}</td>
        <td class="num">${formatNumber(row.computed)}</td>
        <td class="num">${formatNumber(row.theory)}</td>
        <td>${escapeHtml(row.formula)}</td>
        <td class="num">${
          row.gapPercent === null
            ? formatNumber(row.gap)
            : `${formatNumber(row.gapPercent)} %`
        }</td>
        <td class="${row.ok ? "ok" : "ko"}">${row.ok ? "✓" : "✗"}</td>
      </tr>`
    )
    .join("");
  const title = label ? `<h4>${escapeHtml(label)}</h4>` : "";
  if (comparison.expectsNoQties) {
    return `${title}<p>Aucune quantité attendue (objet de dessin). Appli :
      ${qties?.enabled ? "quantités activées ✗" : "aucune quantité ✓"}</p>`;
  }
  if (!comparison.rows.length) {
    return `${title}<p>Pas de longueur ni de surface pour ce type. Appli :
      <code>${escapeHtml(JSON.stringify(qties))}</code></p>`;
  }
  return `${title}<table class="qties"><thead><tr><th>Quantité</th><th>Appli</th>
    <th>Théorie</th><th>Formule</th><th>Écart</th><th></th></tr></thead>
    <tbody>${qtyRows}</tbody></table>`;
}

function renderEntryHtml(result) {
  const { entry, name, images, fields, checks, comparison } = result;
  const [verdictClass, verdictLabel] = VERDICTS[comparison.ok];
  const isOperation = Boolean(entry.operation);
  const figures = [
    images.before3d && [images.before3d, "Avant l'opération (3D)"],
    [images.map2d, isOperation ? "Après (2D)" : "Éditeur 2D"],
    images.scene3d && [
      images.scene3d,
      isOperation ? "Après (3D)" : "Éditeur 3D",
    ],
  ]
    .filter(Boolean)
    .map(
      ([src, caption]) =>
        `<figure><img src="${src}" /><figcaption>${caption}</figcaption></figure>`
    );
  if (!images.scene3d) {
    figures.push(
      `<figure class="none"><div>Pas de représentation 3D dans ce document</div></figure>`
    );
  }
  return `<section class="entry">
    <div class="group">${escapeHtml(entry.doc.group)}</div>
    <h2>${escapeHtml(entry.doc.title)}
      <span class="badge ${verdictClass}">${verdictLabel}</span></h2>
    <div class="name">${escapeHtml(name)}</div>
    <p>${escapeHtml(entry.doc.description)}</p>
    <div class="images">${figures.join("")}</div>
    <h3>Champs clés</h3>
    <table class="fields"><tbody>${fields
      .map(
        ([key, value]) =>
          `<tr><td><code>${escapeHtml(key.replace(/^@/, ""))}</code></td><td>${escapeHtml(value)}</td></tr>`
      )
      .join("")}</tbody></table>
    <h3>Quantités — appli vs théorie</h3>
    ${checks.map(renderCheckHtml).join("")}
    ${entry.doc.notes ? `<p class="notes">${escapeHtml(entry.doc.notes)}</p>` : ""}
  </section>`;
}

function renderHtml(results) {
  const summaryRows = results
    .map(({ entry, comparison }) => {
      const [verdictClass, verdictLabel] = VERDICTS[comparison.ok];
      return `<tr><td>${escapeHtml(entry.doc.group)}</td>
        <td>${escapeHtml(entry.doc.title)}</td>
        <td><span class="badge ${verdictClass}">${verdictLabel}</span></td></tr>`;
    })
    .join("");
  const count = (ok) => results.filter((r) => r.comparison.ok === ok).length;
  return `<!doctype html><html lang="fr"><head><meta charset="UTF-8" />
<title>Catalogue des annotations</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font: 10.5pt/1.4 "DM Sans", Arial, sans-serif; color: #1f2430; margin: 0; }
  h1 { font-size: 22pt; margin: 0 0 4mm; }
  h2 { font-size: 15pt; margin: 0 0 1mm; }
  h3 { font-size: 10.5pt; margin: 5mm 0 1.5mm; text-transform: uppercase; letter-spacing: .04em; color: #5b6473; }
  h4 { font-size: 10pt; margin: 3mm 0 1mm; }
  section { break-after: page; }
  section:last-child { break-after: auto; }
  .group { color: #5b6473; font-size: 9pt; }
  .name { font: 8.5pt monospace; color: #7a8394; margin-bottom: 2mm; }
  .images { display: flex; gap: 4mm; }
  figure { flex: 1; margin: 0; }
  figure img { width: 100%; display: block; border: 1px solid #d5d9e0; }
  figure.none div { aspect-ratio: 3 / 2; border: 1px dashed #c3c8d1; color: #7a8394; display: flex; align-items: center; justify-content: center; text-align: center; padding: 6mm; box-sizing: border-box; }
  figcaption { font-size: 8.5pt; color: #5b6473; margin-top: 1mm; }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; }
  th, td { border-bottom: 1px solid #e3e6eb; padding: 1.2mm 2mm; text-align: left; vertical-align: top; }
  th { color: #5b6473; font-weight: 600; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .fields td:first-child { width: 32%; }
  .fields td { word-break: break-word; }
  code { font-size: 9pt; }
  .badge { font-size: 8.5pt; font-weight: 600; padding: .5mm 2mm; border-radius: 3mm; vertical-align: middle; }
  .badge.ok, td.ok { color: #1b7f3b; } .badge.ok { background: #e3f4e8; }
  .badge.ko, td.ko { color: #b3261e; } .badge.ko { background: #fde7e5; }
  .badge.na { color: #5b6473; background: #eceef2; }
  .notes { color: #5b6473; font-size: 9pt; }
  .summary td { padding: .9mm 2mm; }
</style></head><body>
<section>
  <h1>Catalogue des annotations</h1>
  <p>Chaque fiche est rendue par le code de l'application (éditeurs 2D et 3D)
  à partir d'une description déclarative, et ses quantités sont celles que
  calcule l'application (<code>getAnnotationQties</code>), comparées à une
  valeur théorique calculée indépendamment.</p>
  <p>${results.length} fiches — ${count(true)} conformes, ${count(false)} avec
  écart, ${count(null)} sans quantité à vérifier. Tolérance : 0,5 %.</p>
  <table class="summary"><thead><tr><th>Famille</th><th>Annotation</th>
  <th>Quantités</th></tr></thead><tbody>${summaryRows}</tbody></table>
</section>
${results.map(renderEntryHtml).join("\n")}
</body></html>`;
}

async function main() {
  const [catalogueDir, outDir] = process.argv.slice(2);
  if (!catalogueDir || !outDir) {
    console.error(
      "usage: node harness/annotationsDoc.mjs <catalogue dir> <out dir>"
    );
    process.exit(1);
  }
  const files = (await readdir(catalogueDir))
    .filter((file) => file.endsWith(".json"))
    .sort();
  await mkdir(path.join(outDir, "images"), { recursive: true });

  const session = await openSession();
  const results = [];
  try {
    for (const file of files) {
      const name = file.replace(/\.json$/, "");
      const entry = JSON.parse(
        await readFile(path.join(catalogueDir, file), "utf8")
      );
      const images = {};
      const writeImage = async (key, suffix, scene) => {
        images[key] = `images/${name}_${suffix}.png`;
        await writeFile(
          path.join(outDir, images[key]),
          await session.render(scene)
        );
      };

      // an operation is run by the app on the 3D scene: what is drawn and
      // measured below is what it leaves
      if (entry.operation) {
        await writeImage("before3d", "before", toScene3d(entry));
        const { result, annotations } = await session.operate({
          ...toScene3d(entry),
          operation: entry.operation,
        });
        entry.operationResult = result;
        // the cutter is shown in the "before" image only: it would hide the
        // cut it made
        entry.resolvedAnnotations = annotations.filter(
          ({ id }) => id !== entry.operation.cutterId
        );
      }
      await writeImage("map2d", "2d", entry);
      if (entry.threed) await writeImage("scene3d", "3d", toScene3d(entry));

      const measures = (await session.measure(entry)).map((measure) => ({
        ...measure,
        // same rule as useAnnotationsV2: the surface removed by the 3D
        // carve comes off the analytic surface
        qties: measure.carved
          ? {
              ...measure.qties,
              subtractedSurface:
                measure.qties.surface - measure.carved.removedM2,
            }
          : measure.qties,
      }));
      let checks;
      let measured;
      if (entry.doc.pieces) {
        const pieces = measures.sort(
          (a, b) => (b.qties?.surface ?? 0) - (a.qties?.surface ?? 0)
        );
        [measured] = pieces;
        checks = entry.doc.pieces.map(({ label, theory }, index) => ({
          label,
          qties: pieces[index]?.qties ?? null,
          comparison: compareQties(theory, pieces[index]?.qties),
        }));
        if (pieces.length !== entry.doc.pieces.length) {
          checks.push({
            label: `${pieces.length} annotation(s) après l'opération, ${entry.doc.pieces.length} attendue(s)`,
            qties: null,
            comparison: { rows: [], ok: false },
          });
        }
      } else {
        measured = entry.doc.measuredId
          ? measures.find((m) => m.id === entry.doc.measuredId)
          : measures[0];
        checks = [
          {
            qties: measured.qties,
            comparison: compareQties(entry.doc.theory, measured.qties),
          },
        ];
      }
      const oks = checks.map((check) => check.comparison.ok);
      const comparison = {
        ok: oks.includes(false) ? false : oks.includes(true) ? true : null,
      };
      const spec =
        entry.annotations.find(({ id }) => id && id === measured.id) ??
        entry.annotations[0];
      results.push({
        name,
        entry,
        images,
        checks,
        comparison,
        fields: entry.doc.keyFields.map((key) => [
          key,
          getFieldValue(key, spec, measured.annotation, entry),
        ]),
      });
      console.log(
        `${name}: ${VERDICTS[comparison.ok][1]} ${checks
          .map((check) => JSON.stringify(check.qties))
          .join(" ")}`
      );
    }

    const htmlPath = path.join(outDir, "annotations.html");
    await writeFile(htmlPath, renderHtml(results));
    await writeFile(
      path.join(outDir, "report.json"),
      JSON.stringify(
        results.map(({ name, checks, comparison }) => ({
          name,
          ok: comparison.ok,
          checks,
        })),
        null,
        2
      )
    );
    await session.printPdf(htmlPath, path.join(outDir, "annotations.pdf"));
  } finally {
    await session.close();
  }
  if (results.some((result) => result.comparison.ok === false)) process.exit(1);
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
