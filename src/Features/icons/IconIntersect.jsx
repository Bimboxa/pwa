import SvgIcon from "@mui/material/SvgIcon";

// « Intersection » (INTERSECT, 3D): a block crossed by a slanted sheet, with
// the crossing curve drawn as a bold line on the block — the selected
// annotations get the curve where they go through each other as edges.
const IconIntersect = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* block: front face, top face, right face */}
    <g
      fill="currentColor"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    >
      <polygon points="5,8 14,8 14,21 5,21" />
      <polygon points="5,8 9,4.5 18,4.5 14,8" />
      <polygon points="14,8 18,4.5 18,17.5 14,21" />
    </g>
    {/* crossing sheet */}
    <polygon
      points="1.5,17 14,17 22.5,10.5 10,10.5"
      fill="currentColor"
      fillOpacity="0.15"
      stroke="currentColor"
      strokeWidth="0.9"
      strokeLinejoin="round"
      strokeDasharray="2 1.4"
    />
    {/* crossing curve */}
    <polyline
      points="5,17 14,17 18,13.9"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </SvgIcon>
);

export default IconIntersect;
