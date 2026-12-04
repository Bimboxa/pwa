import SvgIcon from "@mui/material/SvgIcon";

// « Ajouter un point de repère » (PLACE_REFERENCE_POINT): the reference
// point mark (see IconReferencePoint), smaller, with a "+" on its upper
// right corner.
const IconAddReferencePoint = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <line
      x1="10"
      y1="5"
      x2="10"
      y2="23"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <line
      x1="1"
      y1="14"
      x2="19"
      y2="14"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <circle
      cx="10"
      cy="14"
      r="4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    {/* plus */}
    <line
      x1="19"
      y1="1.5"
      x2="19"
      y2="8.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <line
      x1="15.5"
      y1="5"
      x2="22.5"
      y2="5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export default IconAddReferencePoint;
