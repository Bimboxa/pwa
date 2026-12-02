import { createSlice } from "@reduxjs/toolkit";

// Live side of the AI sessions (Features/aiSessions). The persistent trace is
// db.aiSessions; this slice only knows the sessions RUNNING ON THIS DEVICE
// since the last reload: each one is a "runner", bound to a session of the
// chat slice (the conversation with the relay).
//
// runner: { chatSessionId, aiSessionId, listingId, baseMapId, templateIds,
//   autoDetect, message, startedAt (ISO), running,
//   started: true once the first turn was launched — a runner component that
//     remounts (the store outlives it) must not send that turn again,
//   pendingTurn: { id, text } | null, stopRequestId: number,
//   attach: { turnId, lastSeq, waitingFor, waitingSnapshotId } | null — the
//     runner follows a detached relay turn that is already running (page
//     reloaded) instead of sending a new one,
//   offset: { usage, cost, models } | null — what the trace row already
//     counts and this runner's conversation does not (earlier turns) }
const aiSessionsSlice = createSlice({
  name: "aiSessions",
  initialState: {
    runnersByChatSessionId: {},
    // Session shown in the "IA" right-panel tool (null = the list).
    selectedAiSessionId: null,
    // aiSessionId → true: RUNNING rows whose relay turn is gone (404), so
    // they will not be resumed.
    lostAiSessionIds: {},
  },
  reducers: {
    // The runner component unmounted in the middle of a turn: the detached
    // turn goes on, useResumeAiSessions re-attaches to it with a new runner.
    removeRunner(state, action) {
      delete state.runnersByChatSessionId[action.payload];
    },
    setRunnerStarted(state, action) {
      const runner = state.runnersByChatSessionId[action.payload];
      if (runner) runner.started = true;
    },
    markAiSessionLost(state, action) {
      state.lostAiSessionIds[action.payload] = true;
    },
    addRunner(state, action) {
      const runner = action.payload;
      state.runnersByChatSessionId[runner.chatSessionId] = {
        pendingTurn: null,
        stopRequestId: 0,
        attach: null,
        offset: null,
        ...runner,
        running: true,
      };
    },
    setRunnerRunning(state, action) {
      const { chatSessionId, running } = action.payload;
      const runner = state.runnersByChatSessionId[chatSessionId];
      if (runner) runner.running = Boolean(running);
    },
    // Follow-up message typed in the session detail: consumed by the runner.
    requestTurn(state, action) {
      const { chatSessionId, id, text } = action.payload;
      const runner = state.runnersByChatSessionId[chatSessionId];
      if (runner && !runner.running && !runner.pendingTurn)
        runner.pendingTurn = { id, text };
    },
    consumeTurn(state, action) {
      const runner = state.runnersByChatSessionId[action.payload];
      if (runner) runner.pendingTurn = null;
    },
    requestStop(state, action) {
      const runner = state.runnersByChatSessionId[action.payload];
      if (runner?.running) runner.stopRequestId += 1;
    },
    setSelectedAiSessionId(state, action) {
      state.selectedAiSessionId = action.payload ?? null;
    },
  },
});

export const {
  addRunner,
  removeRunner,
  setRunnerStarted,
  markAiSessionLost,
  setRunnerRunning,
  requestTurn,
  consumeTurn,
  requestStop,
  setSelectedAiSessionId,
} = aiSessionsSlice.actions;

export const selectRunners = (state) => state.aiSessions.runnersByChatSessionId;

export default aiSessionsSlice.reducer;
