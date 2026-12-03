import testIsGlb from "./testIsGlb";
import testIsObj from "./testIsObj";

// Readable during dragover: only `types` and the items' kind / type are
// exposed, never the file name. A .obj / .glb usually reports an empty MIME
// type, so any dragged file that is not an image (handled by the image drop)
// is a candidate; the extension is checked at drop time (getModelFilesFromDataTransfer).
export default function dataTransferMayHoldModelFile(dataTransfer) {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types ?? []);
  if (!types.includes("Files")) return false;
  const fileItems = Array.from(dataTransfer.items ?? []).filter(
    (item) => item.kind === "file"
  );
  // some browsers expose no item during dragover: keep the candidate
  if (fileItems.length === 0) return true;
  return fileItems.some((item) => !item.type?.startsWith("image/"));
}

// Must run synchronously inside the drop event (the payload is cleared once
// the handler returns). → { files: the .obj / .glb Files, rejectedCount }.
export function getModelFilesFromDataTransfer(dataTransfer) {
  const all = Array.from(dataTransfer?.files ?? []);
  const files = all.filter((file) => testIsObj(file) || testIsGlb(file));
  return { files, rejectedCount: all.length - files.length };
}
