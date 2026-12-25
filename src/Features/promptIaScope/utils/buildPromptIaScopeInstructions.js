// INSTRUCTIONS.md of the « Prompt IA » zip of an EXISTING Krto: a request
// header built from contexte.json, the body proper to this flow, then the
// sections of the project instructions the request needs — one section per
// kind of listing asked, so the model is never told how to create something
// the scope has no module for.
//
// Pure: the markdown bodies are passed in (the service imports them with
// `?raw`), so it runs under `node --test`.

import getScopeWording from "Features/scopes/utils/getScopeWording";
import buildPromptIaZoomsSection from "../../promptIa/utils/buildPromptIaZoomsSection.js";
import extractMarkdownSection from "./extractMarkdownSection.js";

export const RESULT_JSON_FILE = "projet.json";
export const RESULT_ZIP_FILE = "resultat.zip";

// Sections taken from PROMPT_IA_PROJECT_INSTRUCTIONS.md.
export const ANNOTATION_SECTIONS = ["Scopes, listes et modèles", "Annotations"];
export const BUSINESS_OBJECTS_SECTION = "Ouvrages (DPGF)";
export const ISSUES_SECTION = "Points d'attention";

const TYPE_LABELS = {
  STANDARD: "liste d'ouvrages",
  NOMENCLATURE: "nomenclature",
  QUANTITY: "liste de quantités",
};

export function describeRequest({
  annotations,
  businessObjectListingTypes,
  issues,
}) {
  return [
    annotations &&
      "- des **listes d'annotations** : modèles et annotations dessinées sur les fonds de plan (`listings`)",
    ...businessObjectListingTypes.map(
      (type) =>
        `- une **${TYPE_LABELS[type] ?? type}** par document source (\`businessObjectListings\`, \`type: "${type}"\`)`
    ),
    issues && "- des **points d'attention** (`issues`)",
  ].filter(Boolean);
}

function describeBaseMap(baseMap) {
  const files = [baseMap.image.file, baseMap.source?.file]
    .filter(Boolean)
    .map((file) => `\`${file}\``)
    .join(" + ");
  const folder = baseMap.folder ? ` (${baseMap.folder})` : "";
  const scale = baseMap.widthMeters
    ? `, ${baseMap.widthMeters} m de large`
    : ", non calibré";
  const zooms = baseMap.zooms?.length ? `, ${baseMap.zooms.length} zooms` : "";
  return `- ${files} — « ${baseMap.name ?? "Fond de plan"} »${folder}, \`id\` \`${baseMap.id}\`${scale}${zooms}`;
}

function describeExistingListing(listing) {
  const templates = listing.templates?.length ?? 0;
  const total = listing.annotationsTotal ?? listing.annotations?.length ?? 0;
  const id = listing.id ? `, \`id\` \`${listing.id}\`` : "";
  return `- « ${listing.name ?? "Liste"} »${id} — ${templates} modèle(s), ${total} annotation(s) déjà dessinée(s)`;
}

function buildZoomsSection(context) {
  const zoomed = context.baseMaps.find((baseMap) => baseMap.zooms?.length);
  if (!zoomed) return null;
  return buildPromptIaZoomsSection({
    overviewFile: "plan-NN-….png",
    zoomFilePattern: "plan-NN-…-zoom-L<ligne>C<colonne>.png",
    contextPath: "baseMaps[].zooms[]",
    zoom: zoomed.zooms[0],
    pdfAllowed: context.output.coordinateSpaces.includes("pdf_user_space"),
  });
}

function describeAttachment(attachment) {
  const pages = attachment.pageCount ? `, ${attachment.pageCount} page(s)` : "";
  const csvs = attachment.csvs?.length
    ? ` ; feuilles : ${attachment.csvs.map((csv) => `\`${csv.file}\``).join(", ")}`
    : "";
  return `- \`${attachment.file}\`${pages}${csvs}`;
}

export function buildTemplateLinksSection({ annotations, hasQuantity }) {
  if (!annotations)
    return [
      "## Liens avec les annotations",
      "",
      "Aucune annotation n'est demandée : ne renseigne ni `annotationIds` ni",
      "`annotationTemplateIds`. L'utilisateur reliera lui-même les articles.",
    ];
  return [
    "## Lien par modèle",
    "",
    "Chaque article (ouvrage non `isTitle`) accepte, en plus de `annotationIds`,",
    "la clé `annotationTemplateIds` : les `id` des **modèles d'annotations**",
    "(toutes listes confondues) dont les annotations mesurent l'article.",
    "L'application additionne alors **toutes** les annotations de ces modèles,",
    "celles que tu dessines comme celles que l'utilisateur ajoutera, selon",
    "l'unité de l'article : surface pour `m²`, longueur pour `ml` / `m`, nombre",
    "d'annotations pour les autres unités.",
    "",
    "- **Préfère `annotationTemplateIds` à `annotationIds`.** Crée un modèle",
    "  par article mesurable sur les plans, nommé comme l'article (libellé",
    "  court), puis relie l'article à ce modèle.",
    "- Un modèle peut alimenter plusieurs articles (une même surface sert au",
    "  pare-vapeur, à l'isolant et à la membrane) et un article peut cumuler",
    "  plusieurs modèles.",
    "- `annotationIds` ne sert qu'à relier une partie seulement des",
    "  annotations d'un modèle. Ne relie pas la même annotation des deux",
    "  façons.",
    "- Un article qui ne se mesure pas sur les plans (forfait, ensemble,",
    "  études) n'a aucun lien : ne dessine rien « pour mémoire ».",
    ...(hasQuantity
      ? [
          "",
          `Une liste \`type: "QUANTITY"\` est le tableau de quantités ${getScopeWording().ofThe} : elle`,
          "reprend **tous** les articles de la DPGF, dans l'ordre du document, avec",
          "leurs chapitres (`isTitle`), `code`, `unit` et `refQty`. Mêmes clés",
          "que les ouvrages de la section précédente. C'est le lien par modèle qui",
          "remplit sa colonne de quantités.",
        ]
      : []),
  ];
}

function buildExample(context) {
  const { annotations, businessObjectListingTypes, issues } = context.requested;
  const baseMapId = context.baseMaps[0]?.id ?? "id-du-fond";
  const scope = { name: context.scope.name };
  if (annotations)
    scope.listings = [
      {
        name: "Étanchéité",
        annotationTemplates: [
          {
            id: "tpl_membrane",
            label: "Membrane bicouche",
            type: "POLYGON",
            fillColor: "#1976d2",
            fillOpacity: 0.3,
            strokeColor: "#1976d2",
            strokeWidth: 2,
            strokeWidthUnit: "PX",
          },
          {
            id: "tpl_releve",
            label: "Relevé d'étanchéité",
            type: "POLYLINE",
            strokeColor: "#ef6c00",
            strokeWidth: 3,
            strokeWidthUnit: "PX",
          },
        ],
        annotations: [
          {
            id: "a1",
            type: "POLYGON",
            baseMapId,
            annotationTemplateId: "tpl_membrane",
            closeLine: true,
            points: [
              { x: 0.1, y: 0.2 },
              { x: 0.3, y: 0.2 },
              { x: 0.3, y: 0.5 },
              { x: 0.1, y: 0.5 },
            ],
          },
          {
            id: "a2",
            type: "POLYLINE",
            baseMapId,
            annotationTemplateId: "tpl_releve",
            points: [
              { x: 0.1, y: 0.2 },
              { x: 0.3, y: 0.2 },
            ],
          },
        ],
      },
    ];
  if (businessObjectListingTypes.length)
    scope.businessObjectListings = [
      {
        name: "DPGF Lot 05 – Étanchéité",
        type: businessObjectListingTypes[0],
        businessObjects: [
          {
            id: "o1",
            parentId: null,
            code: "4.",
            label: "Étanchéité des terrasses",
            isTitle: true,
          },
          {
            id: "o2",
            parentId: "o1",
            code: "4.1.",
            label: "Membrane bitumineuse bicouche",
            unit: "M²",
            refQty: 404,
            ...(annotations && { annotationTemplateIds: ["tpl_membrane"] }),
          },
          {
            id: "o3",
            parentId: "o1",
            code: "4.2.",
            label: "Relevés d'étanchéité",
            unit: "ML",
            refQty: 86,
            ...(annotations && { annotationTemplateIds: ["tpl_releve"] }),
          },
          {
            id: "o4",
            parentId: "o1",
            code: "4.3.",
            label: "Installation de chantier",
            unit: "Ens.",
            refQty: 1,
          },
        ],
      },
    ];
  if (issues)
    scope.issues = [
      {
        label: "Relevés non lisibles sur la coupe",
        description:
          "Les acrotères ne sont pas cotés : hauteur de relevé non contrôlée.",
        ...(annotations && { annotationIds: ["a2"] }),
        ...(businessObjectListingTypes.length && {
          businessObjectIds: ["o3"],
        }),
      },
    ];
  return {
    version: "1.0",
    coordinateSpace: "image",
    note: "Échelles lues dans contexte.json. 1 point d'attention.",
    scopes: [scope],
  };
}

function buildChecks(context) {
  const { annotations, businessObjectListingTypes, issues } = context.requested;
  const hasObjects = businessObjectListingTypes.length > 0;
  return [
    "## Contrôles avant envoi",
    "",
    `Si tu disposes d'un environnement d'exécution, génère \`${RESULT_JSON_FILE}\``,
    "par code et vérifie par code :",
    "",
    "- `scopes` contient un seul élément, sans clé non demandée ;",
    ...(annotations
      ? [
          "- chaque `baseMapId` est un `id` de `contexte.json` → `baseMaps` ;",
          "- chaque `annotationTemplateId` existe dans la liste de l'annotation et les types concordent ;",
          ...(context.output.existingListingKey
            ? [
                "- chaque `existingListingId` est un `id` de `contexte.json` → `existingListings`, et ses annotations n'utilisent que les modèles de cette liste (existants ou déclarés) ;",
                "- aucune annotation ne redessine un élément déjà présent dans `existingListings[].annotations` ;",
                "- chaque `annotationUpdates[].id` est l'`id` d'une annotation existante de la liste poursuivie ;",
              ]
            : []),
          "- en espace `image`, toutes les coordonnées sont dans `[0, 1]` ;",
          ...(context.baseMaps.some((baseMap) => baseMap.zooms?.length)
            ? [
                "- en espace `image`, chaque sommet a été relevé sur un zoom puis ramené dans le fond entier ;",
              ]
            : []),
          "- les `id` de modèle et d'annotation sont uniques dans tout le fichier ;",
        ]
      : []),
    ...(hasObjects
      ? [
          "- chaque `parentId` correspond à un `id` de la même liste ;",
          "- aucun article de la DPGF n'a été oublié ni inventé ;",
        ]
      : []),
    ...(hasObjects && annotations
      ? [
          "- chaque `annotationTemplateIds[]` désigne un modèle du fichier, chaque `annotationIds[]` une annotation du fichier ;",
          "- l'unité de chaque article concorde avec le type de ses modèles (surface → `POLYGON`, longueur → `POLYLINE` / `STRIP`) ;",
        ]
      : []),
    ...(issues
      ? ["- chaque doute cité dans `note` a son point d'attention ;"]
      : []),
    "- le JSON est complet et se relit sans erreur.",
  ];
}

function buildAnswer(context) {
  const summary =
    "Un court résumé (5 lignes maximum) : fonds annotés, listes, nombre de modèles et d'annotations, articles créés et reliés, points d'attention.";
  if (context.output.format === "json")
    return [
      "## Forme de la réponse",
      "",
      `1. Le contenu de \`${RESULT_JSON_FILE}\` dans **un seul bloc de code**,`,
      "   sur **une seule ligne** (JSON minifié), sans rien autour dans le",
      "   bloc : l'utilisateur le copie et le colle dans l'application. Ne le",
      "   tronque pas, ne le résume pas, ne le découpe pas en plusieurs blocs.",
      `2. ${summary}`,
      "",
      "Si le JSON est trop long pour tenir dans un message, dis-le et propose",
      `le fichier \`${RESULT_JSON_FILE}\` (ou \`${RESULT_ZIP_FILE}\`) à télécharger :`,
      "l'application accepte aussi un fichier.",
    ];
  return [
    "## Forme de la réponse",
    "",
    `1. Le fichier \`${RESULT_ZIP_FILE}\` à télécharger, qui contient`,
    `   \`${RESULT_JSON_FILE}\` à sa racine et rien d'autre.`,
    `2. ${summary}`,
    "",
    "Si tu ne peux pas produire de zip, renvoie le fichier",
    `\`${RESULT_JSON_FILE}\` seul, ou son contenu sur une seule ligne dans un`,
    "bloc de code : l'application accepte aussi le JSON collé.",
  ];
}

/**
 * @param {Object} params
 * @param {Object} params.context - contexte.json (buildPromptIaScopeContext)
 * @param {string} params.scopeBody - PROMPT_IA_EXISTING_SCOPE_INSTRUCTIONS.md
 * @param {string} params.projectBody - PROMPT_IA_PROJECT_INSTRUCTIONS.md
 * @returns {string} markdown
 */
export default function buildPromptIaScopeInstructions({
  context,
  scopeBody,
  projectBody,
}) {
  const { requested } = context;
  const hasObjects = requested.businessObjectListingTypes.length > 0;

  const sectionNames = [
    ...(requested.annotations ? ANNOTATION_SECTIONS : []),
    ...(hasObjects ? [BUSINESS_OBJECTS_SECTION] : []),
    ...(requested.issues ? [ISSUES_SECTION] : []),
  ];
  const sections = sectionNames.map((name) => {
    const section = extractMarkdownSection(projectBody, name);
    if (!section) throw new Error(`Section d'instructions absente : ${name}`);
    return section;
  });

  const zoomsSection = buildZoomsSection(context);

  const projectS = [context.project?.clientRef, context.project?.name]
    .filter(Boolean)
    .join(" — ");

  const blocks = [
    [
      `# Prompt IA — ${context.scope.name}`,
      "",
      "> Suis ces instructions jusqu'au bout, puis renvoie le résultat demandé",
      "> dans la section « Forme de la réponse ».",
    ],
    [
      "## Demande",
      "",
      ...(projectS ? [`**Projet** : ${projectS}`, ""] : []),
      `**${getScopeWording().Noun}** : ${context.scope.name}`,
      "",
      ...(context.description
        ? ["**Description**", "", context.description, ""]
        : []),
      "**À créer**",
      "",
      ...describeRequest(requested),
      "",
      "**Fonds de plan**",
      "",
      ...(context.baseMaps.length
        ? context.baseMaps.map(describeBaseMap)
        : [`- (aucun fond de plan dans ${getScopeWording().this})`]),
      ...(requested.annotations && context.existingListings?.length
        ? [
            "",
            `**Listes déjà dans ${getScopeWording().the}** (à poursuivre plutôt qu'à refaire)`,
            "",
            ...context.existingListings.map(describeExistingListing),
          ]
        : []),
      ...(context.attachments.length
        ? [
            "",
            "**Pièces jointes**",
            "",
            ...context.attachments.map(describeAttachment),
          ]
        : []),
    ],
    ["---"],
    [scopeBody.trim()],
    ...(requested.annotations && zoomsSection ? [zoomsSection] : []),
    ...sections.map((section) => [section]),
    ...(hasObjects
      ? [
          buildTemplateLinksSection({
            annotations: requested.annotations,
            hasQuantity:
              requested.businessObjectListingTypes.includes("QUANTITY"),
          }),
        ]
      : []),
    [
      "## Schéma de sortie",
      "",
      "Exemple (les valeurs sont fictives, les `baseMapId` sont ceux de",
      "`contexte.json`) :",
      "",
      "```json",
      JSON.stringify(buildExample(context), null, 1),
      "```",
    ],
    buildChecks(context),
    buildAnswer(context),
  ];
  return `${blocks.map((lines) => lines.join("\n")).join("\n\n")}\n`;
}
