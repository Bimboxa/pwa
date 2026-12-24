// Content of a text annotation template (annotationTemplate.textContentType):
// what a drawn title block prints in place of the text typed in the editor.
// FREE = the text is a field the user fills in for each document.
export const TEXT_CONTENT_FREE = "FREE";
export const TEXT_CONTENT_REFERENTIAL = "REFERENTIAL";
// Annotation-level only (annotation.textContentType): the text is printed as
// drawn, whatever the content of its template.
export const TEXT_CONTENT_FIXED = "FIXED";

export const TEXT_CONTENT_TYPES = [
  { key: TEXT_CONTENT_FREE, label: "Libre" },
  { key: "PAGE_TITLE", label: "Titre de la page" },
  { key: "PAGE_NUMBER", label: "Numéro de page" },
  { key: "TODAY", label: "Date du jour" },
  { key: "FORMAT", label: "Format de la page" },
  { key: "SCALE", label: "Échelle" },
  { key: TEXT_CONTENT_REFERENTIAL, label: "Référentiel" },
];

export function getTextContentType(key) {
  return TEXT_CONTENT_TYPES.some((t) => t.key === key)
    ? key
    : TEXT_CONTENT_FREE;
}

// Referentials read from the current project / scope / user (the organisation
// ones are free rows of the drawn title blocks db, key `org:<id>`).
// Labels below are the neutral defaults: the project ones are reworded with
// the organisation vocabulary (getBuiltInReferentialLabels).
export const REFERENTIAL_GROUP_ORGANISATION = "Organisation";
export const REFERENTIAL_GROUP_PROJECT = "Projet";
export const REFERENTIAL_GROUP_USER = "Utilisateur";

export const BUILT_IN_REFERENTIALS = [
  {
    key: "project.name",
    label: "Nom du projet",
    group: REFERENTIAL_GROUP_PROJECT,
  },
  {
    key: "project.clientRef",
    label: "Référence du projet",
    group: REFERENTIAL_GROUP_PROJECT,
  },
  {
    key: "scope.name",
    label: "Nom du plan de repérage",
    group: REFERENTIAL_GROUP_PROJECT,
  },
  {
    key: "user.name",
    label: "Nom de l'utilisateur",
    group: REFERENTIAL_GROUP_USER,
  },
];

export const getOrganisationReferentialKey = (id) => `org:${id}`;

// Sheets a title block can be drawn for.
export const TITLE_BLOCK_ORIENTATIONS = [
  { key: "landscape", label: "Paysage" },
  { key: "portrait", label: "Portrait" },
];

export function getOrientationLabel(orientation) {
  return (
    TITLE_BLOCK_ORIENTATIONS.find((o) => o.key === orientation)?.label ?? ""
  );
}
