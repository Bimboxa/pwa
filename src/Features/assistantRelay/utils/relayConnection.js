import getRelayIdentityHeaders from "./getRelayIdentityHeaders.js";

// App-level (device) settings override organization defaults. Credentials
// never belong in this record.
export const selectSavedChatConnection = (state) =>
  state.appConfig?.chatConnection;
export const selectRelayConnectionMode = (state) =>
  selectSavedChatConnection(state)?.mode ??
  state.appConfig?.value?.features?.chat?.connection?.mode ??
  "PWA_KEY";
// Organization default for the relay endpoint. A single build is deployed on
// every environment, so `baseUrlByHost` maps the PWA hostname to its relay
// (e.g. staging vs production); `baseUrl` is the fallback for other hosts.
export function resolveOrgRelayBaseUrl(connection, hostname) {
  const byHost = connection?.baseUrlByHost;
  const hostUrl =
    hostname && byHost && Object.hasOwn(byHost, hostname)
      ? byHost[hostname]
      : null;
  return hostUrl || connection?.baseUrl;
}

export const selectRelayBaseUrl = (state) =>
  selectSavedChatConnection(state)?.baseUrl ??
  resolveOrgRelayBaseUrl(
    state.appConfig?.value?.features?.chat?.connection,
    globalThis.location?.hostname
  ) ??
  state.appConfig?.value?.features?.assistantRelay?.relayBaseUrl ??
  "";

export function normalizeRelayBaseUrl(value) {
  const url = new URL(value.trim());
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Utilisez une URL HTTP(S), sans identifiants, paramètres ou fragment."
    );
  }
  return url.href.replace(/\/+$/, "");
}

export function selectRelayToken(state) {
  const mode = selectRelayConnectionMode(state);
  const token =
    mode === "jwt"
      ? state.auth?.jwt
      : mode === "PWA_KEY"
        ? state.assistantRelay?.token
        : null;
  return typeof token === "string" && token.trim() ? token.trim() : null;
}

export function selectRelayIdentityHeaders(state) {
  const headers = getRelayIdentityHeaders(state.auth?.userProfile);
  return selectRelayConnectionMode(state) === "jwt"
    ? {
        ...headers,
        "X-Project-Id": String(state.projects?.selectedProjectId ?? "null"),
        "X-Scope-Id": String(state.scopes?.selectedScopeId ?? "null"),
      }
    : headers;
}

// No credential in this key. A new user/project must not inherit cached jobs.
export function selectRelayContextKey(state) {
  const relay = state.appConfig?.value?.features?.assistantRelay;
  return JSON.stringify([
    selectRelayConnectionMode(state),
    selectRelayBaseUrl(state),
    relay?.workspace,
    selectRelayConnectionMode(state) === "jwt"
      ? selectRelayIdentityHeaders(state)
      : null,
  ]);
}
