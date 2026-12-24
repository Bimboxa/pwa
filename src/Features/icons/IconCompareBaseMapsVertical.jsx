import SvgIcon from "@mui/material/SvgIcon";

// « Comparer les fonds de plan », vertical slider line: a sheet split in a
// filled left half and an outlined right half, the slider line in between.
const IconCompareBaseMapsVertical = (props) => (
  <SvgIcon {...props} viewBox="0 0 20 20">
    <rect x="3" y="4" width="7" height="12" fill="currentColor" />
    <rect
      x="3"
      y="4"
      width="14"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <line
      x1="10"
      y1="1"
      x2="10"
      y2="19"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  </SvgIcon>
);

export default IconCompareBaseMapsVertical;
