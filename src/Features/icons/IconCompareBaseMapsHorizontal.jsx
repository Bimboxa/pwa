import SvgIcon from "@mui/material/SvgIcon";

// « Comparer les fonds de plan », horizontal slider line: a sheet split in a
// filled top half and an outlined bottom half, the slider line in between.
const IconCompareBaseMapsHorizontal = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    <rect x="4" y="3" width="12" height="7" fill="currentColor" />
    <rect
      x="4"
      y="3"
      width="12"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <line
      x1="1"
      y1="10"
      x2="19"
      y2="10"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  </SvgIcon>
);

export default IconCompareBaseMapsHorizontal;
