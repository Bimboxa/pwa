import SvgIcon from "@mui/material/SvgIcon";

// « Offset » (OFFSET): a line (thick corner) and its parallel copy (dashed),
// with the arrow of the offset between them.
const IconOffset = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* source line */}
    <path
      d="M10,21 L10,10 L21,10"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* offset line */}
    <path
      d="M3,21 L3,3 L21,3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="2.5 2"
    />
    {/* offset arrow */}
    <path
      d="M14.5,14.5 L18.5,18.5 M18.5,15.5 L18.5,18.5 L15.5,18.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconOffset;
