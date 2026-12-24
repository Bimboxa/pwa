import useNomenclaturesSync from "Features/annotationNomenclatures/hooks/useNomenclaturesSync";

// Mount point of the nomenclature ↔ annotation templates sync — a component
// of its own so the live query never re-renders the layout.
export default function NomenclaturesSync() {
  useNomenclaturesSync();

  // render

  return null;
}
