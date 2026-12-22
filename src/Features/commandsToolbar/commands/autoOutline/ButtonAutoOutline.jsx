import { useStore } from "react-redux";

import {
  setAutoLineOptions,
  setEnabledDrawingMode,
} from "Features/mapEditor/mapEditorSlice";
import { clearSelection } from "Features/selection/selectionSlice";

import CommandButton from "../../components/CommandButton";

import { AUTO_OUTLINE_MODE } from "./autoOutlineMode";

// Button of « Contour auto » (commandsToolbar): toggles the AUTO_OUTLINE
// mode. Like « Ligne auto », the template armed by the drawing in progress,
// if any, is kept as the template of the bands to create
// (mapEditor.autoLineTemplateId).
export default function ButtonAutoOutline({
  command,
  ctx,
  deps,
  state,
  hotkeyLabel,
}) {
  const store = useStore();

  // handlers

  function handleClick() {
    if (ctx.enabledDrawingMode === AUTO_OUTLINE_MODE) {
      deps.dispatch(setEnabledDrawingMode(null));
      return;
    }
    const s = store.getState();
    const templateId = s.mapEditor.enabledDrawingMode
      ? (s.annotations.newAnnotation?.annotationTemplateId ?? null)
      : null;
    deps.dispatch(setAutoLineOptions({ templateId }));
    deps.dispatch(clearSelection());
    deps.dispatch(setEnabledDrawingMode(AUTO_OUTLINE_MODE));
  }

  // render

  return (
    <CommandButton
      commandKey={command.key}
      label={command.label}
      Icon={command.Icon}
      hotkeyLabel={hotkeyLabel}
      state={state}
      onClick={handleClick}
    />
  );
}
