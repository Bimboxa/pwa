import { useState } from "react";

import CommandButton from "../../components/CommandButton";
import DialogAutoDetection from "Features/aiSessions/components/DialogAutoDetection";
import useListingById from "Features/listings/hooks/useListingById";

// Button of « Détection auto »: opens the launch dialog on the selected
// listing. Same rule as the listing's ··· menu: drawing lists only (without
// the AI relay the dialog only offers its Prompt IA mode). The listing is frozen on the click, so the dialog keeps its target
// if the selection changes underneath.
export default function ButtonAutoDetection({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  // strings

  const notDrawingListS = "Réservé aux listes d'annotations";

  // data

  const listing = useListingById(ctx.selectedListingId);

  // state

  const [targetListing, setTargetListing] = useState(null);

  // helpers

  const isDrawingListing = listing?.entityModel?.type === "LOCATED_ENTITY";

  let buttonState = state;
  if (state.enabled && !listing?.id) buttonState = { enabled: false };
  else if (state.enabled && !isDrawingListing)
    buttonState = { enabled: false, reason: notDrawingListS };

  // handlers

  function handleClick() {
    setTargetListing(listing);
  }

  function handleClose() {
    setTargetListing(null);
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={buttonState}
        onClick={handleClick}
      />
      {targetListing && (
        <DialogAutoDetection
          open
          onClose={handleClose}
          listing={targetListing}
        />
      )}
    </>
  );
}
