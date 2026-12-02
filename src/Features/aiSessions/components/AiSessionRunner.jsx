import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import { setSending } from "Features/chat/chatSlice";
import {
  consumeTurn,
  removeRunner,
  setRunnerRunning,
  setRunnerStarted,
} from "../aiSessionsSlice";

import db from "App/db/db";

import useSendChatTurn from "Features/chat/hooks/useSendChatTurn";
import useChatAttachments from "Features/chat/hooks/useChatAttachments";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import prepareChatImage, {
  isChatImageFile,
  MAX_CHAT_IMAGES,
} from "Features/chat/utils/prepareChatImage";

import finalizeAiSessionService from "../services/finalizeAiSessionService";
import {
  clearAiSessionFiles,
  getAiSessionFiles,
} from "../utils/aiSessionFilesRegistry";

// Headless owner of ONE AI session's turns (mounted by AiSessionsRuntime
// inside the session's ChatSessionProvider, so `state.chat` is this session):
//   - joins the launch dialog's files (PDFs → relay, images → first message);
//   - sends the detection turn once the data it is built from is loaded —
//     as a DETACHED turn: the relay keeps it running if this page goes away,
//     and its id is saved on the trace row (`relayTurnId`);
//   - or, after a reload (`runner.attach`), re-attaches to that turn and
//     replays what the page missed;
//   - then sends the follow-up messages typed in the session detail;
//   - closes the trace row (db.aiSessions) after every turn.
//
// The store outlives this component (the app tree remounts when the network
// status flips): a remounted runner never sends the first turn again
// (`runner.started`), and a runner unmounted in the middle of a turn hands
// the session over to useResumeAiSessions (the runner is removed, the row
// stays RUNNING, the detached turn is re-attached).
export default function AiSessionRunner({ runner }) {
  const { chatSessionId, aiSessionId } = runner;

  // data

  const dispatch = useDispatch();
  const store = useStore();
  const mainBaseMap = useMainBaseMap();
  const { sendChatTurn, stopChatTurn, ready } = useSendChatTurn({
    listingId: runner.listingId,
    templateIds: runner.templateIds,
    attachmentsOnAutoDetect: true,
  });
  const { attachPdf } = useChatAttachments();
  const uploading = useSelector((s) =>
    s.chat.attachments.some((a) => a.status === "uploading")
  );

  // state

  // FILES → READY (first turn may go) → STARTED
  const [phase, setPhase] = useState(runner.started ? "STARTED" : "FILES");
  const imagesRef = useRef([]);
  const filesStarted = useRef(Boolean(runner.started));
  const busyRef = useRef(false);
  const stoppedRef = useRef(false);
  const unmountedRef = useRef(false);
  const sendRef = useRef(sendChatTurn);
  sendRef.current = sendChatTurn;

  // helpers

  // Every turn is detached; its relay id goes to the trace row so the next
  // page load can find it again.
  const detachedOptions = {
    detached: true,
    onTurn: (turnId) => {
      db.aiSessions
        .update(aiSessionId, { relayTurnId: turnId })
        .catch(() => {});
    },
  };

  async function runTurn(text, options) {
    if (busyRef.current) return;
    busyRef.current = true;
    stoppedRef.current = false;
    dispatch(setRunnerRunning({ chatSessionId, running: true }));
    dispatch(setSending(true));
    let result = { ok: false };
    let thrown = null;
    try {
      result = await sendRef.current(text, {
        ...detachedOptions,
        ...options,
      });
    } catch (e) {
      thrown = e;
    }
    dispatch(setSending(false));
    // Unmounted mid-turn: the turn is not over, the row stays RUNNING.
    if (unmountedRef.current) return;
    try {
      const chatSession = store.getState().chat;
      const lastMessage = chatSession.messages[chatSession.messages.length - 1];
      const error = thrown?.message ?? lastMessage?.error ?? null;
      await finalizeAiSessionService({
        aiSessionId,
        chatSession,
        status: stoppedRef.current
          ? "STOPPED"
          : error || !result?.ok
            ? "FAILED"
            : "DONE",
        error: stoppedRef.current ? null : error,
        offset: runner.offset ?? null,
      });
    } catch (e) {
      console.error("[aiSessions] finalize failed", e);
    } finally {
      busyRef.current = false;
      dispatch(setRunnerRunning({ chatSessionId, running: false }));
    }
  }

  // effect - unmounted in the middle of a turn: hand the session over

  useEffect(
    () => () => {
      if (!busyRef.current || stoppedRef.current) return;
      unmountedRef.current = true;
      dispatch(removeRunner(chatSessionId));
    },
    []
  );

  // effect - join the files of the launch dialog (once)

  useEffect(() => {
    if (filesStarted.current) return;
    filesStarted.current = true;
    (async () => {
      const files = getAiSessionFiles(aiSessionId);
      for (const file of files) {
        try {
          if (isChatImageFile(file)) {
            if (imagesRef.current.length < MAX_CHAT_IMAGES)
              imagesRef.current.push(await prepareChatImage(file));
          } else {
            await attachPdf(file);
          }
        } catch (e) {
          console.warn("[aiSessions] file skipped", file?.name, e);
        }
      }
      clearAiSessionFiles(aiSessionId);
      setPhase("READY");
    })();
  }, []);

  // effect - first turn: the detection

  useEffect(() => {
    if (phase !== "READY" || uploading || !ready) return;
    if (runner.attach) {
      // The turn already runs on the relay: follow it.
      setPhase("STARTED");
      dispatch(setRunnerStarted(chatSessionId));
      runTurn(runner.message, { attach: runner.attach });
      return;
    }
    // The detection reads the base map it was launched on.
    if (mainBaseMap?.id !== runner.baseMapId) return;
    setPhase("STARTED");
    dispatch(setRunnerStarted(chatSessionId));
    runTurn(runner.message, {
      autoDetect: runner.autoDetect,
      images: imagesRef.current,
    });
  }, [phase, uploading, ready, mainBaseMap?.id]);

  // effect - follow-up messages

  const pendingTurn = runner.pendingTurn;
  useEffect(() => {
    if (!pendingTurn || phase !== "STARTED" || busyRef.current) return;
    dispatch(consumeTurn(chatSessionId));
    db.aiSessions
      .update(aiSessionId, { status: "RUNNING", endedAt: null })
      .catch(() => {});
    runTurn(pendingTurn.text);
  }, [pendingTurn?.id, phase]);

  // effect - stop request

  useEffect(() => {
    if (!runner.stopRequestId || !busyRef.current) return;
    stoppedRef.current = true;
    stopChatTurn();
  }, [runner.stopRequestId]);

  return null;
}
