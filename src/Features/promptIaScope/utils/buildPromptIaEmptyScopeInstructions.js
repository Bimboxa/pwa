// « Prompt IA » zip of an EMPTY Krto: the user drops the plans and the
// documents, the model creates the base maps too. Same answer as the Krto
// creation by Prompt IA (`projet.json` + the files of the plans, in a zip),
// restricted to the kinds of listings asked.
//
// Pure: the markdown bodies are passed in (the service imports them with
// `?raw`), so it runs under `node --test`.

import getScopeWording from "Features/scopes/utils/getScopeWording";
import buildPromptIaProjectContext from "../../promptIaProject/utils/buildPromptIaProjectContext.js";
import {
  BUSINESS_OBJECTS_SECTION,
  ISSUES_SECTION,
  buildTemplateLinksSection,
  describeRequest,
} from "./buildPromptIaScopeInstructions.js";
import extractMarkdownSection from "./extractMarkdownSection.js";

const ANNOTATIONS_SECTION = "Annotations";

/**
 * contexte.json: the one of a Krto creation, with the files at the root of
 * the zip and what is asked.
 *
 * @param {Object} params
 * @param {{name?: string, clientRef?: string}} params.project
 * @param {string} params.scopeName
 * @param {string} [params.description]
 * @param {Array<{path: string, mime?: string, byteSize?: number,
 *   pageCount?: number, pages?: Array, csvs?: Array}>} params.files - at the
 *   root of the zip
 * @param {{annotations: boolean, businessObjectListingTypes: string[], issues: boolean}} params.requested
 * @returns {Object}
 */
export function buildPromptIaEmptyScopeContext({
  project,
  scopeName,
  description = "",
  files = [],
  requested,
}) {
  const base = buildPromptIaProjectContext({
    project,
    description,
    files,
    scope: { name: scopeName },
  });
  const types = [...requested.businessObjectListingTypes];
  return {
    ...base,
    kind: "EMPTY_SCOPE",
    requested: {
      baseMaps: true,
      annotations: Boolean(requested.annotations),
      businessObjectListingTypes: types,
      issues: Boolean(requested.issues),
    },
    output: {
      ...base.output,
      scopeKeys: [
        "id",
        "name",
        "listings",
        ...(types.length ? ["businessObjectListings"] : []),
        ...(requested.issues ? ["issues"] : []),
      ],
      businessObjectListingTypes: types,
      annotationTypes: requested.annotations ? base.output.annotationTypes : [],
    },
  };
}

function describeFile(file) {
  const pages = file.pageCount ? ` — ${file.pageCount} page(s)` : "";
  const csvs = file.csvs?.length
    ? ` ; feuilles : ${file.csvs.map((csv) => `\`${csv.file}\``).join(", ")}`
    : "";
  return `- \`${file.path}\`${pages}${csvs}`;
}

function buildRestrictions({
  annotations,
  businessObjectListingTypes,
  issues,
}) {
  const types = businessObjectListingTypes;
  return [
    "## Listes demandées",
    "",
    "L'utilisateur a choisi ce que tu dois créer (`contexte.json` →",
    "`requested`). Cette section **prime** sur tout ce qui suit :",
    "",
    "- Crée **toujours** les fonds de plan à partir des plans fournis.",
    annotations
      ? "- Crée les listes d'annotations, leurs modèles et leurs annotations (`listings`)."
      : "- **Aucune annotation** : `listings` reste un tableau vide. Ne dessine rien.",
    types.length
      ? `- Listes d'ouvrages (\`businessObjectListings\`) : uniquement de type ${types
          .map((type) => `\`"${type}"\``)
          .join(", ")}.`
      : "- **Aucune liste d'ouvrages** : omets `businessObjectListings`, même si une DPGF est fournie.",
    issues
      ? "- Crée les points d'attention (`issues`)."
      : "- **Aucun point d'attention** : omets `issues` ; signale tes doutes dans `note`.",
    "",
    "Une clé non demandée serait ignorée par l'application : le module",
    `correspondant n'est pas utilisé dans ${getScopeWording().this}.`,
  ];
}

// The project body without the sections of the kinds not asked.
function pruneBody(projectBody, requested) {
  const dropped = [
    !requested.annotations && ANNOTATIONS_SECTION,
    requested.businessObjectListingTypes.length === 0 &&
      BUSINESS_OBJECTS_SECTION,
    !requested.issues && ISSUES_SECTION,
  ].filter(Boolean);
  return dropped
    .reduce((body, name) => {
      const section = extractMarkdownSection(body, name);
      return section ? body.replace(section, "") : body;
    }, projectBody)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * @param {Object} params
 * @param {Object} params.context - buildPromptIaEmptyScopeContext
 * @param {string} params.scopeDeltas - PROMPT_IA_SCOPE_INSTRUCTIONS.md
 * @param {string} params.projectBody - PROMPT_IA_PROJECT_INSTRUCTIONS.md
 * @returns {string} markdown
 */
export default function buildPromptIaEmptyScopeInstructions({
  context,
  scopeDeltas,
  projectBody,
}) {
  const { requested } = context;
  const hasObjects = requested.businessObjectListingTypes.length > 0;
  const projectS = [context.project?.clientRef, context.project?.name]
    .filter(Boolean)
    .join(" — ");

  const blocks = [
    [
      `# Prompt IA — ${context.scope.name}`,
      "",
      "> Suis ces instructions jusqu'au bout, puis renvoie le zip demandé dans",
      "> la section « Forme de la réponse ».",
    ],
    [
      "## Demande",
      "",
      ...(projectS ? [`**Projet existant** : ${projectS}`, ""] : []),
      `**${getScopeWording().Noun} à compléter** (déjà en place, sans contenu) : ${context.scope.name}`,
      "",
      ...(context.scopesDescription
        ? ["**Description**", "", context.scopesDescription, ""]
        : []),
      "**À créer**",
      "",
      "- les **fonds de plan**, à partir des plans fournis (`baseMaps`)",
      ...describeRequest(requested),
      "",
      "**Fichiers**",
      "",
      "- `contexte.json` — données de la demande (à lire en premier)",
      ...(context.files.length
        ? context.files.map(describeFile)
        : ["- (aucune donnée d'entrée)"]),
    ],
    [
      `## Consignes propres à ${getScopeWording().this}`,
      "",
      "- Tous les fichiers du zip reçu sont **à la racine**, sans dossier : là où",
      "  les instructions parlent de `donnees/…`, lis « les fichiers listés dans",
      "  `contexte.json` → `files` ». Pour chaque classeur Excel, un `.csv` par",
      "  feuille est joint (`files[].csvs`).",
      "- Le zip que **tu renvoies** garde, lui, ses dossiers (`pdfs/`,",
      "  `documents/`…) : l'application en a besoin pour charger les plans.",
      "",
      scopeDeltas.trim(),
    ],
    buildRestrictions(requested),
    ...(hasObjects
      ? [
          buildTemplateLinksSection({
            annotations: requested.annotations,
            hasQuantity:
              requested.businessObjectListingTypes.includes("QUANTITY"),
          }),
        ]
      : []),
    ["---"],
    [pruneBody(projectBody, requested)],
  ];
  return `${blocks.map((lines) => lines.join("\n")).join("\n\n")}\n`;
}
