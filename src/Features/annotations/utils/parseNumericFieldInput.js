import { parseQtyFormula } from "Features/businessObjects/utils/qtyFormula";

// Text typed in a numeric field => number, or NaN when it is not one.
//
// A text starting with "=" is a formula to compute (+ - * /, parentheses,
// decimal "." or ","), e.g. "=-0.73-3.6" => -4.33. Anything else is read as
// a plain number.
export default function parseNumericFieldInput(input) {
  const text = String(input ?? "")
    .replace(/,/g, ".")
    .trim();

  if (!isNumericFieldFormula(text)) return parseFloat(text);

  const formula = parseQtyFormula(text.slice(1));
  if (!formula.isValid || !formula.isConstant) return NaN;

  // Drop the float noise of the computation (-0.73 - 3.6 = -4.3299999…).
  return Number(formula.evaluate().toFixed(6));
}

export function isNumericFieldFormula(input) {
  return String(input ?? "")
    .trim()
    .startsWith("=");
}
