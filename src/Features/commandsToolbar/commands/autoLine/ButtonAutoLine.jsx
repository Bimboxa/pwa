import { useStore } from "react-redux";

import {
  setAutoLineOptions,
  setEnabledDrawingMode,
} from "Features/mapEditor/mapEditorSlice";
import { clearSelection } from "Features/selection/selectionSlice";

import CommandButton from "../../components/CommandButton";

import { AUTO_LINE_MODE } from "./autoLineMode";

// Button of « Ligne auto » (commandsToolbar): toggles the AUTO_LINE mode.
// The template armed by the drawing in progress, if any, is kept as the
// template of the lines to create (mapEditor.autoLineTemplateId).
export default function ButtonAutoLine({
  command,
  ctx,
  deps,
  state,
  hotkeyLabel,
}) {
  const store = useStore();

  // handlers

  function handleClick() {
    if (ctx.enabledDrawingMode === AUTO_LINE_MODE) {
      deps.dispatch(setEnabledDrawingMode(null));
      return;
    }
    const s = store.getState();
    const templateId = s.mapEditor.enabledDrawingMode
      ? (s.annotations.newAnnotation?.annotationTemplateId ?? null)
      : null;
    deps.dispatch(setAutoLineOptions({ templateId }));
    deps.dispatch(clearSelection());
    deps.dispatch(setEnabledDrawingMode(AUTO_LINE_MODE));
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
