import { useState } from "react";

import { useSelector } from "react-redux";

import { selectUserHiddenAnnotationIdSet } from "Features/hiddenAnnotations/hiddenAnnotationsSlice";

import FavoriteIcon from "@mui/icons-material/Favorite";

import CommandButton from "../../components/CommandButton";
import DialogBaseMapFavorite from "Features/baseMapFavorites/components/DialogBaseMapFavorite";

import useBaseMapFavorites from "Features/baseMapFavorites/hooks/useBaseMapFavorites";

// Heart of the commands toolbar: filled while the main base map is a
// favorite; opens the naming dialog the first time, the update one after.
// The annotations saved are the ones the toolbar's own query delivers for
// this base map (what the editor displays), minus « Masquer l'annotation ».
export default function ButtonFavoriteBaseMap({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  // strings

  const updateLabelS = "Mettre à jour le fond de plan favori";

  // data

  const favorites = useBaseMapFavorites();
  const hiddenIdSet = useSelector(selectUserHiddenAnnotationIdSet);

  // state

  // snapshot of what the dialog works on, taken at the click
  const [dialogProps, setDialogProps] = useState(null);

  // helpers

  const baseMapId = ctx.baseMap?.id;
  const favorite =
    (baseMapId && favorites?.find((f) => f.sourceBaseMapId === baseMapId)) ||
    null;

  // handlers

  function handleClick() {
    if (!baseMapId) return;
    setDialogProps({
      baseMap: { id: baseMapId, name: ctx.baseMap.name },
      favorite,
      scopeId: ctx.selectedScopeId ?? null,
      visibleAnnotationIds: (ctx.annotations ?? [])
        .filter((a) => a?.baseMapId === baseMapId && !a.hidden)
        .map((a) => a.id),
      hiddenAnnotationIds: hiddenIdSet ? [...hiddenIdSet] : [],
    });
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={favorite ? updateLabelS : command.label}
        Icon={favorite ? FavoriteIcon : command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={state}
        onClick={handleClick}
      />
      {dialogProps && (
        <DialogBaseMapFavorite
          {...dialogProps}
          onClose={() => setDialogProps(null)}
        />
      )}
    </>
  );
}
