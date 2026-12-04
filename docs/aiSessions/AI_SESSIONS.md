# AI sessions ("Détection auto")

An **AI session** is a run of the relay's model (`reperage-mcp`) launched from
the PWA on a listing. Today there is one kind: `AUTO_DETECTION`, the automatic
detection of a listing's annotation templates on the displayed base map.

## User flow

1. Listing `...` menu (`MenuMoreActionsActiveListing`) → **Détection auto**
   (drawing lists only, writable scope).
2. `DialogAutoDetection`, header toggle **Mode auto** (default) / **Prompt
   IA**. Prompt IA shows the relay-less `PromptIaFlow` (zip for an external
   chat, then import of its result); it is the only mode offered when the
   relay is not configured. Mode auto: session name (default `Repérage auto <listing>`),
   model (relay level), extra guidance (text + PDF / images), the listing's
   templates with a checkbox (checked by default when visible in the popper),
   and a switch to detect **other object types** (the AI creates the missing
   templates in the listing's `IA` group from a description).
3. Launching closes the dialog. The session runs in the background; the
   listing card shows a band **x sessions IA en cours** whose `...` opens the
   session in the **IA** right-panel tool (`PanelAi`).
4. `PanelAi` lists the sessions of the scope (status, model, tokens, cost,
   launcher) and shows the detail of one: trace + live conversation, stop
   button, follow-up message.

## Architecture

```
DialogAutoDetection ─ useLaunchAiSession
   ├─ chat slice: new session (resetConversation), name locked, level set
   ├─ db.aiSessions.add({ status: "RUNNING", … })
   └─ aiSessionsSlice.addRunner
AiSessionsRuntime (mounted in SectionViewer, renders nothing)
   └─ per runner: ChatSessionProvider ▸ AiSessionRunner
        └─ useSendChatTurn({ listingId, templateIds, attachmentsOnAutoDetect })
             → POST /bridge/chat/turns (autoDetect) → relay live jobs
             → annotations drawn by AssistantRelayRuntime
        └─ finalizeAiSessionService → db.aiSessions.update (one per turn)
```

- The **conversation** is a regular session of `chatSlice` (messages, usage,
  cost summed from the relay's `done` events). It lives in memory only.
- The **runner** (`AiSessionRunner`) is the single owner of `useSendChatTurn`
  for its session, so the turn survives the dialog and a closed panel. The
  panel never sends itself: it dispatches `requestTurn` / `requestStop`.
- `useSendChatTurn` options: `listingId` targets a listing instead of the
  selected one, `templateIds` replaces the "visible templates" rule,
  `attachmentsOnAutoDetect` sends the conversation's PDFs with the detection.
- The relay must be enabled (`features.assistantRelay.enabled`) and the tool
  `IA` listed in `features.tools` of the org config.

## Trace: `db.aiSessions` (v49)

One row per session, synced with the scope (Krto zip, project export):

| Field                                                      | Content                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| `projectId`, `scopeId`, `listingId`, `baseMapId` (+ names) | where it ran                                                              |
| `name`, `kind`, `status`, `error`                          | `RUNNING` / `DONE` / `FAILED` / `STOPPED`                                 |
| `level`, `models`                                          | level picked at launch, models actually used                              |
| `request`                                                  | guidance, checked `templateIds`, autonomous mode, file names              |
| `usage`                                                    | turns, calls, input / cached / output / reasoning tokens                  |
| `cost`                                                     | `{ micros, currency: "EUR", complete }`, priced by the relay              |
| `detectedTemplates`                                        | `[{ listingId, listingName, annotationTemplateId, label, count, isNew }]` |
| `createdBy`                                                | `{ idMaster, trigram }` of the launcher                                   |
| `budgetSessionId`, `startedAt`, `endedAt`                  | relay session id, ISO dates                                               |

`detectedTemplates` counts the annotations carrying a `relayJobId` created on
the session's listing + base map since `startedAt`
(`utils/computeDetectedTemplates.js`).

A `RUNNING` row without a live runner on the device (reload, session of
another user) is **displayed** as "Interrompue" (`resolveAiSessionStatus`);
nothing is written for that.

## Surviving a reload: detached relay turns

Every turn of an AI session is sent with `detached: true` (relay:
`docs/DETACHED_TURNS.md`): the relay keeps it running when the PWA goes away,
journals its events, and waits for the PWA when it needs it (drawings to
apply, plan picture or PDF to upload).

- The `session` event carries the `turnId`, saved on the row as
  `relayTurnId` (`AiSessionRunner`, `onTurn`).
- While the page is open, `useSendChatTurn` re-opens the stream after the last
  event received whenever it drops (`streamChatTurnEvents`, `after=<seq>`).
- At load, `useResumeAiSessions` looks for the `RUNNING` rows of the scope
  launched by the current user, asks the relay for their turn and creates a
  runner in `attach` mode: the journal is replayed from the start (the
  conversation is rebuilt), then the turn is followed to its end. Queued
  drawings are applied by `AssistantRelayRuntime` as usual.
- Replayed events are displayed, never acted upon: only what the turn is
  waiting for at attach time (`waitingFor`) triggers a plan upload.
- What the row already counted (turns finished before the reload) is kept:
  the runner's `offset` is added by `finalizeAiSessionService`.
- The same path serves a **remount without reload**: the app tree is remounted
  when the network status flips (`MainApp`, `key` on the Clerk provider) while
  the Redux store, hence the runners, survives. A runner unmounted in the
  middle of a turn removes itself from the slice and leaves the row `RUNNING`
  (no finalize); `useResumeAiSessions` then re-attaches as after a reload.
  A runner remounted while idle keeps `runner.started` and never sends the
  first turn again.
- Between the two, the row is displayed as "Reprise…" (`RESUMING`,
  `resolveAiSessionStatus` with `canResume`): launcher's device, `relayTurnId`
  known, turn not reported lost (`lostAiSessionIds`).
- Replayed steps are timed with the relay's emission time (SSE field `at:`),
  not with the moment of the replay; the turn's total duration starts at its
  first journal event. A relay that does not send `at:` falls back to the
  local clock.
- "Stop" calls `POST /chat/turns/:id/cancel`; closing the page no longer
  stops anything.
- A relay older than detached turns refuses the field (400): the turn is sent
  again without it and behaves as before.

When the relay no longer knows the turn (404: it restarted), the row shows as
"Interrompue" and its launcher can **relaunch** it from the panel
(`useRelaunchAiSession`): same request, same row, the annotations already
drawn go along as context.

## Limits

- A relay restart loses the running turns (the relay keeps them in memory);
  the session must then be relaunched.
- Re-attachment needs the same user, project and scope (the relay's workspace
  in JWT mode), and the session's base map displayed to upload the plan.
- The model is a relay level (OpenAI on the relay side), not a raw model id.
- The cost is the relay's display price; `complete: false` means a floor.
