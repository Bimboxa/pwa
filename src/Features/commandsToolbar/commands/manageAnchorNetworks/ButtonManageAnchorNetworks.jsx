import { useState } from "react";

import { Box, Popover } from "@mui/material";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import SectionManageAnchorNetworks from "Features/anchorNetworks/components/SectionManageAnchorNetworks";

// Button of « Annotations du réseau » (MANAGE_ANCHOR_NETWORKS): opens, under
// itself, the panel of the anchor networks of the displayed base map
// (SectionManageAnchorNetworks — display option, networks, connected
// annotations). Lit while only the connected annotations are displayed.
// The panel is mounted only while open.
export default function ButtonManageAnchorNetworks({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  const menu = useCommandMenu();
  const isMenu = menu?.variant === "menu";

  // state

  const [rootEl, setRootEl] = useState(null);
  const [open, setOpen] = useState(false);

  // render

  return (
    <Box
      ref={setRootEl}
      sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
    >
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={state}
        onClick={() => setOpen(true)}
      />
      <Popover
        open={open && Boolean(rootEl)}
        anchorEl={rootEl}
        onClose={() => setOpen(false)}
        anchorOrigin={
          isMenu
            ? { vertical: "top", horizontal: "right" }
            : { vertical: "bottom", horizontal: "left" }
        }
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ paper: { sx: { width: 320 } } }}
      >
        {open && (
          <SectionManageAnchorNetworks
            baseMap={ctx?.baseMap}
            readOnly={Boolean(ctx?.readOnly)}
            onClose={() => setOpen(false)}
          />
        )}
      </Popover>
    </Box>
  );
}
