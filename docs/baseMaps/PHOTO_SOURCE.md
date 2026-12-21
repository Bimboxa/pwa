# Base maps made from a photo (« Photo » source)

The « Photo » card of the base map creation section
(`SectionCreateBaseMapFullscreen`; « Prendre une photo » on a phone) creates a
regular image base map from one photo, with two steps chained right after the
pick in `DialogCreateBaseMapFromImage` (`isPhoto`):

1. « Redresser » — a quad placed on a real rectangle of the photographed
   surface removes the perspective (`Features/imageRectification`);
2. « Échelle » — 2 points + their real distance, on the rectified image.

Both can be skipped. The « Image » source opens the same dialog with the two
tools at rest and keeps no source.

## Storage

- The base map image is the rectified photo (the photo as shot when the
  rectification was skipped). No dedicated flag: it is neither `isPhoto`
  (perspective photo of `Features/photoPlans`, no flat plane in 3D) nor
  `isOrthophoto` (mosaic with its `db.orthophotos` rows).
- The photo as shot is a project resource: `kind: "PHOTO_SOURCE"`,
  `visibility: "PROJECT"`. Like the hand-dropped resources, its file does not
  ship in the Krto zip (only the row and its thumbnail do).
- `baseMap.createdFrom = { type: "PHOTO", resourceId, photoFileName, quad }` —
  `quad` = `[tl, tr, br, bl]` normalized `[0..1]` on the photo as shot, null
  when it was not rectified.

`SectionBaseMapSource` shows the « Source » row of the base map panel and
opens the photo in the Resources tool. « Régénérer depuis le PDF » is not
offered (`useRegenerateBaseMapEligibility`).
