import SvgIcon from "@mui/material/SvgIcon";

// "Qté" text glyph: icon of the quantities module (QUANTITY business objects).
export default function IconQty(props) {
  return (
    <SvgIcon {...props} viewBox="0 0 24 24">
      <text
        x="12"
        y="16.5"
        textAnchor="middle"
        textLength="23"
        lengthAdjust="spacingAndGlyphs"
        fontSize="12.5"
        fontWeight="700"
        fontFamily="inherit"
        fill="currentColor"
      >
        Qté
      </text>
    </SvgIcon>
  );
}
