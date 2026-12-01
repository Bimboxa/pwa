// « Modèles dérivés de la DPGF » section of the listing Prompt IA: the
// annotation templates are deduced from the articles of an attached DPGF —
// ONE template per thing drawn, not per article, since one drawing often
// measures several articles.
//
// Pure: no import, so it runs under `node --test`.

/**
 * @param {Object} params
 * @param {Array<{file: string, csvs?: Array<{file: string}>}>} params.attachments
 * @param {boolean} [params.hasTemplates] - the listing already has templates
 *   the model must reuse
 * @returns {string[]} markdown lines
 */
export default function buildPromptIaDpgfSection({
  attachments = [],
  hasTemplates = false,
}) {
  const files = attachments.flatMap((attachment) => [
    attachment.file,
    ...(attachment.csvs ?? []).map((csv) => csv.file),
  ]);
  return [
    "## Modèles dérivés de la DPGF",
    "",
    "Une pièce jointe est une **DPGF** (bordereau d'articles : code, libellé,",
    "unité, quantité)" +
      (files.length
        ? ` : cherche-la parmi ${files.map((file) => `\`${file}\``).join(", ")}.`
        : "."),
    "Pour un classeur Excel, lis de préférence ses feuilles `.csv` jointes.",
    "Tu **déduis les modèles d'annotation de ses articles**, puis tu dessines",
    "les annotations sur le plan avec ces modèles.",
    "",
    "**Un modèle = une chose que l'on dessine une fois, pas un article.**",
    "Plusieurs articles se mesurent souvent sur le même tracé : ne dessine",
    "jamais deux fois la même géométrie.",
    "",
    "1. Lis toute la DPGF et relève les articles mesurables **sur ce plan**",
    "   (surface, longueur, nombre). Écarte les forfaits, ensembles, études et",
    "   installations de chantier : ils n'ont pas de modèle.",
    "2. **Regroupe** les articles qui se mesurent sur le même tracé : la même",
    "   surface sert au pare-vapeur, à l'isolant et à la membrane → **un seul**",
    "   modèle `POLYGON` ; le même linéaire sert au relevé et à sa protection →",
    "   **un seul** modèle `POLYLINE`.",
    "3. **Sépare** deux articles dès que leurs tracés diffèrent : zones",
    "   distinctes (terrasse accessible / inaccessible), hauteurs ou natures de",
    "   relevés différentes, ouvrages ponctuels de types différents.",
    "4. Choisis le `type` d'après l'unité : `m²` → `POLYGON` ; `ml` / `m` →",
    "   `POLYLINE` (ou `STRIP` pour une bande de largeur connue) ; `u` / unité →",
    "   `POINT`.",
    "5. Donne à chaque modèle un `label` court qui nomme **l'ouvrage dessiné**",
    "   (« Étanchéité terrasse courante », « Relevés H 25 cm »), pas un code",
    "   d'article, et des couleurs distinctes.",
    "6. Renseigne sa `description` (texte) avec **tous** les articles qu'il",
    "   mesure, un par ligne : `code — libellé (unité)`. C'est ce qui permet de",
    "   relier ensuite le modèle aux articles de la DPGF.",
    "",
    ...(hasTemplates
      ? [
          "La liste contient déjà des modèles (`templates` de `contexte.json`) :",
          "réutilise-les **tels quels** quand ils conviennent à un groupe",
          "d'articles, et ne crée un nouveau modèle que pour ce qu'aucun ne",
          "couvre. Pas de doublon de modèle.",
          "",
        ]
      : []),
    "Un modèle sans aucune annotation sur ce plan reste utile s'il se mesure",
    "sur un autre plan : garde-le dans `annotationTemplates`. Ne crée pas de",
    "modèle pour un article qui ne se dessine sur aucun plan.",
    "",
    "Dans `note`, résume le regroupement (quels articles par modèle) et cite",
    "les articles laissés sans modèle, avec la raison.",
  ];
}
