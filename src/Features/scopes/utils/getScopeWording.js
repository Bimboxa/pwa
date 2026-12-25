import store from "App/store";

// Wording of a scope ("dossier" by default) inside hardcoded sentences: the
// org name of a scope must only come from the app config (strings.scope),
// never from the code.
//
// Each form carries its article, so a feminine noun stays correct:
//   strings.scope.forms: { the: "la mission", ofThe: "de la mission", ... }
// Missing forms are derived from strings.scope.nameSingular (masculine
// articles), and fall back to "dossier" without any config.
//
// `appConfig` is optional: outside React (services, utils), the config of
// the store is read.

const DEFAULT_NOUN = "dossier";

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export default function getScopeWording(appConfig) {
  const _appConfig = appConfig ?? store.getState().appConfig?.value;
  const scopeStrings = _appConfig?.strings?.scope ?? {};
  const forms = scopeStrings.forms ?? {};

  const noun = scopeStrings.nameSingular ?? DEFAULT_NOUN;

  const the = forms.the ?? `le ${noun}`;
  const ofThe = forms.ofThe ?? `du ${noun}`;
  const thisOne = forms.this ?? `ce ${noun}`;
  const a = forms.a ?? `un ${noun}`;
  const another = forms.another ?? `un autre ${noun}`;

  return {
    noun,
    Noun: capitalize(noun),
    the,
    The: capitalize(the),
    ofThe,
    this: thisOne,
    a,
    another,
    createAction: scopeStrings.createAction ?? `Créer ${the}`,
    appName: _appConfig?.appName ?? "Bimboxa",
  };
}
