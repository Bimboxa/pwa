import SvgIcon from "@mui/material/SvgIcon";

// Face scope « facet »: one facet of a face split by an edge.
const IconFaceScopeFacet = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect x="4" y="12" width="16" height="7" fill="currentColor" />
    <rect
      x="4"
      y="5"
      width="16"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <line
      x1="4"
      y1="12"
      x2="20"
      y2="12"
      stroke="currentColor"
      strokeWidth="1.6"
    />
  </SvgIcon>
);

export default IconFaceScopeFacet;
