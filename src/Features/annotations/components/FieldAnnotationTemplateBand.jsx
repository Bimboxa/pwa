import StyleGroupLock from "Features/form/components/StyleGroupLock";

import getAnnotationBandConfig, {
  BAND_FIELDS,
} from "Features/annotations/utils/getAnnotationBandConfig";

import FieldBandCompact from "./FieldBandCompact";

// strings

const lockTitleS = "Appliquer aux annotations déjà créées";

// Template-level "Bande" of a STRIP: band style (filled / strokes at
// 45° · 90° · 135° / dots) and the "outward" switch. A read-time
// default for the annotations without their own value; the padlock forces it
// on every one (getAnnotationBandConfig).
export default function FieldAnnotationTemplateBand({
  annotationTemplate,
  onChange,
  overrideFields,
  onOverrideFieldsChange,
}) {
  // helpers

  const config = getAnnotationBandConfig(annotationTemplate);
  const showOverrides = typeof onOverrideFieldsChange === "function";

  // handlers

  function handleChange(changes) {
    onChange({
      ...annotationTemplate,
      band: { ...(annotationTemplate?.band ?? {}), ...changes },
    });
  }

  // render

  return (
    <FieldBandCompact
      config={config}
      onChange={handleChange}
      endAction={
        showOverrides && (
          <StyleGroupLock
            fields={BAND_FIELDS}
            overrideFields={overrideFields}
            onOverrideFieldsChange={onOverrideFieldsChange}
            lockTitle={lockTitleS}
          />
        )
      }
    />
  );
}
