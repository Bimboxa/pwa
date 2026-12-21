/**
 * Resolved values of the options a procedure declares in its registry entry
 * (`options: [{key, label, default, type?, unit?, helperText?}]`): the user's
 * choice when one was made (annotationsAuto slice, `optionsByProcedureKey`),
 * else the option's default.
 *
 * - boolean option (no `type`): {[optionKey]: boolean};
 * - `type: "NUMBER"`: {[optionKey]: number | null} — an empty / non-numeric
 *   field falls back to the option's `default` (null when it has none, i.e.
 *   the option is switched off).
 */
export default function getProcedureOptions(procedure, optionsByProcedureKey) {
  const values = optionsByProcedureKey?.[procedure?.key] ?? {};
  const result = {};
  for (const option of procedure?.options ?? []) {
    if (option.type === "NUMBER") {
      const raw = values[option.key];
      const parsed = raw != null && raw !== "" ? parseFloat(raw) : NaN;
      result[option.key] = Number.isFinite(parsed)
        ? parsed
        : (option.default ?? null);
    } else {
      result[option.key] = values[option.key] ?? option.default === true;
    }
  }
  return result;
}
