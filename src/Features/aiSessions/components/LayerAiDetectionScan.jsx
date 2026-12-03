import { useId } from "react";

import useIsAiSessionRunningOnBaseMap from "../hooks/useIsAiSessionRunningOnBaseMap";

import { Box } from "@mui/material";
import { lighten, useTheme } from "@mui/material/styles";

const BEAM_RATIO = 0.18;

// World-space SVG layer of the map editor: "the plan is being analysed"
// effect drawn over the base map image while an AI session runs on the pair
// (this base map, selected listing): a scan beam sweeping the plan back and forth
// like a wiper (left to right, then right to left), in a lighter shade of
// the theme secondary colour. Display-only, hidden in captures.
export default function LayerAiDetectionScan({ baseMap, basePose }) {
  // data

  const isRunning = useIsAiSessionRunningOnBaseMap(baseMap?.id);
  const imageSize = baseMap?.getImageSize?.();
  const W = imageSize?.width;
  const H = imageSize?.height;
  const uid = useId().replace(/:/g, "");
  const theme = useTheme();

  if (!isRunning || !W || !H || !basePose) return null;

  // helpers

  const beamW = W * BEAM_RATIO;
  const lineColor = theme.palette.secondary.main;
  const glowColor = lighten(lineColor, 0.25);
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
        "--ai-scan-end": `${W + beamW}px`,
      }}
      sx={{
        pointerEvents: "none",
        "& .ai-scan-beam": {
          animation: "aiScanWiper 6s infinite",
        },
        // Wiper: the beam leaves on the right, flips (scaleX(-1), so its glow
        // keeps trailing behind the leading line) and comes back to the left.
        // The flip happens while the beam is clipped out of the image.
        "@keyframes aiScanWiper": {
          "0%": {
            transform: "translateX(calc(var(--ai-scan-beam-w) * -1)) scaleX(1)",
            animationTimingFunction: "cubic-bezier(0.45, 0, 0.55, 1)",
          },
          "49.99%": {
            transform: "translateX(var(--ai-scan-w)) scaleX(1)",
            animationTimingFunction: "step-end",
          },
          "50%": {
            transform: "translateX(var(--ai-scan-end)) scaleX(-1)",
            animationTimingFunction: "cubic-bezier(0.45, 0, 0.55, 1)",
          },
          "100%": { transform: "translateX(0px) scaleX(-1)" },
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
          <stop offset="0" stopColor={glowColor} stopOpacity="0" />
          <stop offset="1" stopColor={glowColor} stopOpacity="0.35" />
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
            stroke={lineColor}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </g>
    </Box>
  );
}
