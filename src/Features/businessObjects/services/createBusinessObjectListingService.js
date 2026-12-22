import { nanoid } from "nanoid";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";

import {
  DEFAULT_BUSINESS_OBJECT_COLOR,
  BUSINESS_OBJECT_ENTITY_MODEL,
} from "../constants/businessObjectEntityModel";
import {
  DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
  getBusinessObjectType,
} from "../data/businessObjectTypesCatalog";
import { getBusinessObjectsModuleKey } from "../utils/businessObjectModuleKeys";

import resolveBusinessObjectsModuleLabel from "../utils/resolveBusinessObjectsModuleLabel";

import enableScopeModuleService from "Features/scopeConfig/services/enableScopeModuleService";
import getAnnotationTemplateCode from "Features/annotations/utils/getAnnotationTemplateCode";
import compareSortIndex from "../utils/compareSortIndex";

// Creates a BUSINESS_OBJECT listing ("Ouvrages" list). Plain service so the
// Krto creation flow (DPGF option) can call it outside a hook. `typeKey` is
// the business object type of the listing (businessObjectTypesCatalog) —
// the module of that type is the only one displaying it, so creating the
// listing also enables that module for the scope (idempotent).
// `canLocateBusinessObjects` opts the listing into the main-location flow
// (utils/canLocateBusinessObjects): written only when true, missing = false;
// its default follows the type (`locateByDefault`).
// A located listing of a type with `assignByGeometry` (locations) gets a
// default POLYGON location template ("Zone"), so the zone of an object can be
// drawn right away from the popper (`withDefaultLocationTemplate: false` for
// the callers bringing their own templates).
export default async function createBusinessObjectListingService({
  projectId,
  scopeId,
  name,
  typeKey = DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
  canLocateBusinessObjects,
  // « Style par rang » (utils/businessObjectRankStyles.js), or null
  rankStyles,
  withDefaultLocationTemplate = true,
  appConfig,
} = {}) {
  const type = getBusinessObjectType(typeKey);
  const isLocated =
    canLocateBusinessObjects ?? Boolean(type?.features.locateByDefault);

  const entityModel =
    appConfig?.entityModelsObject?.businessObject ??
    BUSINESS_OBJECT_ENTITY_MODEL;

  // Rank after the last existing business-object listing of the project
  // (listings are ordered by rank — fractional indexing).
  const projectListings = (
    await db.listings.where("projectId").equals(projectId).toArray()
  ).filter((l) => !l.deletedAt && l.entityModelKey === "businessObject");
  const lastRank = projectListings
    .map((l) => l.rank)
    .filter((r) => r != null)
    .sort(compareSortIndex)
    .pop();
  const rank = generateKeyBetween(lastRank ?? null, null);

  const scopeConfig = await db.scopeConfigs
    .where("scopeId")
    .equals(scopeId)
    .first();
  const defaultLabel = resolveBusinessObjectsModuleLabel({
    typeKey,
    moduleLabelsByKey: scopeConfig?.moduleLabelsByKey,
    appConfigLabel: appConfig?.strings?.modules?.businessObjects,
    appConfigLabelsByType: appConfig?.strings?.modules?.businessObjectsByType,
  });

  const listing = {
    id: nanoid(),
    projectId,
    scopeId,
    name: name || `${defaultLabel} ${projectListings.length + 1}`,
    rank,
    entityModelKey: "businessObject",
    entityModel,
    // Missing on listings created before the types existed => STANDARD at
    // read time (useBusinessObjectListings). Never backfilled.
    businessObjectType: typeKey,
    table: entityModel?.defaultTable || "businessObjects",
    canCreateItem: false,
    // v1 only handles tree listings (parentId + fractional sortIndex).
    isTree: true,
    ...(isLocated ? { canLocateBusinessObjects: true } : {}),
    ...(rankStyles?.length ? { rankStyles } : {}),
  };

  await db.listings.add(listing);

  if (
    isLocated &&
    withDefaultLocationTemplate &&
    type?.features.assignByGeometry
  ) {
    await db.annotationTemplates.add({
      id: nanoid(),
      projectId,
      listingId: listing.id,
      label: "Zone",
      drawingShape: "POLYGON",
      fillColor: DEFAULT_BUSINESS_OBJECT_COLOR,
      fillOpacity: 0.3,
      fillType: "SOLID",
      strokeColor: DEFAULT_BUSINESS_OBJECT_COLOR,
      strokeWidth: 2,
      strokeOpacity: 1,
      isBusinessObjectAnnotation: true,
      code: getAnnotationTemplateCode({
        annotation: {
          type: "POLYGON",
          fillColor: DEFAULT_BUSINESS_OBJECT_COLOR,
        },
        listingKey: listing.id,
      }),
    });
  }

  await enableScopeModuleService({
    scopeId,
    projectId,
    moduleKey: getBusinessObjectsModuleKey(typeKey),
    appConfig,
  });

  return listing;
}
