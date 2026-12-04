import { useSelector } from "react-redux";

import useReferencePoints from "./useReferencePoints";

// The reference points to draw / snap on: the scope's points while the
// display preference is on, an empty list otherwise.
export default function useVisibleReferencePoints() {
  const visible = useSelector((s) => s.referencePoints.visible);
  return useReferencePoints({ enabled: visible });
}
