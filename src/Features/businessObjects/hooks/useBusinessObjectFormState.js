import { useState } from "react";

import {
  DEFAULT_BUSINESS_OBJECT_UNIT,
  DEFAULT_BUSINESS_OBJECT_COLOR,
  DEFAULT_HOURS_RATIO_MODE,
} from "../constants/businessObjectEntityModel";
import getHoursRatioUnit from "../utils/getHoursRatioUnit";
import { getBusinessObjectUnitText } from "../utils/getBusinessObjectQtyKind";
import formatBusinessObjectNumber from "../utils/formatBusinessObjectNumber";
import { normalizeLegendFillType } from "Features/legend/constants/legendFillTypes";
import { SPECTRE } from "Features/colors/constants/colorPalettes";
import {
  getHoursRatioFromDisplayed,
  getHoursRatioInputText,
  parseHoursRatioInput,
} from "../utils/hoursRatioConversions";

// State of the create / edit form of a business object (fields:
// FormBusinessObjectFields). The field set follows the type
// (businessObjectTypesCatalog features): see DialogBusinessObjectForm.
// Edit mode when `businessObject` is provided; `parentBusinessObject` gives
// its color / texture to a new sub-object.
// getProps(): the props to hand to useCreateBusinessObject /
// useUpdateBusinessObject (a field the type does not carry is left out).
export default function useBusinessObjectFormState({
  type,
  parentBusinessObject,
  businessObject,
}) {
  // data

  const hasHoursBudget = Boolean(type.features?.hoursBudget);
  const hasColor = Boolean(type.features?.color);
  const hasLegendStyle = hasColor && Boolean(type.features?.legendStyle);
  const hasQuantities = Boolean(type.features?.quantities);
  const hasCode = Boolean(type.features?.code);
  const hasTitleRows = Boolean(type.features?.titleRows);

  // state

  const isEdit = Boolean(businessObject);
  const [label, setLabel] = useState(businessObject?.label ?? "");
  const [code, setCode] = useState(businessObject?.code ?? "");
  // A new root object of a legend-style type starts with a random palette
  // color, so the objects of a listing are told apart in the legend without
  // picking every color by hand.
  const [color, setColor] = useState(
    () =>
      businessObject?.color ??
      parentBusinessObject?.color ??
      (hasLegendStyle
        ? SPECTRE[Math.floor(Math.random() * SPECTRE.length)]
        : DEFAULT_BUSINESS_OBJECT_COLOR)
  );
  // legend texture: a new sub-object starts with its parent's one
  const [fillType, setFillType] = useState(
    normalizeLegendFillType(
      businessObject?.fillType ?? parentBusinessObject?.fillType
    )
  );
  const [description, setDescription] = useState(
    businessObject?.description ?? ""
  );
  // free text, "" = unit-less (stored as null)
  const [unit, setUnit] = useState(
    isEdit
      ? getBusinessObjectUnitText(businessObject?.unit)
      : DEFAULT_BUSINESS_OBJECT_UNIT
  );
  // reference quantity text ("" = none)
  const initialRefQtyText = Number.isFinite(businessObject?.refQty)
    ? formatBusinessObjectNumber(businessObject.refQty, 3)
    : "";
  const [refQtyText, setRefQtyText] = useState(initialRefQtyText);
  const [isTitle, setIsTitle] = useState(Boolean(businessObject?.isTitle));
  // hours ratio (tasks): mode + field text in that mode ("" = no ratio)
  const [hoursRatioMode, setHoursRatioMode] = useState(
    businessObject?.hoursRatioMode ?? DEFAULT_HOURS_RATIO_MODE
  );
  const [hoursRatioText, setHoursRatioText] = useState(() =>
    getHoursRatioInputText(
      businessObject?.hoursRatio,
      businessObject?.hoursRatioMode ?? DEFAULT_HOURS_RATIO_MODE
    )
  );
  // unit of the ratio (tasks): m² by default, legacy fallback on `unit`
  const [hoursRatioUnit, setHoursRatioUnit] = useState(() =>
    getHoursRatioUnit(businessObject)
  );
  // global layer of the task (tasks): "" = every annotation
  const [globalLayerId, setGlobalLayerId] = useState(
    businessObject?.globalLayerId ?? ""
  );

  // helpers

  function getProps() {
    // undefined = field untouched (non-task listings)
    const ratioProps = hasHoursBudget
      ? {
          hoursRatio: getHoursRatioFromDisplayed(
            parseHoursRatioInput(hoursRatioText),
            hoursRatioMode
          ),
          hoursRatioMode,
          hoursRatioUnit,
          globalLayerId: globalLayerId || null,
        }
      : {};
    // tasks have no quantity unit: that one belongs to priced articles
    // (nor the types without quantities)
    const hasUnit = hasQuantities && !hasHoursBudget;
    const unitProp = hasUnit ? unit.trim() || null : null;
    // untouched text: the stored value (maybe more precise) is kept
    const refQtyProp =
      !hasUnit || refQtyText === initialRefQtyText
        ? {}
        : { refQty: parseHoursRatioInput(refQtyText.replace(/\s/g, "")) };
    // undefined = field untouched (types without the feature)
    const codeProp = hasCode ? { code: code.trim() } : {};
    const isTitleProp = hasTitleRows ? { isTitle } : {};
    return {
      label,
      ...codeProp,
      ...(hasColor ? { color } : {}),
      ...(hasLegendStyle ? { fillType } : {}),
      description,
      unit: unitProp,
      ...refQtyProp,
      ...isTitleProp,
      ...ratioProps,
    };
  }

  // handlers

  // Checking "Titre" clears a still-default unit (titles are usually
  // unit-less); an explicitly chosen unit is kept. Tasks keep their unit
  // (the ratio needs one).
  function handleTitleChange(e) {
    const checked = e.target.checked;
    setIsTitle(checked);
    if (
      checked &&
      !isEdit &&
      !hasHoursBudget &&
      unit === DEFAULT_BUSINESS_OBJECT_UNIT
    )
      setUnit("");
  }

  // Ratio ⇄ Cadence: the ratio behind the field is invariant, only the
  // displayed number flips (1 / x).
  function handleHoursRatioModeChange(_e, newMode) {
    if (!newMode || newMode === hoursRatioMode) return;
    const ratio = getHoursRatioFromDisplayed(
      parseHoursRatioInput(hoursRatioText),
      hoursRatioMode
    );
    setHoursRatioMode(newMode);
    setHoursRatioText(getHoursRatioInputText(ratio, newMode));
  }

  return {
    features: {
      hasHoursBudget,
      hasColor,
      hasLegendStyle,
      hasQuantities,
      hasCode,
      hasTitleRows,
    },
    isEdit,
    canSubmit: Boolean(label),
    getProps,
    label,
    setLabel,
    code,
    setCode,
    color,
    setColor,
    fillType,
    setFillType,
    description,
    setDescription,
    unit,
    setUnit,
    refQtyText,
    setRefQtyText,
    isTitle,
    handleTitleChange,
    hoursRatioMode,
    handleHoursRatioModeChange,
    hoursRatioText,
    setHoursRatioText,
    hoursRatioUnit,
    setHoursRatioUnit,
    globalLayerId,
    setGlobalLayerId,
  };
}
