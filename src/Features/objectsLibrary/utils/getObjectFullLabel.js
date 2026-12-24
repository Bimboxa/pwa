// Full name of a library object: the main label plus its variant when the
// manifest declares one — "PPM" + "Camion grue" → "PPM — Camion grue". The card
// shows the two parts stacked (label + subtitle); this is the one-line form,
// used where the object must stay identifiable on its own (the "gabarit déjà
// présent" dialog).
//
// NOT for the created annotation template's label: that one keeps the main
// label only.
export default function getObjectFullLabel(object) {
  if (!object) return "";
  const label = object.label ?? "";
  return object.labelVariant ? `${label} — ${object.labelVariant}` : label;
}
