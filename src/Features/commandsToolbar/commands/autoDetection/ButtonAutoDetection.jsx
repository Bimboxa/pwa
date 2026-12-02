import { useState } from "react";

import CommandButton from "../../components/CommandButton";
import DialogAutoDetection from "Features/aiSessions/components/DialogAutoDetection";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";
import useListingById from "Features/listings/hooks/useListingById";

// Button of « Détection auto »: opens the launch dialog on the selected
// listing. Same rules as the listing's ··· menu: drawing lists only, AI relay
// ready. The listing is frozen on the click, so the dialog keeps its target
// if the selection changes underneath.
export default function ButtonAutoDetection({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  // strings

  const notDrawingListS = "Réservé aux listes d'annotations";
  const relayOffS = "Le serveur IA n'est pas configuré pour ce Krto.";

  // data

  const listing = useListingById(ctx.selectedListingId);
  const relayConfig = useAssistantRelayConfig();

  // state

  const [targetListing, setTargetListing] = useState(null);

  // helpers

  const relayReady = Boolean(relayConfig?.enabled && relayConfig?.relayBaseUrl);
  const isDrawingListing = listing?.entityModel?.type === "LOCATED_ENTITY";

  let buttonState = state;
  if (state.enabled && !listing?.id) buttonState = { enabled: false };
  else if (state.enabled && !isDrawingListing)
    buttonState = { enabled: false, reason: notDrawingListS };
  else if (state.enabled && !relayReady)
    buttonState = { enabled: false, reason: relayOffS };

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
