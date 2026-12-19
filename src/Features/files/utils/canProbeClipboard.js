// Can the clipboard be read in the background, to know whether it holds an
// image (enabled state of a « Coller » button)?
//
// Only where the browser exposes the "clipboard-read" permission (Chromium).
// Safari — and every browser on iOS — has no such permission: EACH
// navigator.clipboard.read() pops the system « Coller » bubble next to the
// last touch, so polling the clipboard there makes that bubble appear after
// every tap. On those browsers the clipboard is read only when the user asks
// for a paste.
export default async function canProbeClipboard() {
  try {
    if (!navigator.clipboard?.read || !navigator.permissions?.query) {
      return false;
    }
    const status = await navigator.permissions.query({
      name: "clipboard-read",
    });
    return status.state !== "denied";
  } catch {
    return false;
  }
}
