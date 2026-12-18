import SvgIcon from "@mui/material/SvgIcon";

// « Dessiner une zone décalée »: the offset zone of IconOffsetZone (dashed
// outline shifted to a solid one), shrunk towards the bottom-left to leave
// room for a small "+" (creation) in the top-right corner.
const IconDrawOffsetZone = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    <rect
      x="1.5"
      y="10"
      width="8.5"
      height="8.5"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeDasharray="2 2"
      fill="none"
    />
    <rect
      x="5.5"
      y="6"
      width="8.5"
      height="8.5"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
    />
    <path
      d="M2.8 17.2 L5.3 14.7 M3.2 14.7 L5.3 14.7 L5.3 16.8"
      stroke="currentColor"
      strokeWidth="1.2"
      fill="none"
    />
    {/* "+" (top right) */}
    <path
      d="M16.5 0.75 L16.5 6.25 M13.75 3.5 L19.25 3.5"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="none"
    />
  </SvgIcon>
);

export default IconDrawOffsetZone;
