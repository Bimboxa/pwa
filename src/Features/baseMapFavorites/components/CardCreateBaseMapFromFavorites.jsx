import { useState } from "react";

import { Button } from "@mui/material";

import CardCreateBaseMapOption from "Features/baseMaps/components/CardCreateBaseMapOption";
import DialogCreateBaseMapFromFavorite from "./DialogCreateBaseMapFromFavorite";
import IllustrationFavoriteBaseMap from "./IllustrationFavoriteBaseMap";

import useBaseMapFavorites from "../hooks/useBaseMapFavorites";

// « Favoris » card of the base map creation section: opens the list of the
// favorite base maps. Not rendered while the device has no favorite.
// `listing`: target base maps folder of the section.
export default function CardCreateBaseMapFromFavorites({
  listing,
  fullWidth,
  onCreated,
}) {
  // strings

  const titleS = "Favoris";
  const subtitleS = "Fond de plan, annotations et gabarits";
  const chooseS = "Choisir…";

  // data

  const favorites = useBaseMapFavorites();

  // state

  const [open, setOpen] = useState(false);

  // render

  if (!favorites?.length && !open) return null;

  return (
    <>
      <CardCreateBaseMapOption
        fullWidth={fullWidth}
        title={titleS}
        subtitle={subtitleS}
        badge={favorites?.length ? String(favorites.length) : undefined}
        illustration={<IllustrationFavoriteBaseMap />}
        actions={
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            onClick={() => setOpen(true)}
          >
            {chooseS}
          </Button>
        }
      />
      {open && (
        <DialogCreateBaseMapFromFavorite
          listing={listing}
          onClose={() => setOpen(false)}
          onCreated={onCreated}
        />
      )}
    </>
  );
}
