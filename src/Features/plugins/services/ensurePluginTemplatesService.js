import { nanoid } from "nanoid";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import { MESH_BRUSH_TOOL_KEY } from "Features/meshPaint/constants/meshPaintConstants";
import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import { VALUE_MAP_ENTITY_MODEL_TYPE } from "Features/valueMaps/utils/sanitizeValueMapDefinition";

import getPluginListingKey from "../utils/getPluginListingKey";
import sanitizePluginTemplatesSpec, {
  PLUGIN_BRUSH_TOOL,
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
  // turned on by the declaration (the advanced option of the template)
  const sameListing = template.changeInSameListing && {
    changeTemplateInSameListing: true,
  };
  if (template.type === "POINT")
    return {
      type: "POINT",
      drawingShape: "POINT",
      variant: "CIRCLE",
      size: 20,
      sizeUnit: "PX",
      ...sameListing,
    };
  return {
    type: template.type,
    drawingShape: template.type,
    fillOpacity: 0.3,
    closeLine: template.type === "POLYGON",
    ...(template.calepinage && { hasLayoutLines: true }),
    ...sameListing,
  };
}

// Template row fields refreshed at every "templates.ensure": they follow the
// plugin's declaration, on a new template as on a known one.
function getTemplateDeclaredProps(template) {
  return {
    pluginFields: template.fields,
    pluginObjectLabel: template.objectLabel,
    pluginLocalFrame: template.localFrame,
    // coupling fields -> layout lines (services/syncPluginCalepinageService)
    pluginCalepinage: template.calepinageRule,
    // `group` is read by the library picker, `groupLabel` by the app
    group: template.group,
    groupLabel: template.group,
    defaultTool:
      template.defaultTool === PLUGIN_BRUSH_TOOL ? MESH_BRUSH_TOOL_KEY : null,
    brushExclusiveGroup: template.exclusiveGroup,
  };
}

// The plugin now declares a known template in another of its listings: the
// template row follows (done by the caller) and so do its annotations and
// their points, which carry the listing id too.
async function moveTemplateToListing({ template, listingId }) {
  await withoutUndo(() =>
    db.transaction("rw", db.annotations, db.points, async () => {
      const annotations = (
        await db.annotations
          .where("listingId")
          .equals(template.listingId)
          .toArray()
      ).filter((a) => a.annotationTemplateId === template.id);
      if (!annotations.length) return;
      const pointIds = new Set();
      const add = (refs) =>
        (refs ?? []).forEach((ref) => {
          const id = ref?.id ?? ref?.pointId;
          if (id) pointIds.add(id);
        });
      for (const annotation of annotations) {
        add(annotation.points);
        add(annotation.innerPoints);
        add([annotation.point]);
        (annotation.cuts ?? []).forEach((cut) => add(cut?.points));
        (annotation.layoutLines ?? []).forEach((line) => add(line?.points));
      }
      await db.annotations
        .where("id")
        .anyOf(annotations.map((a) => a.id))
        .modify({ listingId });
      await db.points
        .where("id")
        .anyOf([...pointIds])
        .modify((point) => {
          if (point.listingId === template.listingId)
            point.listingId = listingId;
        });
    })
  );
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
            (await table.where("listingId").equals(listingId).toArray()).filter(
              (row) => !row.deletedAt
            );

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
//  - a known template only gets what the plugin declares refreshed (field
//    list, object name, group, default tool, brush hosts, calepinage rule:
//    the plugin's schema evolves with the plugin, without a Krto release);
//    declared in another listing of the plugin, it is moved there with its
//    annotations;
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

  // Live templates of the plugin in this scope, whatever their listing: a
  // template the plugin moved to another of its listings is found again.
  const ownListingIds = projectListings
    .filter((l) => l.scopeId === scopeId && l.pluginKey === pluginKey)
    .map((l) => l.id);
  const ownTemplateByKey = new Map(
    (ownListingIds.length
      ? await db.annotationTemplates
          .where("listingId")
          .anyOf(ownListingIds)
          .toArray()
      : []
    )
      .filter((t) => !t.deletedAt && t.pluginKey === pluginKey)
      .map((t) => [t.pluginTemplateKey, t])
  );
  // template key -> { id, brushHosts, brushHostTemplateIds } (second pass)
  const ensured = new Map();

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
        pluginListingLabel: wantedListing.label ?? null,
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
    } else {
      const updates = {};
      if (
        wantedListing.valueMap &&
        JSON.stringify(listing.valueMap ?? null) !==
          JSON.stringify(wantedListing.valueMap)
      )
        updates.valueMap = wantedListing.valueMap;
      // The listing follows the label the plugin declares, unless the user
      // renamed it (its name is not the label declared last time any more).
      if (
        wantedListing.label &&
        (listing.pluginListingLabel ?? null) !== wantedListing.label
      ) {
        updates.pluginListingLabel = wantedListing.label;
        if (
          listing.pluginListingLabel == null ||
          listing.name === listing.pluginListingLabel
        )
          updates.name = wantedListing.label;
      }
      if (Object.keys(updates).length) {
        await db.listings.update(listing.id, updates);
        changed = true;
      }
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
      const declared = getTemplateDeclaredProps(template);
      const existing = ownTemplateByKey.get(template.key);
      if (existing) {
        const updates = {};
        if (existing.listingId !== listing.id) {
          lastOrderIndex = generateKeyBetween(lastOrderIndex, null);
          await moveTemplateToListing({
            template: existing,
            listingId: listing.id,
          });
          updates.listingId = listing.id;
          updates.orderIndex = lastOrderIndex;
        }
        if (template.calepinage && !existing.hasLayoutLines)
          updates.hasLayoutLines = true;
        if (
          template.changeInSameListing &&
          !existing.changeTemplateInSameListing
        )
          updates.changeTemplateInSameListing = true;
        for (const [key, value] of Object.entries(declared)) {
          if (
            JSON.stringify(existing[key] ?? null) !==
            JSON.stringify(value ?? null)
          )
            updates[key] = value;
        }
        if (Object.keys(updates).length) {
          await db.annotationTemplates.update(existing.id, updates);
          changed = true;
        }
        ensured.set(template.key, {
          id: existing.id,
          brushHosts: template.brushHosts,
          brushHostTemplateIds: existing.brushHostTemplateIds,
        });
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
        ...declared,
      };
      row.code = getAnnotationTemplateCode({
        annotation: row,
        listingKey: listing.id,
      });
      await db.annotationTemplates.add(row);
      changed = true;
      ownTemplateByKey.set(template.key, row);
      ensured.set(template.key, {
        id: row.id,
        brushHosts: template.brushHosts,
      });
      resultTemplates.push({ key: template.key, id: row.id, created: true });
    }
  }

  // Second pass — hosts of the brush: the template keys the plugin gave are
  // turned into template ids, once every template exists.
  for (const { id, brushHosts, brushHostTemplateIds } of ensured.values()) {
    const hostIds = brushHosts
      .map((key) => ownTemplateByKey.get(key)?.id)
      .filter(Boolean);
    if (
      JSON.stringify(brushHostTemplateIds ?? []) !== JSON.stringify(hostIds)
    ) {
      await db.annotationTemplates.update(id, {
        brushHostTemplateIds: hostIds,
      });
      changed = true;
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
