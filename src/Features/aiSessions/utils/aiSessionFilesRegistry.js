// Files joined in the launch dialog, waiting for the runner of their session
// (File objects never go through Redux). Keyed by aiSessionId.
const filesBySessionId = new Map();

export function setAiSessionFiles(aiSessionId, files) {
  if (files?.length) filesBySessionId.set(aiSessionId, [...files]);
}

export function getAiSessionFiles(aiSessionId) {
  return filesBySessionId.get(aiSessionId) ?? [];
}

export function clearAiSessionFiles(aiSessionId) {
  filesBySessionId.delete(aiSessionId);
}
