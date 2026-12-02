import { drawingDiagnostics } from "../utils/drawingDiagnostics";
import { prepareAnnotationBatchFrame } from "../services/prepareAnnotationBatchFrame.js";
import BaseMap from "Features/baseMaps/js/BaseMap";
import { applyAnnotationBatch } from "../services/annotationBatchService.js";
import { buildBaseMapContext } from "../services/publishBaseMapSnapshotService";
import { pushUndo, forgetAnnotationBatchUndo } from "App/db/undoManager";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";
import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import db from "App/db/db";
import { assertAiTaskTarget } from "Features/aiTasks/utils/aiTaskSource";
import editor from "App/editor";
import { setToaster } from "Features/layout/layoutSlice";
import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { triggerAnnotationTemplatesUpdate } from "Features/annotations/annotationsSlice";
import {
  setOpenedPanel,
  setSelectedListingId,
} from "Features/listings/listingsSlice";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useListingsByScope from "Features/listings/hooks/useListingsByScope";
import useCreateAnnotationListing from "Features/listings/hooks/useCreateAnnotationListing";
import useDeleteListing from "Features/listings/hooks/useDeleteListing";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useDeleteAnnotations from "Features/annotations/hooks/useDeleteAnnotations";
import useUserEmail from "Features/auth/hooks/useUserEmail";
import useDeleteBaseMap from "Features/baseMaps/hooks/useDeleteBaseMap";
import parseImportAnnotationsJson from "Features/importAnnotations/utils/parseImportAnnotationsJson";
import importAnnotationsInlineJsonService from "Features/importAnnotations/services/importAnnotationsInlineJsonService";

import { upsertAssistantRelayJobs } from "../assistantRelaySlice";
import {
  ackJob,
  claimJob,
  describeRelayError,
  fetchJob,
} from "../services/assistantRelayClient";
import resolveRelayPdfResource from "../services/resolveRelayPdfResource";
import { loadTargetBaseMap } from "./useImportDetectionJob";

// Centre of what the user is looking at, in base map pixels. Written by
// InteractionLayer on every camera change (base-map local px); falls back to
// the image centre when the editor has not reported a viewport yet.
function getViewportCenter(baseMap) {
  const bounds = editor?.viewportInBase?.bounds;
  if (bounds && bounds.width > 0 && bounds.height > 0) {
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  }
  const size = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
  if (size?.width > 0 && size?.height > 0) {
    return { x: size.width / 2, y: size.height / 2 };
  }
  return null;
}

function liveError(code, message) {
  const e = new Error(message ?? code);
  e.code = code;
  return e;
}

// Applies the LIVE jobs of the ChatGPT relay (mode `live`: draw / create
// templates / create an annotations list, mode `live_undo`: remove what a
// live job created) as soon as
// they are seen — no confirmation. One tab claims the job on the relay
// (`proposed → applying`, atomic) before touching the DB, then acks
// `imported` with a `result` the model reads back.
export default function useApplyLiveDetectionJob() {
  const dispatch = useDispatch();
  const store = useStore();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  const mainBaseMap = useMainBaseMap();
  const { value: listings } = useListingsByScope({
    filterByEntityModelType: "LOCATED_ENTITY",
    includeDisabledListings: true,
  });
  const deleteAnnotations = useDeleteAnnotations();
  const { value: scope } = useSelectedScope();
  const createAnnotationListing = useCreateAnnotationListing();
  const deleteListing = useDeleteListing();
  const deleteBaseMap = useDeleteBaseMap();
  const { value: userEmail } = useUserEmail();

  // Latest values for the async handler (jobs arrive while the user pans,
  // switches base map or listing).
  const latest = useRef({});
  useEffect(() => {
    latest.current = {
      projectId,
      selectedBaseMapId,
      selectedListingId,
      mainBaseMap,
      listings,
      scope,
      // Fresh function identities on every render: read through the ref so
      // the handlers below stay stable.
      createAnnotationListing,
      deleteListing,
      deleteBaseMap,
      userEmail,
    };
  });

  // Jobs this tab already tried (claim lost, applied or failed): never twice.
  const attemptedRef = useRef(new Set());

  // Target listing of a live job. `listing.id` (explicit target, e.g. a list
  // a previous job created) wins; otherwise the selected listing, the
  // snapshot's one, or the first of the scope.
  const resolveListingId = useCallback(async (snapshot, listing) => {
    const { projectId, selectedListingId, listings } = latest.current;
    const ids = new Set((listings ?? []).map((l) => l.id));
    if (listing?.id) {
      if (ids.has(listing.id)) return listing.id;
      // The Redux mirror lags behind Dexie: a list created by the previous
      // job may not be there yet.
      const row = await db.listings.get(listing.id);
      const isTarget =
        row &&
        !row.deletedAt &&
        row.projectId === projectId &&
        (row.entityModel?.type ?? "LOCATED_ENTITY") === "LOCATED_ENTITY";
      if (!isTarget) throw liveError("LISTING_NOT_FOUND", listing.id);
      return row.id;
    }
    if (selectedListingId && ids.has(selectedListingId))
      return selectedListingId;
    if (snapshot?.listingId && ids.has(snapshot.listingId))
      return snapshot.listingId;
    return listings?.[0]?.id ?? null;
  }, []);

  // mode `live`: create the listing the job asks for (`listing.name`), then
  // place the payload (annotations and/or templates) in the target listing.
  const applyDraw = useCallback(
    async (full) => {
      const {
        projectId,
        selectedBaseMapId,
        mainBaseMap,
        scope,
        createAnnotationListing,
      } = latest.current;

      // A new list without templates carries an empty payload, which the
      // import parser refuses: nothing to parse nor to place then.
      const payload = full.payload ?? {};
      // Nothing to draw nor any template: at most detail baseMaps to create
      // (create_detail_base_maps), which need neither a listing nor a map.
      const isEmpty =
        !(payload.annotationTemplates ?? []).length &&
        !(payload.annotations ?? []).length;
      const baseMapsOnly = isEmpty && (payload.baseMaps ?? []).length > 0;
      let data = null;
      if (!isEmpty || baseMapsOnly) {
        const parsed = parseImportAnnotationsJson(JSON.stringify(payload));
        if (!parsed.ok) throw liveError("INVALID_PAYLOAD", parsed.error);
        data = parsed.data;
      }
      const hasAnnotations = (data?.annotations ?? []).length > 0;

      const newListingName = (full.listing?.name ?? "").trim() || null;
      if (isEmpty && !baseMapsOnly && !newListingName)
        throw liveError("INVALID_PAYLOAD");

      // Everything that can fail is checked BEFORE the listing is created.
      let listingId = null;
      if (newListingName) {
        if (!scope?.id) throw liveError("NO_SCOPE");
      } else if (!baseMapsOnly) {
        listingId = await resolveListingId(full.snapshot, full.listing);
        if (!listingId) throw liveError("NO_LISTING");
      }

      const placement = full.placement?.mode ?? "viewport_center";
      let targetBaseMap = null;
      let relativeToBaseMap = false;
      let targetCenter = null;
      if (!isEmpty) {
        if (placement === "absolute") {
          // Coordinates are on the snapshot image: that base map, wherever
          // it is.
          targetBaseMap = await loadTargetBaseMap(full, projectId);
          assertAiTaskTarget(targetBaseMap, full.payload);
          if (full.payload?.aiTaskTemplateIds?.length) {
            const mapped = await db.annotationTemplates.bulkGet(
              full.payload.aiTaskTemplateIds
            );
            if (
              mapped.some(
                (t) =>
                  !t ||
                  t.deletedAt ||
                  t.projectId !== projectId ||
                  t.listingId !== listingId ||
                  (t.type ?? t.drawingShape) !==
                    full.payload.annotationTemplates.find(
                      (template) => template.id === t.id
                    )?.type
              )
            )
              throw liveError(
                "AI_TASK_MAPPING_CHANGED",
                "Un gabarit associé a été supprimé ou déplacé. Rouvrez la tâche pour vérifier les correspondances."
              );
          }
          relativeToBaseMap = true;
        } else {
          // The base map the user is looking at; real-world sizes are
          // rescaled with its own scale (widthMeters of the payload vs its
          // meterByPx).
          targetBaseMap = mainBaseMap;
          if (!targetBaseMap?.id) throw liveError("NO_BASE_MAP");
          if (hasAnnotations && !(targetBaseMap.getMeterByPx?.() > 0)) {
            throw liveError("TARGET_NOT_CALIBRATED");
          }
          // A templates-only job places nothing: no viewport needed.
          if (hasAnnotations && placement === "viewport_center") {
            targetCenter = getViewportCenter(targetBaseMap);
            if (!targetCenter) throw liveError("NO_BASE_MAP");
          }
        }
      }

      let created = null;
      if (newListingName) {
        created = await createAnnotationListing({
          name: newListingName,
          props: { relayJobId: full.jobId },
        });
        if (!created?.id) throw liveError("LISTING_NOT_CREATED");
        // Not in the Redux mirror yet: use the id directly.
        listingId = created.id;
      }

      let result = { placed: [], createdTemplateIds: [], armed: false };
      if (!isEmpty || baseMapsOnly) {
        try {
          result = await importAnnotationsInlineJsonService({
            data,
            projectId,
            listingId,
            mainBaseMap: targetBaseMap,
            widthMeters: data?.image?.widthMeters ?? null,
            relativeToBaseMap,
            preserveIds: true,
            targetCenter,
            annotationProps: { relayJobId: full.jobId },
            templateProps: { relayJobId: full.jobId },
            baseMapProps: { relayJobId: full.jobId },
            createdBy: latest.current.userEmail ?? null,
            // On this path an attachment id is a relay pdfId.
            resolveAttachment: (pdfId, fileName) =>
              resolveRelayPdfResource(pdfId, {
                fileName,
                projectId,
                scopeId: scope?.id ?? null,
                createdBy: latest.current.userEmail ?? null,
                chatState: store.getState().chat,
              }),
            dispatch,
          });
        } catch (e) {
          // No half-made list: drop the listing this job just created (and
          // the templates it may already hold).
          if (created) {
            try {
              await db.annotationTemplates
                .where("relayJobId")
                .equals(full.jobId)
                .delete();
              await db.listings.delete(created.id);
            } catch (rollbackError) {
              console.log("[assistantRelay] listing rollback", rollbackError);
            }
          }
          throw e;
        }
      }

      if (created) {
        // Same as DialogCreateListing: show the new list.
        dispatch(setSelectedListingId(created.id));
        dispatch(setOpenedPanel("LISTING"));
      }

      if (
        targetBaseMap &&
        placement === "absolute" &&
        targetBaseMap.id !== selectedBaseMapId
      ) {
        dispatch(setSelectedMainBaseMapId(targetBaseMap.id));
      }

      return {
        annotationIds: (result.placed ?? []).map((a) => a.id),
        templateIds: result.createdTemplateIds ?? [],
        baseMapId: targetBaseMap?.id ?? null,
        listingId,
        ...(created
          ? { createdListingId: created.id, listingName: created.name }
          : {}),
        // Payload id → detail baseMap id (created or reused): what the model
        // passes as detailBaseMapId afterwards.
        ...(Object.keys(result.baseMapIds ?? {}).length
          ? {
              baseMapIds: result.baseMapIds,
              createdBaseMapIds: result.createdBaseMapIds ?? [],
            }
          : {}),
        placement,
        armed: Boolean(result.armed),
      };
    },
    [dispatch, resolveListingId, store]
  );

  // mode `live_undo`: delete what job `undoOf` created (annotations, its
  // templates when nothing else uses them, and the list it created when it
  // is empty afterwards).
  const applyUndo = useCallback(
    async (full) => {
      const undoOf = full.undoOf;
      if (!undoOf) throw liveError("INVALID_PAYLOAD", "undoOf manquant");
      const annotations = await db.annotations
        .where("relayJobId")
        .equals(undoOf)
        .filter((a) => !a.deletedAt)
        .toArray();
      const annotationIds = annotations.map((a) => a.id);
      if (annotationIds.length) await deleteAnnotations(annotationIds);

      const templates = await db.annotationTemplates
        .where("relayJobId")
        .equals(undoOf)
        .filter((t) => !t.deletedAt)
        .toArray();
      const deletedTemplateIds = [];
      const keptTemplateIds = [];
      for (const t of templates) {
        const used = await db.annotations
          .where("annotationTemplateId")
          .equals(t.id)
          .filter((a) => !a.deletedAt)
          .count();
        if (used > 0) {
          keptTemplateIds.push(t.id);
          continue;
        }
        await db.annotationTemplates.delete(t.id);
        deletedTemplateIds.push(t.id);
      }
      if (templates.length) dispatch(triggerAnnotationTemplatesUpdate());

      // The list the job created (`relayJobId` on the listing row; no index,
      // the table is small): removed only when nothing is left in it.
      const createdListings = await db.listings
        .filter((l) => l.relayJobId === undoOf && !l.deletedAt)
        .toArray();
      const deletedListingIds = [];
      const keptListingIds = [];
      const countAlive = (table, listingId) =>
        table
          ? table
              .where("listingId")
              .equals(listingId)
              .filter((r) => !r.deletedAt)
              .count()
          : 0;
      for (const l of createdListings) {
        const counts = await Promise.all([
          countAlive(db.annotations, l.id),
          countAlive(db.annotationTemplates, l.id),
          countAlive(db[l.table ?? "entities"], l.id),
        ]);
        if (counts.some((n) => n > 0)) {
          keptListingIds.push(l.id);
          continue;
        }
        await latest.current.deleteListing(l.id, { keepSelection: true });
        deletedListingIds.push(l.id);
      }

      // Detail baseMaps the job created: removed when no bubble links them
      // and nothing was drawn on them (no index on relayJobId, small table).
      const createdBaseMaps = await db.baseMaps
        .filter((b) => b.relayJobId === undoOf && !b.deletedAt)
        .toArray();
      const deletedBaseMapIds = [];
      const keptBaseMapIds = [];
      for (const baseMap of createdBaseMaps) {
        const used = await db.annotations
          .filter(
            (a) =>
              !a.deletedAt &&
              (a.detailBaseMapId === baseMap.id || a.baseMapId === baseMap.id)
          )
          .count();
        if (used > 0) {
          keptBaseMapIds.push(baseMap.id);
          continue;
        }
        await latest.current.deleteBaseMap(baseMap);
        if (editor.baseMapsCache) delete editor.baseMapsCache[baseMap.id];
        deletedBaseMapIds.push(baseMap.id);
      }

      return {
        deletedAnnotationIds: annotationIds,
        deletedTemplateIds,
        keptTemplateIds,
        deletedListingIds,
        keptListingIds,
        ...(createdBaseMaps.length
          ? { deletedBaseMapIds, keptBaseMapIds }
          : {}),
      };
    },
    [dispatch, deleteAnnotations]
  );

  const applyBatch = useCallback(
    async (full) => {
      // A committed receipt only needs acknowledgement; replay must not depend
      // on loading an image which may since have changed or become unavailable.
      const receipt = await db.annotationBatchReceipts.get(full.jobId);
      const readFrame = receipt
        ? async () => {
            throw liveError("BATCH_RECEIPT_MISSING");
          }
        : await prepareAnnotationBatchFrame(
            db,
            full.snapshot.baseMapId,
            (record, versions) => BaseMap.createFromRecord(record, versions),
            (baseMap) => buildBaseMapContext({ baseMap })
          );
      // Refresh after async hydration: the user may have switched scope while
      // the image loaded. Read IDs, not the asynchronously resolved scope object.
      const state = store.getState();
      const projectId = state.projects.selectedProjectId;
      const scopeId = state.scopes.selectedScopeId;
      // Template eyes are per-scope local state (scopeVisibility slice):
      // passed along so the batch filters see the same visibility as the map.
      const hiddenAnnotationTemplateIds =
        state.scopeVisibility?.hiddenAnnotationTemplateIds ?? [];
      const result = await applyAnnotationBatch(
        db,
        full,
        { projectId, scopeId, hiddenAnnotationTemplateIds },
        readFrame
      );
      if (result.batchKind !== "query" && !result.replayed) {
        dispatch(triggerAnnotationsUpdate());
        if (result.batchKind === "undo")
          forgetAnnotationBatchUndo(full.payload.annotationBatch.undoOf);
        if (
          (result.batchKind === "update" && result.updatedCount) ||
          (result.batchKind === "geometry" && result.movedCount)
        ) {
          pushUndo({ type: "annotation_batch", key: full.jobId });
        }
        // Moved wall ends (zone repair, or its undo): openings glued on a
        // moved vertex follow their host, like a vertex drag.
        if (result.movedPointIds?.length) {
          const frame = full.payload.annotationBatch.frame;
          if (frame?.refSize && frame.meterByPx > 0) {
            try {
              await reflowOpeningsForHost({
                movedPointIds: result.movedPointIds,
                projectId,
                imageSize: frame.refSize,
                meterByPx: frame.meterByPx,
              });
            } catch (e) {
              console.error("[openings] reflow failed", e);
            }
          }
        }
      }
      return result;
    },
    [dispatch, store]
  );

  const applyLiveJob = useCallback(
    async (job, { manual = false } = {}) => {
      const jobId = job?.jobId;
      // An explicit recovery can retry a claim that previously failed before
      // any import. The relay still atomically arbitrates concurrent tabs.
      if (
        manual &&
        jobId &&
        (job.status === "proposed" ||
          (job.status === "rejected" && job.error === "expired"))
      ) {
        attemptedRef.current.delete(jobId);
      }
      if (!jobId) return;
      const trace = (phase, details = {}) =>
        drawingDiagnostics.record(jobId, phase, {
          manual,
          visibility:
            typeof document === "undefined" ? null : document.visibilityState,
          online: typeof navigator === "undefined" ? null : navigator.onLine,
          ...details,
        });
      if (attemptedRef.current.has(jobId)) {
        trace("skipped_already_attempted");
        return;
      }
      // Only a visible tab draws (a hidden one would draw off-screen and
      // steal the job from the tab the user is looking at).
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        trace("skipped_hidden_tab");
        return;
      }
      const activeState = store.getState();
      if (
        !activeState.projects.selectedProjectId ||
        !activeState.scopes.selectedScopeId
      ) {
        trace("skipped_missing_context");
        return;
      }
      attemptedRef.current.add(jobId);

      // A committed batch with a lost acknowledgement is safe to acknowledge
      // again. Never re-execute an applying job without its local receipt.
      trace("checking_local_receipt");
      const receipt = await db.annotationBatchReceipts.get(jobId);
      if (job.status === "applying" && !receipt) {
        trace("skipped_applying_without_receipt");
        attemptedRef.current.delete(jobId);
        return;
      }

      // Claim first: the loser (another tab) or an expired job stops here.
      let claimed;
      try {
        trace("claim_started");
        claimed = receipt ? job : await claimJob(jobId, { manual });
        trace("claim_succeeded", { status: claimed.status });
        dispatch(upsertAssistantRelayJobs([claimed]));
      } catch (e) {
        trace("claim_failed", {
          code: e?.code ?? "UNKNOWN",
          httpStatus: e?.status,
        });
        console.log("[assistantRelay] live claim skipped", jobId, e?.code);
        return;
      }

      let committedBatch = false;
      try {
        trace("payload_fetch_started");
        const full = await fetchJob(jobId);
        trace("application_started");
        if (!full?.payload) throw liveError("INVALID_PAYLOAD");
        const result = full.payload.annotationBatch
          ? await applyBatch(full)
          : full.mode === "live_undo"
            ? await applyUndo(full)
            : await applyDraw(full);
        committedBatch = Boolean(full.payload.annotationBatch);
        trace("application_finished");
        const { replayed: _replayed, ...ackResult } = result;
        const acked = await ackJob(jobId, {
          status: "imported",
          result: ackResult,
        });
        trace("ack_succeeded", { status: acked.status });
        dispatch(upsertAssistantRelayJobs([acked]));
        if (result.batchKind === "query") return;
        const message = result.batchKind
          ? `ChatGPT : ${result.updatedCount} annotation(s) ${result.batchKind === "undo" ? "restaurée(s)" : "modifiée(s)"}.`
          : full.mode === "live_undo"
            ? `ChatGPT : ${result.deletedAnnotationIds.length} annotation(s) annulée(s).${result.deletedListingIds.length ? " Liste supprimée." : ""}${result.deletedBaseMapIds?.length ? ` ${result.deletedBaseMapIds.length} fond(s) de détail supprimé(s).` : ""}`
            : result.createdListingId
              ? `ChatGPT : liste « ${result.listingName} » créée (${result.templateIds.length} template(s)).`
              : result.armed
                ? "ChatGPT : cliquez sur le plan pour placer le dessin."
                : result.createdBaseMapIds && !result.annotationIds.length
                  ? `ChatGPT : ${result.createdBaseMapIds.length} fond(s) de détail créé(s).`
                  : `ChatGPT : ${result.annotationIds.length} annotation(s), ${result.templateIds.length} template(s)${result.createdBaseMapIds?.length ? `, ${result.createdBaseMapIds.length} fond(s) de détail` : ""}.`;
        dispatch(setToaster({ message, severity: "success" }));
      } catch (e) {
        trace("application_or_ack_failed", {
          code: e?.code ?? "UNKNOWN",
          httpStatus: e?.status,
        });
        console.log("[assistantRelay] live job failed", jobId, e);
        if (committedBatch) {
          attemptedRef.current.delete(jobId);
          dispatch(
            setToaster({
              message:
                "Lot appliqué localement. Accusé de réception en attente ; ne relancez pas la modification.",
              severity: "warning",
            })
          );
          return;
        }
        const message = e?.code
          ? describeRelayError(e)
          : (e?.message ?? "Commande impossible.");
        try {
          const failed = await ackJob(jobId, {
            status: "failed",
            error: String(e?.message ?? e?.code ?? message).slice(0, 2000),
          });
          dispatch(upsertAssistantRelayJobs([failed]));
        } catch (ackError) {
          console.log("[assistantRelay] live ack failed", ackError);
        }
        dispatch(
          setToaster({
            message: `ChatGPT : ${message}`,
            isError: true,
            severity: "error",
          })
        );
      }
    },
    [dispatch, store, applyDraw, applyUndo, applyBatch]
  );

  return { applyLiveJob };
}
