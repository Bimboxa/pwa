import StyleGroupLock from "Features/form/components/StyleGroupLock";

import getAnnotationTerminationConfig, {
  TERMINATION_FIELDS,
} from "Features/annotations/utils/getAnnotationTerminationConfig";

import FieldTerminationCompact from "./FieldTerminationCompact";

// strings

const lockTitleS = "Appliquer aux annotations déjà créées";

// Template-level "Terminaison" of a POINT: none (regular point) / hatch
// / dots. A read-time
// default for the annotations without their own value; the padlock forces it
// on every one (getAnnotationTerminationConfig).
export default function FieldAnnotationTemplateTermination({
  annotationTemplate,
  onChange,
  overrideFields,
  onOverrideFieldsChange,
}) {
  // helpers

  const config = getAnnotationTerminationConfig(annotationTemplate);
  const showOverrides = typeof onOverrideFieldsChange === "function";

  // handlers

  function handleChange(changes) {
    onChange({
      ...annotationTemplate,
      termination: { ...(annotationTemplate?.termination ?? {}), ...changes },
    });
  }

  // render

  return (
    <FieldTerminationCompact
      config={config}
      onChange={handleChange}
      endAction={
        showOverrides && (
          <StyleGroupLock
            fields={TERMINATION_FIELDS}
            overrideFields={overrideFields}
            onOverrideFieldsChange={onOverrideFieldsChange}
            lockTitle={lockTitleS}
          />
        )
      }
    />
  );
}
