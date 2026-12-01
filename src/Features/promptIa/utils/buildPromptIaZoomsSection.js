// « Zooms haute définition » section of a Prompt IA INSTRUCTIONS.md: the
// zoom tiles are the only way a model without code execution reads a plan at
// full resolution, so the procedure is imposed, not suggested.
//
// Pure: no import, so it runs under `node --test`.

const formatCoord = (v) => String(Math.round(v * 1e5) / 1e5);

/**
 * @param {Object} params
 * @param {string} params.overviewFile - name (or pattern) of the whole plan
 * @param {string} params.zoomFilePattern - pattern of the zoom files
 * @param {string} params.contextPath - where contexte.json lists the zooms
 * @param {{file: string, frame: {x0, y0, x1, y1}}} params.zoom - one zoom,
 *   for the worked example
 * @param {boolean} [params.pdfAllowed] - the answer may be in pdf_user_space
 * @param {boolean} [params.single] - one base map only in the zip
 * @returns {string[]} markdown lines
 */
export default function buildPromptIaZoomsSection({
  overviewFile,
  zoomFilePattern,
  contextPath,
  zoom,
  pdfAllowed = false,
  single = false,
}) {
  const { x0, y0, x1, y1 } = zoom.frame;
  return [
    "## Zooms haute définition",
    "",
    "Tu vois une image entière réduite à ta résolution d'entrée : sur la vue",
    `d'ensemble \`${overviewFile}\`, un sommet n'est lisible qu'à plusieurs`,
    `centimètres près. ${single ? "Le fond est" : "Chaque fond est"} donc aussi fourni en **zooms** :`,
    `\`${zoomFilePattern}\`, des découpes du même fond à pleine`,
    "résolution, lignes comptées du haut vers le bas et colonnes de gauche à",
    "droite, qui se recouvrent légèrement.",
    "",
    `\`contexte.json\` → \`${contextPath}\` donne pour chaque zoom son fichier,`,
    "sa taille en pixels et son cadre `frame` (`x0`, `y0`, `x1`, `y1`) dans le",
    "fond, en coordonnées normalisées `[0, 1]`.",
    "",
    '**Procédure obligatoire** pour toute annotation en espace `"image"` :',
    "",
    "1. Regarde la vue d'ensemble pour comprendre le plan et décider quoi",
    "   dessiner. **Ne relève aucun sommet dessus.**",
    "2. Ouvre **tous** les zooms qui couvrent la zone à annoter, un par un.",
    "3. Relève chaque sommet sur un zoom, en coordonnées normalisées `(u, v)`",
    "   **dans ce zoom** (origine en haut à gauche du zoom).",
    "4. Ramène-le dans le fond : `x = x0 + u × (x1 − x0)` et",
    "   `y = y0 + v × (y1 − y0)`, avec le `frame` du zoom. Écris `x` et `y` avec",
    "   au moins 5 décimales.",
    "5. Un sommet visible dans deux zooms voisins (zone de recouvrement) doit",
    "   donner les **mêmes** `x`, `y` par les deux : sers-t'en pour te contrôler.",
    "",
    `Exemple : \`${zoom.file}\` a pour cadre \`x0 = ${x0}\`,`,
    `\`y0 = ${y0}\`, \`x1 = ${x1}\`, \`y1 = ${y1}\`. Un sommet lu au`,
    "centre de ce zoom (`u = 0.5`, `v = 0.5`) a pour coordonnées",
    `\`x = ${formatCoord((x0 + x1) / 2)}\`, \`y = ${formatCoord((y0 + y1) / 2)}\`.`,
    "",
    "Une annotation qui traverse plusieurs zooms reste **une seule** annotation :",
    "enchaîne ses sommets, relevés chacun sur le zoom où il est le plus net. Les",
    "coordonnées de ta réponse sont toujours celles du **fond entier**, jamais",
    "celles d'un zoom.",
    ...(pdfAllowed
      ? [
          "",
          'Si tu lis les tracés vectoriels du PDF par code (`"pdf_user_space"`),',
          "les sommets viennent du PDF : les zooms ne servent alors qu'à comprendre",
          "le plan et à contrôler ton résultat.",
        ]
      : []),
  ];
}
