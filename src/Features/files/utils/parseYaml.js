import yaml from "js-yaml";

/**
 * Single entry point for YAML parsing in the app.
 *
 * js-yaml >= 4 `load` is safe by default: the `!!js/function`, `!!js/regexp`
 * and `!!js/undefined` types were removed from the package, so a document can
 * only produce plain data (no code execution, CWE-502 not reachable).
 * The schema is passed explicitly so this guarantee does not depend on the
 * library default. Do not call `yaml.load` anywhere else.
 */
export default function parseYaml(text) {
  // nosemgrep
  return yaml.load(text, { schema: yaml.DEFAULT_SCHEMA });
}
