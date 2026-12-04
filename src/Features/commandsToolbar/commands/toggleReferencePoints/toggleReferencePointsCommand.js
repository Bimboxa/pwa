import IconReferencePoint from "Features/icons/IconReferencePoint";

import { ALL_EDITORS } from "../../constants/commandEditors";
import ButtonToggleReferencePoints from "./ButtonToggleReferencePoints";

// « Points de repère »: shows / hides the reference points of the scope
// (Features/referencePoints) in both editors — a device preference. Hidden,
// they are neither drawn nor snappable. Its button carries a small
// drop-down: the list of the scope's points (click = select, bin = delete).
// `active` is resolved by the button (referencePoints slice). The points are
// created by « Ajouter un point de repère » (PLACE_REFERENCE_POINT).
export default {
  key: "TOGGLE_REFERENCE_POINTS",
  usesSelection: false,
  label: "Points de repère",
  Icon: IconReferencePoint,
  editors: ALL_EDITORS,
  getState() {
    return { enabled: true };
  },
  Button: ButtonToggleReferencePoints,
};
