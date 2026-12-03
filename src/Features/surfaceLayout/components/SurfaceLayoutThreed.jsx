import { useSelector } from "react-redux";

import { selectIsSurfaceLayoutActive } from "Features/surfaceLayout/utils/surfaceLayoutSelectors";

import SurfaceLayoutOverlayThreed from "Features/surfaceLayout/components/SurfaceLayoutOverlayThreed";
import useSurfaceLayoutPointerHandlers from "Features/surfaceLayout/hooks/useSurfaceLayoutPointerHandlers";

// « Calepinage surface » of the 3D editor (RECTANGLE template): pointer
// handling + cursor helper, mounted only while the tool is armed — its data
// is only read then, and its re-renders stay out of MainThreedEditor.
export default function SurfaceLayoutThreed() {
  // data

  const active = useSelector(selectIsSurfaceLayoutActive);

  // render

  return active ? <SurfaceLayoutActiveThreed /> : null;
}

function SurfaceLayoutActiveThreed() {
  useSurfaceLayoutPointerHandlers();

  return <SurfaceLayoutOverlayThreed />;
}
