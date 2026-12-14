import { nanoid } from "nanoid";
import { generateKeyBetween } from "fractional-indexing";

import { useDispatch } from "react-redux";

import { triggerBusinessObjectsUpdate } from "../businessObjectsSlice";

import db from "App/db/db";

import {
  DEFAULT_BUSINESS_OBJECT_COLOR,
  DEFAULT_BUSINESS_OBJECT_UNIT,
} from "../constants/businessObjectEntityModel";
import useGetBusinessObjectTypeOfListing from "./useGetBusinessObjectTypeOfListing";
import compareSortIndex from "../utils/compareSortIndex";

// code: article number (free text); unit: free text; refQty: reference
// quantity (source document), compared with the quantity rolled up from the
// linked annotations.
// hoursRatio / hoursRatioMode / hoursRatioUnit: PLANNING tasks only (hours
// per unit, display mode, unit of that ratio); written when provided, absent
// otherwise. Tasks pass unit: null — the quantity unit belongs to articles.
export default function useCreateBusinessObject() {
  const dispatch = useDispatch();
  const getBusinessObjectTypeOfListing = useGetBusinessObjectTypeOfListing();

  const create = async ({
    listing,
    parentId,
    label,
    code,
    color,
    fillType,
    description,
    unit,
    refQty,
    isTitle,
    hoursRatio,
    hoursRatioMode,
    hoursRatioUnit,
    globalLayerId,
  }) => {
    const listingId = listing.id;
    const projectId = listing.projectId;
    const scopeId = listing.scopeId;

    // sortIndex after the last sibling (fractional indexing)
    const siblings = (
      await db.businessObjects.where("listingId").equals(listingId).toArray()
    ).filter(
      (o) => !o.deletedAt && (o.parentId ?? null) === (parentId ?? null)
    );
    const lastSortIndex = siblings
      .map((o) => o.sortIndex)
      .filter((s) => s != null)
      .sort(compareSortIndex)
      .pop();

    const businessObject = {
      id: nanoid(),
      listingId,
      projectId,
      scopeId,
      parentId: parentId ?? null,
      label: label || getBusinessObjectTypeOfListing(listing).strings.newObject,
      color: color || DEFAULT_BUSINESS_OBJECT_COLOR,
      ...(fillType ? { fillType } : {}),
      ...(code ? { code } : {}),
      ...(description ? { description } : {}),
      ...(Number.isFinite(refQty) ? { refQty } : {}),
      ...(isTitle ? { isTitle: true } : {}),
      ...(Number.isFinite(hoursRatio) ? { hoursRatio } : {}),
      ...(hoursRatioMode ? { hoursRatioMode } : {}),
      ...(hoursRatioUnit ? { hoursRatioUnit } : {}),
      ...(globalLayerId ? { globalLayerId } : {}),
      sortIndex: generateKeyBetween(lastSortIndex ?? null, null),
      // unit is nullable (unit-less rows, e.g. titles): null passes through,
      // only an omitted unit falls back to the default.
      unit: unit === undefined ? DEFAULT_BUSINESS_OBJECT_UNIT : unit,
    };

    await db.businessObjects.add(businessObject);

    dispatch(triggerBusinessObjectsUpdate());

    return businessObject;
  };

  return create;
}
