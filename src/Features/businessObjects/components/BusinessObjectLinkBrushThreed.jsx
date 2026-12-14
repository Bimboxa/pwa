import { useSelector } from "react-redux";

import MeshBrushOverlayThreed from "Features/meshPaint/components/MeshBrushOverlayThreed";

import useBusinessObjectLinkBrushPointerHandlers from "../hooks/useBusinessObjectLinkBrushPointerHandlers";

import { selectLinkBrushPartType } from "../utils/linkToolSelectors";

// Link brush of the business objects in the 3D editor ("Lien par partie"):
// pointer handling + cursor helper, mounted only while the brush is armed —
// its data (links, paints) is only read then, and its re-renders stay out of
// MainThreedEditor.
export default function BusinessObjectLinkBrushThreed() {
  // data

  const active = useSelector((s) => Boolean(selectLinkBrushPartType(s)));

  // render

  return active ? <LinkBrushActiveThreed /> : null;
}

function LinkBrushActiveThreed() {
  useBusinessObjectLinkBrushPointerHandlers();

  return <MeshBrushOverlayThreed force />;
}
