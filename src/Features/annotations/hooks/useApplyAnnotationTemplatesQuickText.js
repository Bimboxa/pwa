import { nanoid } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationTemplatesUpdate } from "../annotationsSlice";

import useCreateEntities from "Features/entities/hooks/useCreateEntities";
import useUpdateAnnotationTemplates from "./useUpdateAnnotationTemplates";

import db from "App/db/db";

import getAnnotationTemplateCode from "../utils/getAnnotationTemplateCode";
import writeAnnotationTemplateGroups from "../services/writeAnnotationTemplateGroups";

// Saves the diff of the « Saisie rapide » text
// (buildAnnotationTemplatesQuickTextDiff) in a listing: one bulk insert for
// the new templates, one transaction for the updated ones, then the group
// registry. Returns the created templates.
export default function useApplyAnnotationTemplatesQuickText() {
  const dispatch = useDispatch();

  // data

  const selectedProjectId = useSelector((s) => s.projects.selectedProjectId);
  const createEntities = useCreateEntities();
  const updateAnnotationTemplates = useUpdateAnnotationTemplates();

  return async (diff, { listingId }) => {
    if (!diff || !listingId) return [];

    const listing = await db.listings.get(listingId);
    const projectId = listing?.projectId ?? selectedProjectId;
    const entityListing = {
      id: listingId,
      projectId,
      table: "annotationTemplates",
    };

    const items = diff.toCreate.map((template) => ({
      data: {
        ...template,
        id: nanoid(),
        projectId,
        listingId,
        code: getAnnotationTemplateCode({
          annotation: template,
          listingKey: listingId,
        }),
      },
      listing: entityListing,
    }));

    const created = await createEntities(items, {
      table: "annotationTemplates",
    });
    await updateAnnotationTemplates(diff.toUpdate);
    if (listing) await writeAnnotationTemplateGroups(listing, diff.nextGroups);

    dispatch(triggerAnnotationTemplatesUpdate());

    return created;
  };
}
