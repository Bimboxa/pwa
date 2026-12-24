// Labels of the built-in referentials, worded with the organisation
// vocabulary (appConfig.strings): the project is named by its type label
// (« chantier », « opportunité »… strings.project.typeLabels, keyed by
// project.type) else by strings.project.nameSingular, its reference by
// strings.project.clientRef (« Numéro »…), the scope by
// strings.scope.nameSingular.
// Returns { projectGroup, labelsByKey }.

const ELISION_RE = /^[aeiouyhàâéèêîôû]/i;

// "Nom du chantier" / "Nom de l'opportunité"
function nameOf(noun) {
  return ELISION_RE.test(noun) ? `Nom de l'${noun}` : `Nom du ${noun}`;
}

export default function getBuiltInReferentialLabels({ appConfig, project }) {
  const strings = appConfig?.strings ?? {};
  const projectS =
    strings.project?.typeLabels?.[project?.type] ??
    strings.project?.nameSingular ??
    "Projet";
  const projectLowerS = projectS.toLowerCase();
  const clientRefS = strings.project?.clientRef ?? "Référence";
  const scopeS = strings.scope?.nameSingular ?? "plan de repérage";

  return {
    projectGroup: projectS,
    labelsByKey: {
      "project.name": nameOf(projectLowerS),
      "project.clientRef": `${clientRefS} ${projectLowerS}`,
      "scope.name": nameOf(scopeS),
    },
  };
}
