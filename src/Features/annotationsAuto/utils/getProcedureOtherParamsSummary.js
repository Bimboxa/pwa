import getProcedureOptions from "./getProcedureOptions";
import getProcedureParamsSplit from "./getProcedureParamsSplit";

/**
 * Condensed labels of the secondary parameters of a procedure (the ones
 * getProcedureParamsSplit leaves out of the inline row) that currently hold a
 * value: numeric options with a non-null resolved value ("label valueunit",
 * e.g. "RT 1m"), checked boolean options and return technique checkboxes
 * (label only). An option may declare a `shortLabel` used here instead of its
 * `label` (e.g. "Toute ht -" for "Cuvelage toute hauteur −").
 *
 * `state`: {returnTechnique, ignoreInteriorWalls, optionsByProcedureKey} from
 * the annotationsAuto slice.
 */
export default function getProcedureOtherParamsSummary(procedure, state) {
  const { otherOptions } = getProcedureParamsSplit(procedure);
  const values = getProcedureOptions(procedure, state?.optionsByProcedureKey);
  const items = [];

  if (procedure?.showReturnTechnique === true) {
    if (state?.returnTechnique ?? true) items.push("RT 1m");
    if (state?.ignoreInteriorWalls) items.push("Ignorer les murs intérieurs");
  }

  for (const option of otherOptions) {
    const value = values[option.key];
    const label = option.shortLabel ?? option.label;
    if (option.type === "NUMBER") {
      if (value == null) continue;
      items.push(`${label} ${value}${option.unit ?? ""}`);
    } else if (value === true) {
      items.push(label);
    }
  }

  return items;
}
