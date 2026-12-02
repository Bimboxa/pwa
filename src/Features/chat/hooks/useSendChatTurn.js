import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { v4 as uuidv4 } from "uuid";
import useCaptureSessionContext from "./useCaptureSessionContext";

import {
  addMessage,
  appendMessageAction,
  appendMessageContent,
  markAttachmentsSent,
  setConversation,
  addTurnUsage,
  setIsThinking,
  updateMessageById,
} from "../chatSlice";

import { groupDetectionDebug } from "../utils/groupDetectionDebug";
import getUserTrigram from "Features/auth/utils/getUserTrigram";
import getUserIdMaster from "Features/auth/utils/getUserIdMaster";
import {
  detectionArchiveKey,
  saveDetectionDebug,
} from "../services/detectionDebugStore";
import { createLlmTrace, advanceLlmTrace } from "../utils/chatTrace";
import { updateChatTimeline } from "../utils/chatTimeline";
import { updateChatProgress } from "../utils/chatProgress";
import { chatPlanSource } from "../utils/chatPlanSource";
import { buildTurnAttachments } from "../utils/chatAttachments";
import resolveAiTaskSource from "Features/aiTasks/services/resolveAiTaskSource";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useSelectedListing from "Features/listings/hooks/useSelectedListing";
import useListingById from "Features/listings/hooks/useListingById";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import {
  buildExistingAnnotations,
  getVisibleListingTemplates,
} from "../utils/buildAutoDetectionContext";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";
import buildBaseMapSnapshotImage from "Features/assistantRelay/services/buildBaseMapSnapshotImage";
import { buildBaseMapContext } from "Features/assistantRelay/services/publishBaseMapSnapshotService";
import {
  cancelChatTurn,
  describeRelayError,
  streamChatTurn,
  streamChatTurnEvents,
  uploadSnapshotImage,
  attachSnapshotPdf,
} from "Features/assistantRelay/services/assistantRelayClient";

// A message typed in the chat (no PDF attached) = one conversational turn on
// the relay. The displayed base map goes along as CONTEXT only (size, scale,
// listing, templates): "dessine un carré de 2 m" never moves a picture. When
// the model decides it must look at the plan, the relay says `need_image` and
// the picture is uploaded then — once per image version.
//
// Options (AI sessions, Features/aiSessions): a turn may TARGET a listing
// instead of following the selected one — `listingId` — and restrict the
// detection to a pick of its templates — `templateIds` (replaces the "visible
// templates" rule). `attachmentsOnAutoDetect` also sends the PDFs attached to
// the conversation with a detection turn (the launch dialog's extra files).
export default function useSendChatTurn({
  listingId: targetListingId = null,
  templateIds: targetTemplateIds = null,
  attachmentsOnAutoDetect = false,
} = {}) {
  const dispatch = useDispatch();
  const captureContext = useCaptureSessionContext();
  const config = useAssistantRelayConfig();
  const mainBaseMap = useMainBaseMap();
  const { value: project } = useSelectedProject();
  const { value: scope } = useSelectedScope();
  const { value: selectedListing } = useSelectedListing();
  const targetListing = useListingById(targetListingId);
  const listing = targetListingId
    ? targetListing?.id
      ? targetListing
      : null
    : selectedListing;
  const templates = useAnnotationTemplates();
  const annotations = useAnnotationsV2({
    caller: "useSendChatTurn",
    enabled: Boolean(mainBaseMap?.id && listing?.id),
    filterByMainBaseMap: true,
    filterBySelectedListing: !targetListingId,
    ...(targetListingId ? { filterByListingId: targetListingId } : {}),
    filterBySelectedScope: true,
  });

  const userProfile = useSelector((s) => s.auth.userProfile);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const conversation = useSelector((s) => s.chat.conversation);
  const pdfAttachments = useSelector((s) => s.chat.attachments);
  const levels = useSelector((s) => s.chat.reasoningLevels);
  const levelId = useSelector((s) => s.chat.reasoningLevelId);
  const selectedTemplateId = useSelector(
    (s) => s.mapEditor.selectedAnnotationTemplateId
  );
  const busy = useRef(false);

  // "Nouvelle session" while a turn is streaming: stop listening to it and
  // keep it out of the new session.
  const sessionId = useSelector((s) => s.chat.sessionId);
  const sessionRef = useRef(sessionId);
  const abortRef = useRef(null);
  const stopRef = useRef(null);
  const [pausedTurn, setPausedTurn] = useState(null);
  const stopChatTurn = useCallback(() => stopRef.current?.(), []);
  useEffect(() => {
    sessionRef.current = sessionId;
    abortRef.current?.abort();
    abortRef.current = null;
    stopRef.current = null;
    setPausedTurn(null);
  }, [sessionId]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const sendChatTurn = useCallback(
    // images: pictures attached to the message (prepareChatImage).
    // detached: the relay keeps the turn running without this page; the
    //   stream is re-attached when it drops (onTurn(turnId) says which turn).
    // attach: { turnId, lastSeq, waitingFor, waitingSnapshotId } — follow a
    //   detached turn that is already running (page reloaded): its events are
    //   replayed from the start, `text` is the message it was started with.
    async (
      text,
      {
        images = [],
        autoDetect = false,
        interruptedTurn,
        detached = false,
        attach = null,
        onTurn,
      } = {}
    ) => {
      const message = (text ?? "").trim();
      if (!message || busy.current) return { ok: false };
      const session = captureContext();
      let llmTrace = conversation.llmTrace ?? createLlmTrace();
      dispatch(setConversation({ llmTrace }));
      busy.current = true;
      setPausedTurn(null);
      const turnSession = sessionRef.current;
      const isStale = () => sessionRef.current !== turnSession;
      const controller = new AbortController();
      abortRef.current = controller;
      const messageId = uuidv4();
      let assistantText = "";
      let reasoningSummary = "";
      let timeline;
      const actions = new Map();
      const debugRecords = new Map();
      const archiveKey = detectionArchiveKey(
        getUserIdMaster(userProfile),
        projectId,
        mainBaseMap?.id
      );
      let debugSaves = Promise.resolve();
      let latestDebug = null;
      const publishDebug = (status = "in_progress") => {
        if (!debugRecords.size) return;
        latestDebug = {
          ...groupDetectionDebug([...debugRecords.values()])[0],
          status,
          updatedAt: Date.now(),
        };
        const record = latestDebug;
        if (!isStale())
          dispatch(
            updateMessageById({
              id: messageId,
              changes: { detectionDebug: [record] },
            })
          );
        debugSaves = debugSaves
          .then(() => saveDetectionDebug(record))
          .catch((error) => {
            latestDebug = {
              ...latestDebug,
              saveError: error?.message ?? "Stockage indisponible",
            };
            if (!isStale())
              dispatch(
                updateMessageById({
                  id: messageId,
                  changes: { detectionDebug: [latestDebug] },
                })
              );
          });
      };

      dispatch(
        addMessage({
          id: uuidv4(),
          role: "user",
          content: message,
          // Only the small previews stay in the conversation.
          ...(images.length
            ? {
                images: images.map(({ name, thumbUrl }) => ({
                  name,
                  thumbUrl,
                })),
              }
            : {}),
        })
      );
      dispatch(setIsThinking(true));
      let started = false;
      const ensureBubble = () => {
        if (started || isStale()) return;
        started = true;
        dispatch(setIsThinking(false));
        dispatch(
          addMessage({
            id: messageId,
            role: "assistant",
            type: "assistant",
            content: "",
            actions: [],
          })
        );
      };
      // Time of the journal event being replayed (attach mode): its steps
      // are timed by the relay's clock, not by the moment of the replay.
      let replayTime = null;
      const recordTimeline = (event) => {
        if (isStale()) return;
        const next = updateChatTimeline(
          timeline,
          event,
          replayTime ?? Date.now(),
          message
        );
        if (next === timeline) return;
        timeline = next;
        ensureBubble();
        dispatch(updateMessageById({ id: messageId, changes: { timeline } }));
      };
      const setError = (error) => {
        recordTimeline({ type: "error" });
        if (isStale() || controller.signal.aborted) return;
        ensureBubble();
        dispatch(updateMessageById({ id: messageId, changes: { error } }));
      };

      let serverTimelineStarted = false;
      let progress = { startedAt: Date.now(), stage: "preparing" };
      const reportProgress = (event, fromServer = false) => {
        if (isStale() || controller.signal.aborted) return;
        ensureBubble();
        if (!serverTimelineStarted || fromServer)
          recordTimeline({
            ...(typeof event === "string" ? { stage: event } : event),
            type: "progress",
          });
        progress = updateChatProgress(
          progress,
          typeof event === "string" ? { stage: event } : event
        );
        dispatch(
          updateMessageById({
            id: messageId,
            changes: { progress, planStatus: progress.planStatus },
          })
        );
      };
      reportProgress("preparing");

      // Detached turn being followed, and how far.
      let turnId = attach?.turnId ?? null;
      let lastSeq = 0;
      let turnEnded = false;
      // Events up to this rank happened before this page (re)attached: they
      // are shown, never acted upon (plan uploads).
      const replayedUntil = attach?.lastSeq ?? 0;

      const stop = () => {
        if (controller.signal.aborted || isStale()) return;
        // Closing the stream does not stop a detached turn.
        if (turnId) cancelChatTurn(turnId).catch(() => {});
        controller.abort();
        ensureBubble();
        dispatch(setIsThinking(false));
        dispatch(
          updateMessageById({
            id: messageId,
            changes: { stopped: true, progress: null },
          })
        );
        setPausedTurn({
          baseMapId: mainBaseMap?.id,
          listingId: listing?.id,
          options: {
            images,
            autoDetect,
            interruptedTurn: {
              request: interruptedTurn?.request ?? message,
              assistantText: [interruptedTurn?.assistantText, assistantText]
                .filter(Boolean)
                .join("\n")
                .slice(-64000),
              actions: [
                ...(interruptedTurn?.actions ?? []),
                ...actions.values(),
              ],
            },
          },
        });
      };
      stopRef.current = stop;

      try {
        const visibleTemplates = targetTemplateIds
          ? (templates ?? []).filter(
              (t) =>
                listing?.id &&
                t.listingId === listing.id &&
                !t.deletedAt &&
                targetTemplateIds.includes(t.id)
            )
          : getVisibleListingTemplates(templates, listing?.id);
        if (
          autoDetect &&
          (!mainBaseMap?.id ||
            !listing?.id ||
            ((autoDetect === true || autoDetect.currentListing) &&
              !autoDetect?.repair &&
              !visibleTemplates.length))
        )
          throw new Error(
            "Sélectionnez un fond et une liste contenant des gabarits visibles."
          );
        let baseMap = null;
        if (mainBaseMap?.id) {
          baseMap = buildBaseMapContext({
            baseMap: mainBaseMap,
            projectId,
            scopeId,
            listingId: listing?.id,
            templates: autoDetect ? visibleTemplates : templates,
            config,
          });
        }

        if (autoDetect && !baseMap?.meterByPx)
          throw new Error(
            "Calibrez le fond de plan avant de lancer le repérage automatique."
          );

        // Metadata only; source bytes are resolved after a server request.
        const planSource = chatPlanSource(mainBaseMap);
        const planPdf = planSource.planPdf;
        if (baseMap && planSource.sourceFrame)
          baseMap.sourceFrame = planSource.sourceFrame;
        if (controller.signal.aborted || isStale()) return { ok: false };

        // The model asked to see the plan and the relay does not have this
        // picture yet.
        const sendImage = async (snapshotId) => {
          try {
            reportProgress("preparing_image");
            const image = await buildBaseMapSnapshotImage({
              baseMap: mainBaseMap,
              maxLongEdge: config?.maxImageLongEdge ?? 1600,
              jpegQuality: config?.jpegQuality ?? 0.8,
            });
            if (controller.signal.aborted || isStale()) return;
            reportProgress("uploading_image");
            await uploadSnapshotImage(snapshotId, image);
            reportProgress("image_ready");
          } catch (e) {
            console.log("[chat] plan picture upload failed", e);
            setError(
              `Image du plan non envoyée : ${
                e?.code ? describeRelayError(e) : e?.message
              }`
            );
          }
        };

        let pdfUpload;
        const sendPdf = (snapshotId) => {
          pdfUpload ??= (async () => {
            try {
              reportProgress("preparing_pdf");
              const source = await resolveAiTaskSource({
                baseMap: mainBaseMap,
                projectId,
                scopeId,
                listingId: listing?.id,
                config,
                onProgress: reportProgress,
              });
              if (controller.signal.aborted || isStale()) return;
              await attachSnapshotPdf(snapshotId, {
                pdfId: source.pdfId,
                imageKey: baseMap.imageKey,
              });
            } catch (error) {
              if (controller.signal.aborted || isStale()) return;
              setError(
                `PDF source indisponible : ${error?.message ?? "erreur de chargement"}`
              );
              controller.abort();
            }
          })();
          return pdfUpload;
        };

        reportProgress("connecting");
        serverTimelineStarted = true;
        const request = (isDetached) => ({
          ...(isDetached ? { detached: true } : {}),
          message,
          autoDetect,
          planKind: planSource.planKind,
          ...(planPdf ? { planPdf } : {}),
          sessionId: session.budgetSessionId,
          llmTrace,
          nextTimelineStep: timeline?.nextStepNumber ?? 1,
          ...(session.sessionName ? { sessionName: session.sessionName } : {}),
          // The turn starts on the relay's fast level; the level picked in
          // the chat takes over when the plan must be looked at.
          ...(levelId && levels.some((l) => l.id === levelId)
            ? { level: levelId }
            : {}),
          previousResponseId: conversation.previousResponseId,
          ...(baseMap ? { baseMap } : {}),
          ...(images.length
            ? {
                images: images.map(({ mime, base64, name }) => ({
                  mime,
                  base64,
                  name: name ?? null,
                })),
              }
            : {}),
          // PDFs attached to the conversation (carnet de détails): sent with
          // every ordinary turn. A detection only reads the plan.
          ...(autoDetect && !attachmentsOnAutoDetect
            ? {}
            : buildTurnAttachments(
                pdfAttachments,
                conversation.attachmentsSent
              )),
          // Let the model request the plan PDF or image only when needed.
          allowImage: true,
          imageKeyInConversation: conversation.imageKey,
          context: {
            userTrigram: getUserTrigram(userProfile)?.slice(0, 512) ?? null,
            projectName:
              project?.id === projectId
                ? (project.name?.slice(0, 512) ?? null)
                : null,
            scopeName:
              scope?.id === scopeId
                ? (scope.name?.slice(0, 512) ?? null)
                : null,
            ...(interruptedTurn ? { interruptedTurn } : {}),
            listingName: listing?.name ?? null,
            selectedTemplateId: autoDetect
              ? null
              : (selectedTemplateId ?? null),
            templateGuides: visibleTemplates.map((t) => ({
              id: t.id,
              description:
                typeof t.description === "string" ? t.description : "",
            })),
            existingAnnotations: buildExistingAnnotations(
              annotations,
              listing?.id,
              mainBaseMap?.id,
              baseMap?.meterByPx
            ),
          },
        });
        const handlers = {
          signal: controller.signal,
          onEvent: (event, seq, at) => {
            if (isStale() || controller.signal.aborted) return;
            if (seq) {
              // A re-attachment never delivers an event twice.
              if (seq <= lastSeq) return;
              lastSeq = seq;
            }
            const replayed = Boolean(seq && seq <= replayedUntil);
            if (replayed && at && !replayTime)
              // The turn started then, not when this page attached to it.
              progress = { ...progress, startedAt: at };
            replayTime = replayed ? at : null;
            if (["done", "error", "cancelled"].includes(event.type))
              turnEnded = true;
            if (event.type !== "progress") recordTimeline(event);
            if (event.type === "detection_debug") {
              ensureBubble();
              const record = {
                id: `${messageId}:${event.artifact.stage}:${event.artifact.id}`,
                messageId,
                archiveKey,
                listingId: listing?.id ?? null,
                createdAt: Date.now(),
                artifact: event.artifact,
              };
              debugRecords.set(record.id, record);
              publishDebug();
            } else if (event.type === "progress") {
              reportProgress(event, true);
            } else if (event.type === "tokens") {
              llmTrace = advanceLlmTrace(llmTrace, event.usage);
              dispatch(setConversation({ llmTrace }));
              ensureBubble();
            } else if (event.type === "reasoning") {
              ensureBubble();
              reasoningSummary = (reasoningSummary + event.delta).slice(-12000);
              dispatch(
                updateMessageById({
                  id: messageId,
                  changes: { reasoningSummary },
                })
              );
            } else if (event.type === "session") {
              if (event.turnId && event.turnId !== turnId) {
                turnId = event.turnId;
                onTurn?.(turnId);
              }
              dispatch(
                setConversation({
                  budgetSessionId: event.sessionId,
                  sessionName: event.sessionName,
                })
              );
            } else if (event.type === "cancelled") {
              ensureBubble();
              dispatch(
                updateMessageById({
                  id: messageId,
                  changes: { stopped: true, progress: null },
                })
              );
            } else if (event.type === "text") {
              if (progress.stage !== "answering") reportProgress("answering");
              assistantText += event.delta;
              ensureBubble();
              dispatch(
                appendMessageContent({ id: messageId, delta: event.delta })
              );
            } else if (event.type === "tool") {
              if (
                event.phase === "started" &&
                event.name !== "request_plan_image"
              )
                reportProgress({ stage: "tools", toolName: event.name });
              actions.set(event.callId, {
                name: event.name,
                phase: event.phase,
                jobId: event.jobId ?? null,
                liveStatus: event.liveStatus ?? null,
              });
              ensureBubble();
              dispatch(
                appendMessageAction({ id: messageId, toolAction: event })
              );
            } else if (event.type === "need_pdf") {
              if (!replayed) sendPdf(event.snapshotId);
            } else if (event.type === "need_image") {
              if (!replayed) sendImage(event.snapshotId);
            } else if (event.type === "done") {
              ensureBubble();
              dispatch(
                setConversation({
                  // Null when the relay answered without any model call (a
                  // deterministic zone repair): the conversation pointer
                  // is unchanged.
                  ...(event.responseId
                    ? { previousResponseId: event.responseId }
                    : {}),
                  ...(event.imageAttached && baseMap
                    ? { imageKey: baseMap.imageKey }
                    : {}),
                })
              );
              dispatch(
                updateMessageById({
                  id: messageId,
                  changes: {
                    durationMs: event.durationMs,
                    models: event.models,
                    cost: event.cost ?? null,
                  },
                })
              );
              if (event.attachmentsSent?.length)
                dispatch(markAttachmentsSent(event.attachmentsSent));
              dispatch(
                addTurnUsage({
                  usage: event.usage,
                  cost: event.cost,
                  steps: event.steps,
                })
              );
            } else if (event.type === "error") {
              setError(event.message);
            }
          },
        };

        // Follow a detached turn until it ends: the stream is re-opened
        // after the last event received whenever it drops (network, relay
        // recycling the connection). A turn the relay no longer knows (404,
        // relay restarted) is lost.
        const followTurn = async () => {
          let failures = 0;
          while (!turnEnded && !controller.signal.aborted && !isStale()) {
            try {
              await streamChatTurnEvents(turnId, {
                after: lastSeq,
                signal: controller.signal,
                onEvent: handlers.onEvent,
              });
              failures = 0;
            } catch (e) {
              failures += 1;
              if (e?.status === 404 || failures > 30) throw e;
            }
            if (!turnEnded && !controller.signal.aborted)
              await new Promise((resolve) =>
                setTimeout(resolve, Math.min(500 + failures * 1000, 5000))
              );
          }
        };

        if (attach) {
          // The turn was waiting for this page: give it what it asked for.
          if (attach.waitingFor === "pdf" && attach.waitingSnapshotId)
            sendPdf(attach.waitingSnapshotId);
          if (attach.waitingFor === "image" && attach.waitingSnapshotId)
            sendImage(attach.waitingSnapshotId);
          await followTurn();
        } else {
          try {
            try {
              await streamChatTurn(request(detached), handlers);
            } catch (e) {
              // A relay older than detached turns refuses the field: the
              // turn then lives and dies with this page, as before.
              if (!(detached && e?.status === 400 && !lastSeq && !turnId))
                throw e;
              await streamChatTurn(request(false), handlers);
            }
          } catch (e) {
            // The stream of a detached turn dropped: the turn goes on.
            if (!turnId || controller.signal.aborted) throw e;
          }
          if (turnId) await followTurn();
        }
        return { ok: !controller.signal.aborted };
      } catch (e) {
        if (controller.signal.aborted) return { ok: false };
        console.log("[chat] turn failed", e);
        setError(e?.code ? describeRelayError(e) : e?.message);
        return { ok: false };
      } finally {
        recordTimeline({ type: "trace_end" });
        publishDebug(controller.signal.aborted ? "interrupted" : "finished");
        busy.current = false;
        if (abortRef.current === controller) abortRef.current = null;
        if (stopRef.current === stop) stopRef.current = null;
        if (!isStale()) {
          dispatch(setIsThinking(false));
          dispatch(
            updateMessageById({
              id: messageId,
              changes: {
                progress: null,
                totalDurationMs: Date.now() - progress.startedAt,
              },
            })
          );
        }
      }
    },
    [
      dispatch,
      captureContext,
      config,
      mainBaseMap,
      userProfile,
      projectId,
      scopeId,
      project,
      scope,
      listing,
      targetTemplateIds,
      attachmentsOnAutoDetect,
      templates,
      annotations,
      conversation,
      pdfAttachments,
      levels,
      levelId,
      selectedTemplateId,
    ]
  );
  const canResume = Boolean(
    pausedTurn &&
    pausedTurn.baseMapId === mainBaseMap?.id &&
    pausedTurn.listingId === listing?.id
  );
  const resumeChatTurn = useCallback(() => {
    if (!canResume) return Promise.resolve({ ok: false });
    return sendChatTurn(
      "Reprends la demande interrompue en tenant compte des résultats déjà reçus, sans répéter les actions effectuées.",
      pausedTurn.options
    );
  }, [canResume, pausedTurn, sendChatTurn]);
  // The data a detection turn is built from is loaded (AI sessions wait for
  // it before their first send; the chat panel sends on a user action).
  const ready = Boolean(mainBaseMap?.id && listing?.id && templates);
  return { sendChatTurn, stopChatTurn, resumeChatTurn, canResume, ready };
}
