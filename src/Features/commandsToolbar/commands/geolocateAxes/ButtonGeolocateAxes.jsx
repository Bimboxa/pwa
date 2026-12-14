import { useState } from "react";

import DialogGeolocateAxesFrame from "Features/geolocation/components/DialogGeolocateAxesFrame";

import CommandButton from "../../components/CommandButton";

// Button of « Géolocaliser le repère »: opens the dialog, mounted on
// opening only (its fields are initialised from the frame at that moment).
export default function ButtonGeolocateAxes({ command, state, hotkeyLabel }) {
  // state

  const [open, setOpen] = useState(false);

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={state}
        onClick={() => setOpen(true)}
      />
      {open && (
        <DialogGeolocateAxesFrame open={open} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
