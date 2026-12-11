import SvgIcon from "@mui/material/SvgIcon";

// Edge scope « segment »: one straight edge between its two end points.
const IconEdgeScopeSegment = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <line
      x1="5"
      y1="18"
      x2="19"
      y2="6"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <circle cx="5" cy="18" r="2.2" fill="currentColor" />
    <circle cx="19" cy="6" r="2.2" fill="currentColor" />
  </SvgIcon>
);

export default IconEdgeScopeSegment;
