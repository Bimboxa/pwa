import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db, { withSystemWrite } from "App/db/db";
import { withoutUndo } from "App/db/undoManager";

import createBaseMapFromFavoriteService from "Features/baseMapFavorites/services/createBaseMapFromFavoriteService";
import deleteProjectLocalDataService from "Features/projects/services/deleteProjectLocalDataService";
import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import getPageDimensions from "Features/portfolioEditor/utils/getPageDimensions";
import { getWhitePageImageField } from "Features/baseMaps/utils/createWhitePageImage";

import { getDrawnTitleBlockPayload } from "./drawnTitleBlocksDb";

// Sheet image of a blank title block: 150 dpi, drawn at 1:1 (the base map
// unit is the paper metre).
const SHEET_DPI = 150;
const PX_PER_PT = SHEET_DPI / 72;
const METER_BY_PX = 25.4 / SHEET_DPI / 1000;

const ANNOTATIONS_LISTING_NAME = "Cartouche";

// Temporary projects left over by a previous edit (tab closed before the
// title block was saved and closed): removed before a new one is opened.
export async function deleteTitleBlockEditorProjects() {
  const projects = await db.projects.toArray();
  for (const project of projects) {
    if (project.isTitleBlockEditor) {
      await deleteProjectLocalDataService(project.id);
    }
  }
}

/**
 * Creates the temporary project a drawn title block is edited in: one
 * project + one scope + one base maps folder + the sheet as a base map —
 * rebuilt from the saved content (annotations, templates, pictures), or a
 * blank page of the title block format with an empty annotations list.
 *
 * The project row carries `isTitleBlockEditor` + `titleBlockId`: the Export
 * tool shows its « Cartouche » section on it, the dashboard hides it.
 *
 * @returns {Promise<{projectId, scopeId, baseMapId}|null>}
 */
export default async function createTitleBlockEditorProjectService({
  titleBlock,
  appConfig,
  createdBy,
}) {
  if (!titleBlock?.id) return null;

  await deleteTitleBlockEditorProjects();

  const projectId = nanoid();
  const scopeId = nanoid();
  const baseMapEntityModel = appConfig?.entityModelsObject?.baseMap;

  const project = {
    id: projectId,
    name: `Cartouche – ${titleBlock.name}`,
    isTitleBlockEditor: true,
    titleBlockId: titleBlock.id,
    ...(createdBy && { createdBy }),
  };
  const scope = {
    id: scopeId,
    name: titleBlock.name,
    projectId,
    isPublic: false,
    configurationKey: null,
    ...(createdBy && { createdBy }),
  };
  const baseMapsListing = {
    id: nanoid(),
    projectId,
    name: "Fonds de plan",
    rank: generateKeyBetween(null, null),
    entityModelKey: "baseMap",
    entityModel: baseMapEntityModel,
    table: baseMapEntityModel?.defaultTable || "baseMaps",
    canCreateItem: true,
  };

  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction("rw", [db.projects, db.scopes, db.listings], async () => {
        await db.projects.add(project);
        await db.scopes.add(scope);
        await db.listings.add(baseMapsListing);
      })
    )
  );

  // sheet: saved content, else a blank page

  const payload = await getDrawnTitleBlockPayload(titleBlock.id);
  let baseMapId = null;
  let hasAnnotationsListing = false;

  if (payload?.snapshot?.baseMap) {
    const result = await createBaseMapFromFavoriteService({
      snapshot: payload.snapshot,
      name: titleBlock.name,
      projectId,
      scopeId,
      baseMapsListing,
      createdBy,
    });
    baseMapId = result?.baseMapId ?? null;
    hasAnnotationsListing = (result?.listingIds?.length ?? 0) > 0;
  }

  const newRows = { baseMaps: [], baseMapVersions: [], listings: [] };

  if (!baseMapId) {
    const dims = getPageDimensions(titleBlock.format, titleBlock.orientation);
    const width = Math.round(dims.width * PX_PER_PT);
    const height = Math.round(dims.height * PX_PER_PT);
    const image = getWhitePageImageField({ width, height });
    baseMapId = nanoid();
    newRows.baseMaps.push({
      id: baseMapId,
      listingId: baseMapsListing.id,
      projectId,
      name: titleBlock.name,
      image,
      whitePage: {},
      meterByPx: METER_BY_PX,
      printZone: {
        format: titleBlock.format,
        orientation: titleBlock.orientation,
        scale: 1,
        x: 0,
        y: 0,
        width,
        height,
      },
      refWidth: width,
      refHeight: height,
      sortIndex: generateKeyBetween(null, null),
      ...(createdBy && { createdBy }),
    });
    newRows.baseMapVersions.push({
      id: nanoid(),
      baseMapId,
      projectId,
      listingId: baseMapsListing.id,
      label: "Image d'origine",
      fractionalIndex: "a0",
      isActive: true,
      image,
      transform: { x: 0, y: 0, rotation: 0, scale: 1 },
    });
  }

  if (!hasAnnotationsListing) {
    const entityModel = getDefaultLocatedEntityModel(appConfig);
    newRows.listings.push({
      id: nanoid(),
      projectId,
      scopeId,
      name: ANNOTATIONS_LISTING_NAME,
      rank: generateKeyBetween(null, null),
      canCreateItem: true,
      table: entityModel?.defaultTable ?? "entities",
      ...(entityModel && { entityModel, entityModelKey: entityModel.key }),
      ...(createdBy && { createdBy }),
    });
  }

  await withSystemWrite(() =>
    withoutUndo(() =>
      db.transaction(
        "rw",
        [db.baseMaps, db.baseMapVersions, db.listings],
        async () => {
          if (newRows.baseMaps.length > 0)
            await db.baseMaps.bulkAdd(newRows.baseMaps);
          if (newRows.baseMapVersions.length > 0)
            await db.baseMapVersions.bulkAdd(newRows.baseMapVersions);
          if (newRows.listings.length > 0)
            await db.listings.bulkAdd(newRows.listings);
        }
      )
    )
  );

  return { projectId, scopeId, baseMapId };
}
