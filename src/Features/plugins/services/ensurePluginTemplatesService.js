import { nanoid } from "nanoid";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import { VALUE_MAP_ENTITY_MODEL_TYPE } from "Features/valueMaps/utils/sanitizeValueMapDefinition";

import getPluginListingKey from "../utils/getPluginListingKey";
import sanitizePluginTemplatesSpec, {
  PLUGIN_MAIN_LISTING_KEY,
} from "../utils/sanitizePluginTemplatesSpec";

const DEFAULT_COLOR = "#546e7a";

const lastOf = (values) =>
  values
    .filter((v) => v != null)
    .sort((a, b) => String(a).localeCompare(String(b)))
    .pop() ?? null;

// Entity model of a value-map listing (Features/valueMaps): carried by the
// listing row itself, no org config needed.
const VALUE_MAP_ENTITY_MODEL = {
  key: "valueMap",
  type: VALUE_MAP_ENTITY_MODEL_TYPE,
  name: "Carte de valeurs",
  // no item table of its own in the main database: the generic listing code
  // (items count, delete) finds an empty set here
  defaultTable: "entities",
};

// Template row fields that follow the plugin's declaration.
function getTemplateShapeProps(template) {
  if (template.type === "POINT")
    return {
      type: "POINT",
      drawingShape: "POINT",
      variant: "CIRCLE",
      size: 20,
      sizeUnit: "PX",
    };
  return {
    type: template.type,
    drawingShape: template.type,
    fillOpacity: 0.3,
    closeLine: template.type === "POLYGON",
    ...(template.calepinage && { hasLayoutLines: true }),
  };
}

// Several surfaces of a plugin start together and each calls
// "templates.ensure": without a queue two calls could both find no listing
// and both create it. One call at a time (per tab).
let queue = Promise.resolve();

// Repairs the duplicates such a race left behind (before the queue existed):
// when several live listings of the scope carry the same plugin listing key,
// everything is brought back into the OLDEST one —
//  - a template whose key already exists there: its annotations are moved to
//    that template, then it is deleted;
//  - any other template, annotation and point: moved as is;
//  - the emptied listing is deleted.
// Returns the listings left and whether anything was written.
async function mergeDuplicateListings({ listings, scopeId, pluginKey }) {
  const own = listings
    .filter((l) => l.scopeId === scopeId && l.pluginKey === pluginKey)
    .sort((a, b) =>
      String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))
    );
  const keptByKey = new Map();
  const duplicates = [];
  for (const listing of own) {
    const key = getPluginListingKey(listing);
    if (keptByKey.has(key)) duplicates.push([listing, keptByKey.get(key)]);
    else keptByKey.set(key, listing);
  }
  if (!duplicates.length) return { listings, merged: false };

  await withoutUndo(() =>
    db.transaction(
      "rw",
      db.listings,
      db.annotationTemplates,
      db.annotations,
      db.points,
      async () => {
        for (const [duplicate, kept] of duplicates) {
          const live = async (table, listingId) =>
            (
              await table.where("listingId").equals(listingId).toArray()
            ).filter((row) => !row.deletedAt);

          const keptTemplateByKey = new Map(
            (await live(db.annotationTemplates, kept.id))
              .filter((t) => t.pluginKey === pluginKey)
              .map((t) => [t.pluginTemplateKey, t])
          );
          // duplicate template id -> template of the kept listing
          const templateIdMap = new Map();
          for (const template of await live(
            db.annotationTemplates,
            duplicate.id
          )) {
            const target =
              template.pluginKey === pluginKey
                ? keptTemplateByKey.get(template.pluginTemplateKey)
                : null;
            if (target) {
              templateIdMap.set(template.id, target.id);
              await db.annotationTemplates.delete(template.id);
            } else {
              await db.annotationTemplates.update(template.id, {
                listingId: kept.id,
              });
            }
          }

          for (const annotation of await live(db.annotations, duplicate.id)) {
            const templateId = templateIdMap.get(
              annotation.annotationTemplateId
            );
            await db.annotations.update(annotation.id, {
              listingId: kept.id,
              ...(templateId && { annotationTemplateId: templateId }),
            });
          }
          await db.points
            .where("listingId")
            .equals(duplicate.id)
            .modify({ listingId: kept.id });

          await db.listings.delete(duplicate.id);
        }
      }
    )
  );

  const removedIds = new Set(duplicates.map(([duplicate]) => duplicate.id));
  return {
    listings: listings.filter((l) => !removedIds.has(l.id)),
    merged: true,
  };
}

// "templates.ensure": makes the scope hold the annotation templates a plugin
// declares, in listings owned by the plugin (its main one, plus the ones of
// the `listings` option). Idempotent — the plugin calls it at every start:
//  - listings and templates are found again through their plugin keys
//    (listing.pluginKey + pluginListingKey, template.pluginKey +
//    pluginTemplateKey), so a rename by the user is kept;
//  - a known template only gets its field list and its object name
//    refreshed (the plugin's schema evolves with the plugin, without a Krto
//    release);
//  - a value-map listing (type "VALUE_MAP") is created without template;
//    its field / variant definition (`listing.valueMap`) follows the
//    plugin's declaration;
//  - nothing is ever deleted here, except the duplicate listings a start
//    race may have left (mergeDuplicateListings).
// Calls are queued: one at a time.
//
// The field list is stored on the template (`pluginFields`); the values
// typed in the properties panel go to `annotation.pluginProps[pluginKey]`.
export default function ensurePluginTemplatesService(args) {
  const run = queue.then(() => ensurePluginTemplates(args));
  queue = run.catch(() => {});
  return run;
}

async function ensurePluginTemplates({
  projectId,
  scopeId,
  pluginKey,
  appConfig,
  spec,
}) {
  if (!projectId || !scopeId) throw new Error("No scope selected");
  const { listings } = sanitizePluginTemplatesSpec(spec);
  const wanted = listings.filter((l) => l.templates.length > 0 || l.valueMap);
  if (!wanted.length) return { listingId: null, listings: [], templates: [] };

  const { listings: projectListings, merged } = await mergeDuplicateListings({
    listings: (
      await db.listings.where("projectId").equals(projectId).toArray()
    ).filter((l) => !l.deletedAt),
    scopeId,
    pluginKey,
  });
  let lastRank = lastOf(projectListings.map((l) => l.rank));

  let changed = merged;
  const resultListings = [];
  const resultTemplates = [];

  for (const wantedListing of wanted) {
    let listing = projectListings.find(
      (l) =>
        l.scopeId === scopeId &&
        l.pluginKey === pluginKey &&
        getPluginListingKey(l) === wantedListing.key
    );

    if (!listing) {
      const entityModel = wantedListing.valueMap
        ? VALUE_MAP_ENTITY_MODEL
        : getDefaultLocatedEntityModel(appConfig);
      if (!entityModel) throw new Error("No annotation listing model");
      lastRank = generateKeyBetween(lastRank, null);
      listing = {
        id: nanoid(),
        projectId,
        scopeId,
        pluginKey,
        pluginListingKey: wantedListing.key,
        name: wantedListing.label ?? pluginKey,
        rank: lastRank,
        entityModelKey: entityModel.key,
        entityModel,
        table: entityModel.defaultTable ?? "entities",
        canCreateItem: !wantedListing.valueMap,
        ...(wantedListing.valueMap && { valueMap: wantedListing.valueMap }),
      };
      await db.listings.add(listing);
      changed = true;
    } else if (
      wantedListing.valueMap &&
      JSON.stringify(listing.valueMap ?? null) !==
        JSON.stringify(wantedListing.valueMap)
    ) {
      await db.listings.update(listing.id, { valueMap: wantedListing.valueMap });
      changed = true;
    }
    resultListings.push({ key: wantedListing.key, id: listing.id });

    const rows = (
      await db.annotationTemplates
        .where("listingId")
        .equals(listing.id)
        .toArray()
    ).filter((t) => !t.deletedAt);
    let lastOrderIndex = lastOf(rows.map((t) => t.orderIndex));

    for (const template of wantedListing.templates) {
      const existing = rows.find(
        (t) => t.pluginKey === pluginKey && t.pluginTemplateKey === template.key
      );
      if (existing) {
        const enableLayoutLines =
          template.calepinage && !existing.hasLayoutLines;
        if (
          JSON.stringify(existing.pluginFields ?? []) !==
            JSON.stringify(template.fields) ||
          (existing.pluginObjectLabel ?? null) !== template.objectLabel ||
          Boolean(existing.pluginLocalFrame) !== template.localFrame ||
          enableLayoutLines
        ) {
          await db.annotationTemplates.update(existing.id, {
            pluginFields: template.fields,
            pluginObjectLabel: template.objectLabel,
            pluginLocalFrame: template.localFrame,
            ...(enableLayoutLines && { hasLayoutLines: true }),
          });
          changed = true;
        }
        resultTemplates.push({
          key: template.key,
          id: existing.id,
          created: false,
        });
        continue;
      }

      const fillColor = template.color ?? DEFAULT_COLOR;
      lastOrderIndex = generateKeyBetween(lastOrderIndex, null);
      const row = {
        id: nanoid(),
        projectId,
        listingId: listing.id,
        ...getTemplateShapeProps(template),
        label: template.label,
        fillColor,
        strokeColor: fillColor,
        overrideFields: [],
        orderIndex: lastOrderIndex,
        pluginKey,
        pluginTemplateKey: template.key,
        pluginFields: template.fields,
        pluginObjectLabel: template.objectLabel,
        pluginLocalFrame: template.localFrame,
      };
      row.code = getAnnotationTemplateCode({
        annotation: row,
        listingKey: listing.id,
      });
      await db.annotationTemplates.add(row);
      changed = true;
      resultTemplates.push({ key: template.key, id: row.id, created: true });
    }
  }

  return {
    listingId:
      resultListings.find((l) => l.key === PLUGIN_MAIN_LISTING_KEY)?.id ?? null,
    listings: resultListings,
    templates: resultTemplates,
    changed,
  };
}
