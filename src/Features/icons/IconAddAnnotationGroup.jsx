import SvgIcon from "@mui/material/SvgIcon";

// « Ajouter un groupe » (ADD_ANNOTATION_GROUP): the group icon
// (IconAnnotationGroup — four small squares inside a dashed frame) shrunk to
// the bottom left, with a "+" in the top right corner.
const IconAddAnnotationGroup = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect
      x="2"
      y="8"
      width="14"
      height="14"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeDasharray="2.4 1.9"
      strokeLinecap="round"
    />
    <rect x="5" y="11" width="3.5" height="3.5" rx="0.5" fill="currentColor" />
    <rect
      x="9.5"
      y="11"
      width="3.5"
      height="3.5"
      rx="0.5"
      fill="currentColor"
    />
    <rect
      x="5"
      y="15.5"
      width="3.5"
      height="3.5"
      rx="0.5"
      fill="currentColor"
    />
    <rect
      x="9.5"
      y="15.5"
      width="3.5"
      height="3.5"
      rx="0.5"
      fill="currentColor"
    />
    <path
      d="M19.5 2v5M17 4.5h5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </SvgIcon>
);

export default IconAddAnnotationGroup;
