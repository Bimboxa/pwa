// Validation of the JSON an external AI chat returns for an EXISTING Krto
// (`projet.json`, pasted or in a zip): the project contract restricted to one
// scope, with annotations pointing at base maps already in the database.
//
// Pure: relative imports only, so it runs under `node --test`.

import getScopeWording from "Features/scopes/utils/getScopeWording";
import parsePromptIaProjectOutput from "../../promptIaProject/utils/parsePromptIaProjectOutput.js";
import normalizePromptIaScopeOutput from "../../promptIaProject/utils/normalizePromptIaScopeOutput.js";

const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;

/**
 * @param {Object} json - the object read from the answer
 * @param {Object} options
 * @param {Iterable<string>} options.existingBaseMapIds - base maps the
 *   annotations may target
 * @param {{id: string, name: string}} options.scope - the Krto completed
 * @param {Array<{id: string, name: string, templates: Object[]}>} [options.existingListings]
 *   annotation listings of the Krto: a listing of the answer continues one
 *   of them with `existingListingId` (annotations on its templates, new
 *   templates added to it)
 * @param {string[]} options.businessObjectListingTypes - types whose module
 *   is active in the scope; the listings of another type are dropped
 * @param {boolean} options.issuesEnabled - false: the issues are dropped
 * @param {() => string} options.newId
 * @returns {{ok: true, data: Object, scope: Object, warnings: string[], chips: string[]}
 *   | {ok: false, error: string}}
 */
export default function preparePromptIaScopeOutput(
  json,
  {
    existingBaseMapIds,
    scope,
    existingListings = [],
    businessObjectListingTypes = [],
    issuesEnabled = false,
    newId,
  }
) {
  if (!json || typeof json !== "object" || Array.isArray(json))
    return { ok: false, error: "Le JSON doit être un objet." };

  // The base maps exist already: whatever the model wrote about them, the
  // project, the site or documents is not for this flow.
  const { baseMaps, documents, site, project, ...rest } = json;
  (void baseMaps, documents, site, project);
  // a model answering with the bare scope keys still gets through
  const input = Array.isArray(rest.scopes)
    ? rest
    : rest.listings || rest.businessObjectListings || rest.issues
      ? {
          version: rest.version,
          coordinateSpace: rest.coordinateSpace,
          note: rest.note,
          scopes: [{ ...rest, name: rest.name ?? scope.name }],
        }
      : rest;
  if (Array.isArray(input.scopes))
    input.scopes = input.scopes.map((s) =>
      s && typeof s === "object" && !s.name ? { ...s, name: scope.name } : s
    );

  const parsed = parsePromptIaProjectOutput(input, {
    pdfPaths: [],
    newId,
    existingBaseMapIds,
    existingListings: new Map(
      existingListings.filter((l) => l?.id).map((l) => [l.id, l])
    ),
  });
  if (!parsed.ok) return parsed;

  const normalized = normalizePromptIaScopeOutput(parsed.data, {
    scopeId: scope.id,
    scopeName: scope.name,
  });
  const warnings = [...parsed.data.warnings];
  if (parsed.data.scopes.length > 1) warnings.push(...normalized.warnings);

  return finalize({
    data: parsed.data,
    normalized,
    warnings,
    businessObjectListingTypes,
    issuesEnabled,
  });
}

// Keeps what the scope may receive (listings of an allowed module only),
// then sums it up.
function finalize({
  data,
  normalized,
  warnings,
  businessObjectListingTypes,
  issuesEnabled,
  baseMapsCount = 0,
}) {
  const allowedTypes = new Set(businessObjectListingTypes);
  const kept = normalized.scope.businessObjectListings.filter((listing) =>
    allowedTypes.has(listing.type)
  );
  const droppedListings =
    normalized.scope.businessObjectListings.length - kept.length;
  if (droppedListings > 0)
    warnings.push(
      `${plural(droppedListings, "liste ignorée", "listes ignorées")} : son module n'est pas actif dans ${getScopeWording().this}.`
    );
  const issues = issuesEnabled ? normalized.scope.issues : [];
  if (!issuesEnabled && normalized.scope.issues.length > 0)
    warnings.push(
      `${plural(normalized.scope.issues.length, "point d'attention ignoré", "points d'attention ignorés")} : le module n'est pas actif dans ${getScopeWording().this}.`
    );

  const result = {
    ...normalized.scope,
    businessObjectListings: kept,
    issues,
  };

  const { listings } = result;
  const templates = listings.reduce(
    (n, l) => n + l.annotationTemplates.length,
    0
  );
  const annotations = listings.reduce((n, l) => n + l.annotations.length, 0);
  const updates = listings.reduce(
    (n, l) => n + (l.annotationUpdates?.length ?? 0),
    0
  );
  const objects = kept.reduce(
    (n, l) => n + l.items.filter((item) => !item.isTitle).length,
    0
  );
  const linked = kept.reduce(
    (n, l) =>
      n +
      l.items.filter(
        (item) => item.linkedTemplateIds?.length || item.annotationIds?.length
      ).length,
    0
  );
  if (
    baseMapsCount === 0 &&
    listings.length === 0 &&
    kept.length === 0 &&
    issues.length === 0
  )
    return { ok: false, error: "Le JSON ne contient rien à importer." };

  const continued = listings.filter((l) => l.isExisting).length;
  const created = listings.length - continued;
  const chips = [
    baseMapsCount > 0 && plural(baseMapsCount, "fond de plan", "fonds de plan"),
    created > 0 && plural(created, "liste", "listes"),
    continued > 0 && plural(continued, "liste complétée", "listes complétées"),
    templates > 0 && plural(templates, "modèle", "modèles"),
    annotations > 0 && plural(annotations, "annotation", "annotations"),
    updates > 0 &&
      plural(updates, "annotation corrigée", "annotations corrigées"),
    objects > 0 && plural(objects, "article", "articles"),
    linked > 0 && plural(linked, "article relié", "articles reliés"),
    issues.length > 0 &&
      plural(issues.length, "point d'attention", "points d'attention"),
  ].filter(Boolean);

  return { ok: true, data, scope: result, warnings, chips };
}

/**
 * Same result for an answer that CREATES its base maps (empty Krto: the zip
 * holds `projet.json` + the files of the plans, already read and validated by
 * readPromptIaProjectOutputZip).
 *
 * @param {Object} data - `data` of parsePromptIaProjectOutput
 * @param {Object} options
 * @param {{id: string, name: string}} options.scope - the Krto completed
 * @param {string[]} options.businessObjectListingTypes
 * @param {boolean} options.issuesEnabled
 * @returns {{ok: true, data: Object, scope: Object, warnings: string[], chips: string[]}
 *   | {ok: false, error: string}}
 */
export function preparePromptIaScopeCreationOutput(
  data,
  { scope, businessObjectListingTypes = [], issuesEnabled = false }
) {
  const normalized = normalizePromptIaScopeOutput(data, {
    scopeId: scope.id,
    scopeName: scope.name,
  });
  return finalize({
    data,
    normalized,
    // "no listing: only the base maps are created" is said by the chips
    warnings: [
      ...(data.warnings ?? []),
      ...((data.scopes ?? []).length > 1 ? normalized.warnings : []),
    ],
    businessObjectListingTypes,
    issuesEnabled,
    baseMapsCount: (data.baseMaps ?? []).length,
  });
}
