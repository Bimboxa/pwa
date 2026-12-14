import SvgIcon from "@mui/material/SvgIcon";

// « Repère local » (BLOCK_LOCAL_FRAME, 3D): the two axes of a block's local
// frame — Z up, X to the right, small arrow heads — laid on the corner of a
// dashed box, the block. Monochrome (currentColor) so the button follows the
// toolbar states.
const IconBlockLocalFrame = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    {/* the block */}
    <rect
      x="10"
      y="4"
      width="10"
      height="10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeDasharray="2.4 2"
      strokeLinejoin="round"
    />
    {/* Z (vertical) */}
    <line
      x1="5"
      y1="19"
      x2="5"
      y2="7"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <polyline
      points="2.8,9.2 5,7 7.2,9.2"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* X (to the right) */}
    <line
      x1="5"
      y1="19"
      x2="17"
      y2="19"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <polyline
      points="14.8,16.8 17,19 14.8,21.2"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* origin */}
    <circle cx="5" cy="19" r="1.6" fill="currentColor" />
  </SvgIcon>
);

export default IconBlockLocalFrame;
