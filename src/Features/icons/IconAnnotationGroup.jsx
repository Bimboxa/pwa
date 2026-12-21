import SvgIcon from "@mui/material/SvgIcon";

// « Gérer les groupes » (MANAGE_ANNOTATION_GROUPS) and the group chip of the
// annotation edit toolbars: four small squares (the annotations) inside a
// dashed frame (the group) — Features/annotationGroups.
const IconAnnotationGroup = (props) => (
  <SvgIcon {...props} viewBox="0 0 24 24">
    <rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeDasharray="2.6 2"
      strokeLinecap="round"
    />
    <rect x="7" y="7" width="4" height="4" rx="0.5" fill="currentColor" />
    <rect x="13" y="7" width="4" height="4" rx="0.5" fill="currentColor" />
    <rect x="7" y="13" width="4" height="4" rx="0.5" fill="currentColor" />
    <rect x="13" y="13" width="4" height="4" rx="0.5" fill="currentColor" />
  </SvgIcon>
);

export default IconAnnotationGroup;
