import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import resolvePoints from "Features/annotations/utils/resolvePoints";
import resolveCuts from "Features/annotations/utils/resolveCuts";
import resyncRevolutionAxisPlacementsService from "Features/elevation/services/resyncRevolutionAxisPlacementsService";
import getItemsByKey from "Features/misc/utils/getItemsByKey";
import getAnnotationAsPolygons from "Features/geometry/utils/getAnnotationAsPolygons";
import applyRectangleLockedSize from "Features/rectangles/utils/applyRectangleLockedSize";
import getProcedureOptions from "../utils/getProcedureOptions";
import ensureAnnotationGroupsByNameService from "Features/annotationGroups/services/ensureAnnotationGroupsByNameService";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useDeleteAnnotations from "Features/annotations/hooks/useDeleteAnnotations";

async function loadBaseMapImageData(imageUrl, imageSize) {
  if (!imageUrl || !imageSize?.width || !imageSize?.height) return null;
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imageUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = imageSize.width;
    canvas.height = imageSize.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, imageSize.width, imageSize.height);
    return ctx.getImageData(0, 0, imageSize.width, imageSize.height);
  } catch (err) {
    console.warn(
      "[useAnnotationsAutoRun] Could not load base map ImageData:",
      err
    );
    return null;
  }
}

export default function useAnnotationsAutoRun() {
  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const procedures = appConfig?.automatedAnnotationsProcedures ?? [];

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const height = useSelector((s) => s.annotationsAuto.height);
  const waterHeight = useSelector((s) => s.annotationsAuto.waterHeight);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  const returnTechnique = useSelector((s) => s.annotationsAuto.returnTechnique);
  const ignoreInteriorWalls = useSelector(
    (s) => s.annotationsAuto.ignoreInteriorWalls
  );
  const optionsByProcedureKey = useSelector(
    (s) => s.annotationsAuto.optionsByProcedureKey
  );
  const selectedAnnotationTemplateId = useSelector(
    (s) => s.annotationsAuto.selectedAnnotationTemplateId
  );
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  const baseMap = useMainBaseMap();
  const deleteAnnotations = useDeleteAnnotations();

  // visible annotations for source-less procedures (same as MAP viewer)
  const visibleAnnotations = useAnnotationsV2({
    caller: "useAnnotationsAutoRun",
    enabled: true,
    excludeListingsIds: hiddenListingsIds,
    hideBaseMapAnnotations: true,
    filterByMainBaseMap: true,
    filterBySelectedScope: true,
    sortByOrderIndex: true,
  });

  return async ({
    sourceListingId,
    procedureKey,
    sourceAnnotationIds,
    autoCreatedFrom,
    // per-run values from a procedure-specific params dialog (see
    // ProcedureActionButtons / registry entry paramsDialog); procedures fall
    // back to the values stored on their source annotation when absent.
    procedureParams,
  }) => {
    // data

    const procedureEntry = procedures.find((p) => p.key === procedureKey);

    const baseMapId = baseMap?.id;
    // Use reference coordinate space (consistent with useAnnotationsV2),
    // not the active version's actual pixel dimensions which may differ
    // when the version has a scale/translation transform.
    const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
    const meterByPx = baseMap?.getMeterByPx?.();

    if (!baseMapId || !imageSize || !meterByPx || !projectId) {
      console.warn("[useAnnotationsAutoRun] Missing baseMap data");
      return null;
    }

    // resolve source annotations

    let sourceAnnotations;

    if (sourceAnnotationIds?.length) {
      // selection flow: restrict visible annotations to the explicit ids
      // (used by the right-panel "Appliquer la procédure" on the selection).
      const idSet = new Set(sourceAnnotationIds);
      // STRIP is included so guide annotations drawn as strips (e.g. a
      // COTE:EXT template whose drawing produced a STRIP) reach the
      // procedure exactly like guide polylines. REVOLUTION_AXIS so a plan
      // axis can source a procedure (CHATEAU_EAU_V1).
      const polylikes = (visibleAnnotations ?? []).filter(
        (a) =>
          a.type === "POLYLINE" ||
          a.type === "POLYGON" ||
          a.type === "STRIP" ||
          a.type === "REVOLUTION_AXIS"
      );
      sourceAnnotations = polylikes.filter((a) => idSet.has(a.id));

      // A REVOLUTION_AXIS source may live on ANOTHER base map than the
      // current one (plan axis launched from its placement's vertical map):
      // visibleAnnotations is main-base-map-scoped, so fetch the missing ids
      // raw — procedures read row fields off the axis (id, procedureParams,
      // listing…), never its resolved geometry.
      const foundIds = new Set(sourceAnnotations.map((a) => a.id));
      const missingIds = sourceAnnotationIds.filter((id) => !foundIds.has(id));
      if (missingIds.length > 0) {
        const missingRows = (await db.annotations.bulkGet(missingIds)).filter(
          (r) => r && !r.deletedAt && r.type === "REVOLUTION_AXIS"
        );
        sourceAnnotations = [...sourceAnnotations, ...missingRows];
      }

      // Adjacency context: a procedure can declare mappingCategories whose
      // visible POLYGON / POLYLINE / STRIP annotations must be part of the
      // run as context (e.g. frontier detection between adjacent floors, JD
      // lines cutting adjacency, COTE:EXT guides) even when they are not
      // selected. They are flagged isAdjacencyOnly so the procedure uses
      // them for segment classification but generates no geometry from them.
      // The standard (whole-listing) flow already passes them unflagged.
      // RECTANGLE annotations (bbox + rotation, no points) only ever join
      // through this category match (e.g. the pit floors of "Cuvelage auto").
      const adjacencyCategories = procedureEntry?.adjacencyMappingCategories;
      if (adjacencyCategories?.length) {
        const candidates = [
          ...polylikes,
          ...(visibleAnnotations ?? []).filter((a) => a.type === "RECTANGLE"),
        ].filter((a) => !idSet.has(a.id));
        const candidateTemplateIds = [
          ...new Set(
            candidates.map((a) => a.annotationTemplateId).filter(Boolean)
          ),
        ];
        const candidateTemplates = candidateTemplateIds.length
          ? (await db.annotationTemplates.bulkGet(candidateTemplateIds)).filter(
              Boolean
            )
          : [];
        const templateById = new Map(candidateTemplates.map((t) => [t.id, t]));
        // The isExt flag plays the same guide role as the COTE:EXT category —
        // only for procedures that understand guides. `a` is resolved by
        // useAnnotationsV2, so a.isExt already reflects the template lock.
        const guidesEnabled = adjacencyCategories.includes("COTE:EXT");
        let neighbors = candidates.filter((a) => {
          const template = templateById.get(a.annotationTemplateId);
          const categories = template?.mappingCategories ?? [];
          if (adjacencyCategories.some((c) => categories.includes(c)))
            return true;
          return guidesEnabled && a.isExt === true;
        });
        // "Actualiser" resets (soft-deletes the previous outputs) and re-runs
        // in the same handler: visibleAnnotations is React state and may
        // still list rows just deleted. A procedure reading its own previous
        // outputs as context (REPAIR_SOL_WALL_TOPOLOGY: "chain already
        // walled") would then skip re-creating them. Check the db.
        if (neighbors.length > 0) {
          const rows = await db.annotations.bulkGet(neighbors.map((a) => a.id));
          neighbors = neighbors.filter(
            (_a, i) => rows[i] && !rows[i].deletedAt
          );
        }
        sourceAnnotations = [
          ...sourceAnnotations,
          ...neighbors.map((a) => ({ ...a, isAdjacencyOnly: true })),
        ];
      }
    } else if (sourceListingId) {
      // standard flow: fetch from Dexie by listing

      const rawAnnotations = (
        await db.annotations.where("baseMapId").equals(baseMapId).toArray()
      )
        .filter((r) => !r.deletedAt)
        .filter((a) => a.listingId === sourceListingId);

      const rawPoints = (
        await db.points.where("baseMapId").equals(baseMapId).toArray()
      ).filter((r) => !r.deletedAt);

      const pointsIndex = getItemsByKey(rawPoints, "id");

      sourceAnnotations = rawAnnotations
        .filter((a) => a.type === "POLYLINE" || a.type === "POLYGON")
        .map((annotation) => ({
          ...annotation,
          points: resolvePoints({
            points: annotation.points,
            pointsIndex,
            imageSize,
          }),
          cuts: annotation.cuts
            ? resolveCuts({ cuts: annotation.cuts, pointsIndex, imageSize })
            : null,
        }));

      // RECTANGLE annotations of the listing whose template carries one of
      // the procedure's adjacencyMappingCategories (e.g. the pit floors of
      // "Cuvelage auto") join as adjacency-only context, their bbox resolved
      // to pixels like useAnnotationsV2 does.
      const listingAdjacencyCategories =
        procedureEntry?.adjacencyMappingCategories ?? [];
      const rawRectangles = listingAdjacencyCategories.length
        ? rawAnnotations.filter((a) => a.type === "RECTANGLE" && a.bbox)
        : [];
      if (rawRectangles.length) {
        const rectangleTemplates = (
          await db.annotationTemplates.bulkGet([
            ...new Set(
              rawRectangles.map((a) => a.annotationTemplateId).filter(Boolean)
            ),
          ])
        ).filter(Boolean);
        const rectangleTemplateById = new Map(
          rectangleTemplates.map((t) => [t.id, t])
        );
        for (const a of rawRectangles) {
          const template = rectangleTemplateById.get(a.annotationTemplateId);
          const categories = template?.mappingCategories ?? [];
          if (!listingAdjacencyCategories.some((c) => categories.includes(c)))
            continue;
          sourceAnnotations.push({
            ...a,
            bbox: applyRectangleLockedSize({
              bbox: {
                x: a.bbox.x * imageSize.width,
                y: a.bbox.y * imageSize.height,
                width: a.bbox.width * imageSize.width,
                height: a.bbox.height * imageSize.height,
              },
              templateProps: template,
              meterByPx,
            }),
            isAdjacencyOnly: true,
          });
        }
      }
    } else {
      // source-less flow: use visible annotations (already resolved by useAnnotationsV2)
      let visible = (visibleAnnotations ?? []).filter(
        (a) => a.type === "POLYLINE" || a.type === "POLYGON"
      );

      const adjacencyCategories =
        procedureEntry?.adjacencyMappingCategories ?? [];

      // STRIP annotations whose template carries an adjacencyMappingCategories
      // category (e.g. COTE:EXT guides drawn as strips) join the run as
      // adjacency-only context, exactly like guide polylines. Other strips
      // (RTP bands...) stay excluded as before. Same rule for the RECTANGLE
      // annotations (e.g. the pit floors of "Cuvelage auto").
      const strips = adjacencyCategories.length
        ? (visibleAnnotations ?? []).filter(
            (a) => a.type === "STRIP" || a.type === "RECTANGLE"
          )
        : [];
      if (strips.length) {
        const stripTemplateIds = [
          ...new Set(strips.map((a) => a.annotationTemplateId).filter(Boolean)),
        ];
        const stripTemplates = (
          await db.annotationTemplates.bulkGet(stripTemplateIds)
        ).filter(Boolean);
        const stripTemplateById = new Map(stripTemplates.map((t) => [t.id, t]));
        const stripGuidesEnabled = adjacencyCategories.includes("COTE:EXT");
        const adjacencyStrips = strips.filter((a) => {
          const template = stripTemplateById.get(a.annotationTemplateId);
          const categories = template?.mappingCategories ?? [];
          if (adjacencyCategories.some((c) => categories.includes(c)))
            return true;
          return stripGuidesEnabled && a.isExt === true;
        });
        visible = [
          ...visible,
          ...adjacencyStrips.map((a) => ({ ...a, isAdjacencyOnly: true })),
        ];
      }

      // For ANNOTATIONS_CREATOR procedures, prefer annotations whose template
      // is explicitly linked to this procedure (template.procedureKeys). Fall
      // back to all visible POLYLINE/POLYGON when no visible template
      // references the procedure (avoids regressing legacy setups).
      // Annotations whose template carries an adjacencyMappingCategories
      // category (frontier SOL / SOL_PROXY, JD lines, COTE:EXT guides) are
      // always kept as adjacency-only context — the procedureKeys filter must
      // never drop them or the segment classification loses its context.
      if (procedureEntry?.type === "ANNOTATIONS_CREATOR") {
        const templateIds = [
          ...new Set(
            visible.map((a) => a.annotationTemplateId).filter(Boolean)
          ),
        ];
        const templates = (
          await db.annotationTemplates.bulkGet(templateIds)
        ).filter(Boolean);
        const procedureKeysByTemplateId = new Map(
          templates.map((t) => [t.id, t.procedureKeys ?? []])
        );
        const hasLinkedTemplate = templates.some((t) =>
          (t.procedureKeys ?? []).includes(procedureKey)
        );
        if (hasLinkedTemplate) {
          const templateByIdAll = new Map(templates.map((t) => [t.id, t]));
          const guidesEnabled = adjacencyCategories.includes("COTE:EXT");
          const isLinked = (a) =>
            (
              procedureKeysByTemplateId.get(a.annotationTemplateId) ?? []
            ).includes(procedureKey);
          const isAdjacency = (a) => {
            const template = templateByIdAll.get(a.annotationTemplateId);
            const categories = template?.mappingCategories ?? [];
            if (adjacencyCategories.some((c) => categories.includes(c)))
              return true;
            return guidesEnabled && a.isExt === true;
          };
          visible = visible
            .filter((a) => isLinked(a) || isAdjacency(a))
            .map((a) => (isLinked(a) ? a : { ...a, isAdjacencyOnly: true }));
        }
      }

      sourceAnnotations = visible;
    }

    // fetch raw POINT annotations of the base map, each enriched with a resolved
    // `point` (pixel coords) for geometry. The raw `point: {id}` reference is
    // kept so procedures can persist updates without writing pixel coordinates.

    const rawAllAnnotations = (
      await db.annotations.where("baseMapId").equals(baseMapId).toArray()
    ).filter((r) => !r.deletedAt);

    const rawAllPoints = (
      await db.points.where("baseMapId").equals(baseMapId).toArray()
    ).filter((r) => !r.deletedAt);
    const allPointsIndex = getItemsByKey(rawAllPoints, "id");

    const pointAnnotations = rawAllAnnotations
      .filter((a) => a.type === "POINT" && a.point?.id)
      .map((a) => ({
        ...a,
        resolvedPoint: resolvePoints({
          points: [a.point],
          pointsIndex: allPointsIndex,
          imageSize,
        })[0],
      }));

    // fetch relAnnotationMappingCategory for source annotations + point annotations

    const annotationIds = [
      ...sourceAnnotations.map((a) => a.id),
      ...pointAnnotations.map((a) => a.id),
    ];
    const sourceRels = annotationIds.length
      ? await db.relAnnotationMappingCategory
          .where("annotationId")
          .anyOf(annotationIds)
          .toArray()
      : [];

    // fetch annotation templates per source listing

    const listingIds = [
      ...new Set(sourceAnnotations.map((a) => a.listingId).filter(Boolean)),
    ];

    const templateEntries = await Promise.all(
      listingIds.map(async (lid) => {
        const templates = (
          await db.annotationTemplates.where("listingId").equals(lid).toArray()
        ).filter((r) => !r.deletedAt);
        return [lid, templates];
      })
    );
    const templatesByListingId = new Map(templateEntries);

    // load and run procedure

    if (!procedureEntry) {
      console.warn(
        "[useAnnotationsAutoRun] Procedure not found:",
        procedureKey
      );
      return null;
    }

    const procedureModule = await procedureEntry.procedure();
    const procedureFn = procedureModule.default;

    // Pre-load base map pixels once so the procedure (synchronous) can use
    // them for pixel-based classification (e.g. isInteriorCut dark check).
    const imageUrl = baseMap?.getUrl?.();
    const imageData = await loadBaseMapImageData(imageUrl, imageSize);

    // Resolve the user-picked annotationTemplate (used by procedures that
    // expose a template selector via showAnnotationTemplateSelect).
    let targetAnnotationTemplate = null;
    let targetListingId = null;
    if (selectedAnnotationTemplateId) {
      targetAnnotationTemplate = await db.annotationTemplates.get(
        selectedAnnotationTemplateId
      );
      targetListingId = targetAnnotationTemplate?.listingId ?? null;
    }

    // Obstacle mask: pixel-space footprints of the visible annotations that
    // are NOT floor/ceiling surfaces or this procedure's own outputs (per the
    // procedure's obstacleMask.excludeMappingCategories). The procedure uses
    // it to force cuts surrounding an ouvrage (pillar / concrete) to interior.
    let maskPolygons = [];
    const maskConfig = procedureEntry?.obstacleMask;
    if (maskConfig?.excludeMappingCategories?.length) {
      const excluded = new Set(maskConfig.excludeMappingCategories);
      const maskCandidates = (visibleAnnotations ?? []).filter(
        (a) =>
          a.type === "POLYGON" || a.type === "POLYLINE" || a.type === "STRIP"
      );
      const maskTemplateIds = [
        ...new Set(
          maskCandidates.map((a) => a.annotationTemplateId).filter(Boolean)
        ),
      ];
      const maskTemplates = maskTemplateIds.length
        ? (await db.annotationTemplates.bulkGet(maskTemplateIds)).filter(
            Boolean
          )
        : [];
      const maskCatsById = new Map(
        maskTemplates.map((t) => [t.id, t.mappingCategories ?? []])
      );
      for (const a of maskCandidates) {
        const cats = maskCatsById.get(a.annotationTemplateId) ?? [];
        if (cats.some((c) => excluded.has(c))) continue;
        const polys = getAnnotationAsPolygons(a, { meterByPx });
        for (const poly of polys) {
          if (poly?.points?.length >= 3) maskPolygons.push(poly);
        }
      }
    }

    // Existing outputs (pixel-space footprints, cuts included) of this
    // procedure's own created categories: a creator procedure uses them to
    // skip re-creating an annotation that already covers the same area (e.g.
    // the SOL already produced by a run on another frontier line).
    let existingTargetPolygons = [];
    const createdCategories = procedureEntry?.createdMappingCategories ?? [];
    if (createdCategories.length) {
      const targetCandidates = (visibleAnnotations ?? []).filter(
        (a) => a.type === "POLYGON"
      );
      const targetTemplateIds = [
        ...new Set(
          targetCandidates.map((a) => a.annotationTemplateId).filter(Boolean)
        ),
      ];
      const targetTemplates = targetTemplateIds.length
        ? (await db.annotationTemplates.bulkGet(targetTemplateIds)).filter(
            Boolean
          )
        : [];
      const targetCatsById = new Map(
        targetTemplates.map((t) => [t.id, t.mappingCategories ?? []])
      );
      for (const a of targetCandidates) {
        const cats = targetCatsById.get(a.annotationTemplateId) ?? [];
        if (!cats.some((c) => createdCategories.includes(c))) continue;
        for (const poly of getAnnotationAsPolygons(a, { meterByPx })) {
          if (poly?.points?.length >= 3) existingTargetPolygons.push(poly);
        }
      }
    }

    // Water level (absolute 3D-scene altitude) converted to the baseMap's
    // offsetZ space: the baseMap group sits at world Y = position.y (Three.js
    // Y-up; annotation offsetZ maps to the group's local up axis). Only
    // procedures exposing the option receive a value; 0 is a valid level.
    const parsedWaterHeight =
      waterHeight != null && waterHeight !== ""
        ? parseFloat(waterHeight)
        : null;
    const waterRel =
      procedureEntry?.showWaterHeight === true &&
      parsedWaterHeight != null &&
      Number.isFinite(parsedWaterHeight)
        ? parsedWaterHeight - (baseMap?.position?.y ?? 0)
        : null;

    const result = await procedureFn({
      sourceAnnotations,
      sourceRels,
      pointAnnotations,
      templatesByListingId,
      imageSize,
      meterByPx,
      imageData,
      maskPolygons,
      existingTargetPolygons,
      context: {
        projectId,
        baseMapId,
        height,
        waterHeight: parsedWaterHeight,
        waterRel,
        activeLayerId,
        returnTechnique,
        ignoreInteriorWalls,
        targetAnnotationTemplate,
        targetListingId,
        procedureParams: procedureParams ?? null,
        options: getProcedureOptions(procedureEntry, optionsByProcedureKey),
      },
    });

    // save directly to database

    const { annotations, points, rels, updatedAnnotations, annotationPatches } =
      result;

    // Annotation groups asked by the procedure (optional `annotationGroups`
    // on its result: [{name, annotationIds}] — e.g. one group per pit type):
    // the scope's groups are looked up by name, the missing ones created,
    // and the listed annotations — created by the run or already existing —
    // join them (annotation.annotationGroupId, Features/annotationGroups).
    const groupIdByAnnotationId = new Map();
    if (result.annotationGroups?.length > 0) {
      const groupIdByName = await ensureAnnotationGroupsByNameService({
        projectId,
        scopeId,
        names: result.annotationGroups.map((group) => group.name),
      });
      result.annotationGroups.forEach((group) => {
        const groupId = groupIdByName.get(String(group.name ?? "").trim());
        if (!groupId) return;
        (group.annotationIds ?? []).forEach((id) =>
          groupIdByAnnotationId.set(id, groupId)
        );
      });
    }
    const createdAnnotationIdSet = new Set(annotations.map((a) => a.id));
    const existingGroupedIds = [...groupIdByAnnotationId.keys()].filter(
      (id) => !createdAnnotationIdSet.has(id)
    );

    // Single transaction: every write of the run (points, created
    // annotations, rels, normalization bulkPut, per-annotation patches)
    // commits atomically → the useAnnotationsV2 liveQueries re-run ONCE per
    // procedure run instead of once per write (the patch loop alone used to
    // fire one full re-run wave, ~200-300ms, per patched annotation).
    await db.transaction(
      "rw",
      db.points,
      db.annotations,
      db.relAnnotationMappingCategory,
      async () => {
        await db.points.bulkAdd(points.map((p) => ({ ...p })));
        // Tag created annotations with their originating source annotation so
        // they can later be reset/refreshed (see RowProcedureActionAuto).
        // Procedures that track sources per output set autoCreatedFrom
        // themselves (one id per annotation); the run-level id only fills in
        // annotations left untagged. Every output is also tagged with the
        // procedure key so reset / refresh of procedure A never sweeps the
        // outputs of procedure B run from the same source. Revolution-axis
        // placements are infrastructure (the drawing base on the vertical
        // map), not outputs: never tagged, so a procedure reset keeps them.
        await db.annotations.bulkAdd(
          annotations.map((a) => {
            if (a.type === "REVOLUTION_AXIS_PLACEMENT") return { ...a };
            return {
              ...a,
              ...(groupIdByAnnotationId.has(a.id)
                ? { annotationGroupId: groupIdByAnnotationId.get(a.id) }
                : {}),
              ...(!a.autoCreatedFrom && autoCreatedFrom
                ? { autoCreatedFrom }
                : {}),
              ...(procedureKey
                ? { autoCreatedByProcedureKey: procedureKey }
                : {}),
            };
          })
        );
        if (rels.length > 0) {
          await db.relAnnotationMappingCategory.bulkAdd(
            rels.map((r) => ({ ...r }))
          );
        }
        if (updatedAnnotations?.length > 0) {
          // Persist preprocessing (e.g. shared-point normalization) by
          // overwriting the touched annotations with their normalized
          // rings/cuts.
          await db.annotations.bulkPut(
            updatedAnnotations.map((a) => ({ ...a }))
          );
        }
        if (annotationPatches?.length > 0) {
          // Partial field updates (e.g. offsetZ) on existing annotations,
          // without touching their points refs — avoids re-persisting
          // resolved pixel coords.
          for (const { id, changes } of annotationPatches) {
            await db.annotations.update(id, changes);
          }
        }
        if (existingGroupedIds.length > 0) {
          // existing annotations joining a group of the run (e.g. the pit
          // floor drawn by the user): written only when the group changes
          const rows = await db.annotations.bulkGet(existingGroupedIds);
          const updates = rows
            .filter(
              (row) =>
                row &&
                row.annotationGroupId !== groupIdByAnnotationId.get(row.id)
            )
            .map((row) => ({
              key: row.id,
              changes: { annotationGroupId: groupIdByAnnotationId.get(row.id) },
            }));
          if (updates.length > 0) await db.annotations.bulkUpdate(updates);
        }
      }
    );

    // Existing annotations the procedure asks to remove (optional
    // `deletedAnnotationIds` on its result — e.g. duplicate reentrant
    // angles): deleted through the shared hook, cascades and listing order
    // included, never by the procedure itself.
    if (result.deletedAnnotationIds?.length > 0) {
      await deleteAnnotations(result.deletedAnnotationIds);
    }

    // A procedure that materialized a REVOLUTION_AXIS_PLACEMENT (drawing base
    // on a vertical map) must also pose that base map — same post-create step
    // as the manual drop in useHandleCommitDrawing.
    const createdPlacements = (annotations ?? []).filter(
      (a) => a.type === "REVOLUTION_AXIS_PLACEMENT"
    );
    for (const placement of createdPlacements) {
      await resyncRevolutionAxisPlacementsService({
        placementId: placement.id,
        dispatch,
      });
    }

    // Post-commit step of the procedure (optional `afterCommit` on its
    // result): work that needs the committed rows and goes through a shared
    // service — e.g. applying a profile annotation on a created guide
    // (applyProfileFromAnnotationService), posing a created base map. Runs
    // before the single annotations refresh below; a failure never undoes
    // the run.
    if (typeof result.afterCommit === "function") {
      try {
        await result.afterCommit({ dispatch });
      } catch (e) {
        console.error("[useAnnotationsAutoRun] afterCommit failed", e);
      }
    }

    dispatch(triggerAnnotationsUpdate());

    return result;
  };
}
