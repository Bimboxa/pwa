/*
 * "Void" Krto configuration: a bare scope the user builds freely. Tagged
 * with `isVoid: true` in the configuration (schema in
 * appConfig/utils/resolveAppConfig.js), so any org can declare its own; the
 * built-in "vide" card of the selector carries no configuration at all and
 * counts as void too.
 *
 * A void configuration:
 * - shows the simplified recap (scope name + optional modules only);
 * - hides every pre-existing base map folder of the project for the scope,
 *   which starts from its own folder (the declared ones, else the generic
 *   "Fonds de plan"), always created.
 */
export default function isVoidKrtoConfiguration(configuration) {
  return !configuration || Boolean(configuration.isVoid);
}
