import StyleGroupLock from "Features/form/components/StyleGroupLock";

import getAnnotationBorderConfig, {
  BORDER_FIELDS,
} from "Features/annotations/utils/getAnnotationBorderConfig";

import FieldBorderCompact from "./FieldBorderCompact";

// strings

const lockTitleS = "Appliquer aux annotations déjà créées";

// Template-level "Bordure" of a surface (POLYGON / RECTANGLE): line style
// (none / solid / dashed), colour and width; none = the default contour. A
// read-time default for the annotations without their own value; the padlock
// forces it on every one (getAnnotationBorderConfig).
export default function FieldAnnotationTemplateBorder({
  annotationTemplate,
  onChange,
  overrideFields,
  onOverrideFieldsChange,
}) {
  // helpers

  const config = getAnnotationBorderConfig(annotationTemplate);
  const showOverrides = typeof onOverrideFieldsChange === "function";

  // handlers

  function handleChange(changes) {
    onChange({
      ...annotationTemplate,
      border: { ...(annotationTemplate?.border ?? {}), ...changes },
    });
  }

  // render

  return (
    <FieldBorderCompact
      config={config}
      onChange={handleChange}
      endAction={
        showOverrides && (
          <StyleGroupLock
            fields={BORDER_FIELDS}
            overrideFields={overrideFields}
            onOverrideFieldsChange={onOverrideFieldsChange}
            lockTitle={lockTitleS}
          />
        )
      }
    />
  );
}
