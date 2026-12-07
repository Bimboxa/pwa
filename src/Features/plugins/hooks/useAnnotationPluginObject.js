import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

// The plugin "object" an annotation stands for: the annotation was drawn with
// a template a plugin declared ("templates.ensure") and that template carries
// a field list or a local frame. Returns null for every other annotation.
//
// `label` names the object in the properties panel (its own tab): the
// `objectLabel` the plugin declared, else the template's current label.
export default function useAnnotationPluginObject(annotation) {
  // Read by id: not every caller passes the annotation with its template
  // object, and the plugin may refresh the field list at any time.
  const templateId = annotation?.annotationTemplateId;
  const template = useLiveQuery(
    () => (templateId ? db.annotationTemplates.get(templateId) : undefined),
    [templateId]
  );

  if (!annotation?.id || !template?.pluginKey || template.deletedAt)
    return null;
  const fields = template.pluginFields ?? [];
  const localFrame = Boolean(template.pluginLocalFrame);
  if (!fields.length && !localFrame) return null;

  return {
    pluginKey: template.pluginKey,
    fields,
    // the object has a "Repère local" (SectionAnnotationLocalFrame)
    localFrame,
    label: template.pluginObjectLabel ?? template.label ?? template.pluginKey,
  };
}
