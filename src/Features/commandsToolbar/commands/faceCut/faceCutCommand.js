import IconFaceCut from "Features/icons/IconFaceCut";

import { EDITOR_3D } from "../../constants/commandEditors";
import createToolGroupCommand from "../../utils/createToolGroupCommand";

// « Coupe face » (3D — Features/threedFaceCut): variants segment / polyline /
// rectangle / horizontal / vertical cuts of a face. No hotkey: « C » belongs
// to « Couper » (CUT_BY_ANNOTATION).
export default createToolGroupCommand({
  key: "FACE_CUT",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Coupe face",
  Icon: IconFaceCut,
  editors: [EDITOR_3D],
});
