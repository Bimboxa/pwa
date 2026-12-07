import useHostPartsSync from "Features/hostParts/hooks/useHostPartsSync";

// Mount point of the painted parts ↔ host annotation sync — a component of
// its own so the live query never re-renders the layout.
export default function HostPartsSync() {
  useHostPartsSync();

  // render

  return null;
}
