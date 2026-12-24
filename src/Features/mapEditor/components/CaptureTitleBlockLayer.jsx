import { useSelector } from "react-redux";

import { selectCaptureHostViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import useMainBaseMap from "../hooks/useMainBaseMap";
import useCaptureAspectRatio from "../hooks/useCaptureAspectRatio";
import useCapturePageFormat from "../hooks/useCapturePageFormat";
import useCaptureFrameImageRect from "../hooks/useCaptureFrameImageRect";
import { useActiveDrawnTitleBlock } from "Features/drawnTitleBlocks/hooks/useDrawnTitleBlocks";

import CaptureTitleBlockOverlay from "./CaptureTitleBlockOverlay";
import CaptureDrawnTitleBlockOverlay from "Features/drawnTitleBlocks/components/CaptureDrawnTitleBlockOverlay";

import getCaptureScaleLabel from "../utils/getCaptureScaleLabel";
import { getPdfPageSize } from "../utils/captureMapAsPng";

// Title block of the capture frame: the drawn title block active for the
// exported sheet (format + orientation, Features/drawnTitleBlocks) when
// there is one of the frame ratio, else the manifest cartouche
// (CaptureTitleBlockOverlay).
export default function CaptureTitleBlockLayer({ rect }) {
  // data

  const hostViewerKey = useSelector(selectCaptureHostViewerKey);
  const captureTitleText = useSelector((s) => s.mapEditor.captureTitleText);
  const aspectRatio = useCaptureAspectRatio();
  const { format, orientation } = useCapturePageFormat();
  const baseMap = useMainBaseMap();
  const frameImageRect = useCaptureFrameImageRect(hostViewerKey);

  // helpers

  const { pageWidth, pageHeight } = getPdfPageSize(aspectRatio, format);
  const pageDims = { width: pageWidth, height: pageHeight };

  const drawnTitleBlock = useActiveDrawnTitleBlock({
    format,
    orientation,
    pageDims,
  });

  // render

  if (!drawnTitleBlock) return <CaptureTitleBlockOverlay rect={rect} />;

  const printZone = baseMap?.getPrintZone?.() ?? null;
  const bindings = {
    pageTitle: captureTitleText || "",
    pageNumber: "",
    format: format || "",
    scale: getCaptureScaleLabel({ frameImageRect, printZone }),
  };

  return (
    <CaptureDrawnTitleBlockOverlay
      rect={rect}
      titleBlock={drawnTitleBlock}
      pageDims={pageDims}
      bindings={bindings}
    />
  );
}
