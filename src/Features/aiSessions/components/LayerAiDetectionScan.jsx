import { useId } from "react";

import useIsAiSessionRunningOnBaseMap from "../hooks/useIsAiSessionRunningOnBaseMap";

import { Box } from "@mui/material";

const CYAN = "#00E5FF";
const BEAM_RATIO = 0.18;

// World-space SVG layer of the map editor: "the plan is being analysed"
// effect drawn over the base map image while an AI session runs on the pair
// (this base map, selected listing): a scan beam sweeping the plan from left
// to right. Display-only, hidden in captures.
export default function LayerAiDetectionScan({ baseMap, basePose }) {
  // data

  const isRunning = useIsAiSessionRunningOnBaseMap(baseMap?.id);
  const imageSize = baseMap?.getImageSize?.();
  const W = imageSize?.width;
  const H = imageSize?.height;
  const uid = useId().replace(/:/g, "");

  if (!isRunning || !W || !H || !basePose) return null;

  // helpers

  const beamW = W * BEAM_RATIO;
  const clipId = `ai-scan-clip-${uid}`;
  const beamId = `ai-scan-beam-${uid}`;

  // render

  return (
    <Box
      component="g"
      data-capture-hide
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{
        "--ai-scan-w": `${W}px`,
        "--ai-scan-beam-w": `${beamW}px`,
      }}
      sx={{
        pointerEvents: "none",
        "& .ai-scan-beam": {
          animation:
            "aiScanSweepX 3.5s cubic-bezier(0.45, 0, 0.55, 1) infinite",
        },
        "@keyframes aiScanSweepX": {
          from: {
            transform: "translateX(calc(var(--ai-scan-beam-w) * -1))",
          },
          to: { transform: "translateX(var(--ai-scan-w))" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          "& .ai-scan-beam": { animation: "none", display: "none" },
        },
      }}
    >
      <defs>
        <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
          <rect x={0} y={0} width={W} height={H} />
        </clipPath>
        <linearGradient id={beamId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={CYAN} stopOpacity="0" />
          <stop offset="1" stopColor={CYAN} stopOpacity="0.35" />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <g className="ai-scan-beam">
          <rect x={0} y={0} width={beamW} height={H} fill={`url(#${beamId})`} />
          <line
            x1={beamW}
            y1={0}
            x2={beamW}
            y2={H}
            stroke={CYAN}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </g>
    </Box>
  );
}
