/**
 * Splits the parameters of a procedure into the "main" ones — shown inline
 * where room is scarce (annotation toolbar band) — and the others, reached
 * through the hypotheses dialog (DialogProcedureParams).
 *
 * Main parameters: the built-in heights (showHeightInput, showCuvelageHeight,
 * showWaterHeight) and the options flagged `isMain: true` in the registry
 * entry. Everything else (return technique checkboxes, other options) is
 * secondary.
 */
export default function getProcedureParamsSplit(procedure) {
  const options = procedure?.options ?? [];
  const mainOptions = options.filter((option) => option.isMain === true);
  const otherOptions = options.filter((option) => option.isMain !== true);

  const hasMain =
    procedure?.showHeightInput === true ||
    procedure?.showCuvelageHeight === true ||
    procedure?.showWaterHeight === true ||
    mainOptions.length > 0;
  const hasOther =
    procedure?.showReturnTechnique === true || otherOptions.length > 0;

  return { mainOptions, otherOptions, hasMain, hasOther };
}
