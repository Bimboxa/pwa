import { SvgIcon } from "@mui/material";

// Icons of the support symbols ("Bande" of a STRIP, "Terminaison" of a POINT):
// a line with strokes at a given angle, or with dots, on one side.

const HATCH_DX = { 45: 5, 90: 0, 135: -5 };

export function BandHatchIcon({ angle = 45, ...props }) {
  const dx = HATCH_DX[angle] ?? 0;
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <path d="M3 9h18" stroke="currentColor" strokeWidth="2.5" fill="none" />
      {[6, 12, 18].map((x) => (
        <path
          key={x}
          d={`M${x} 9 L${x - dx} 17`}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </SvgIcon>
  );
}

export function BandDotsIcon(props) {
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <path d="M3 9h18" stroke="currentColor" strokeWidth="1.5" fill="none" />
      {[6, 12, 18].map((x) => (
        <circle key={x} cx={x} cy={12.5} r={2.5} fill="currentColor" />
      ))}
    </SvgIcon>
  );
}

export function TerminationHatchIcon(props) {
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <path d="M10 12h11" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M10 4v16" stroke="currentColor" strokeWidth="2.5" fill="none" />
      {[7, 12, 17].map((y) => (
        <path
          key={y}
          d={`M10 ${y - 2} L5 ${y + 3}`}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </SvgIcon>
  );
}

export function TerminationDotsIcon(props) {
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <path d="M10 12h11" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M10 4v16" stroke="currentColor" strokeWidth="1.5" fill="none" />
      {[7, 12, 17].map((y) => (
        <circle key={y} cx={7} cy={y} r={2} fill="currentColor" />
      ))}
    </SvgIcon>
  );
}
