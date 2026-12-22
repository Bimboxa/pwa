import { useEffect, useState } from "react";

import { Box } from "@mui/material";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import { setLevelPlanesMenuAnchor } from "./levelPlanesMenuAnchor";

// Button of « Gestionnaire des plans de niveau » (commandsToolbar): in the
// toolbar row it registers itself as the anchor of the manager menu
// (levelPlanesMenuAnchor), which opens right under it. In a menu (right-click
// shortcuts) only the action is offered.
export default function ButtonManageLevelPlanes({
  command,
  ctx,
  deps,
  state,
  hotkeyLabel,
}) {
  const menu = useCommandMenu();
  const isMenu = menu?.variant === "menu";

  // state

  const [rootEl, setRootEl] = useState(null);

  useEffect(() => {
    if (isMenu || !rootEl) return undefined;
    setLevelPlanesMenuAnchor(rootEl);
    return () => setLevelPlanesMenuAnchor(null);
  }, [isMenu, rootEl]);

  // render

  const button = (
    <CommandButton
      commandKey={command.key}
      label={command.label}
      Icon={command.Icon}
      hotkeyLabel={hotkeyLabel}
      state={state}
      onClick={() => command.run(ctx, deps)}
    />
  );

  if (isMenu) return button;

  return (
    <Box
      ref={setRootEl}
      sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
    >
      {button}
    </Box>
  );
}
