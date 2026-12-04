import SvgIcon from "@mui/material/SvgIcon";

// « Point de repère » (PLACE_REFERENCE_POINT): a thin cross hair with a small
// ring around its centre — the mark drawn for each reference point in both
// editors (Features/referencePoints).
const IconReferencePoint = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <line
      x1="12"
      y1="2.5"
      x2="12"
      y2="21.5"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <line
      x1="2.5"
      y1="12"
      x2="21.5"
      y2="12"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <circle
      cx="12"
      cy="12"
      r="5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  </SvgIcon>
);

export default IconReferencePoint;
