import { useSelector } from "react-redux";

const EMPTY = [];
const DEFAULT_NAME = "Personnage";

// Outfits of the character offered by the organisation's configuration
// (appConfig.features.scaleFigures.items, resolved by resolveAppConfig:
// only the items whose image exists, with `imageUrl`).
export const selectScaleFigures = (state) =>
  state.appConfig.value?.features?.scaleFigures?.items ?? EMPTY;

// Single name of the character (appConfig.features.scaleFigures.label): the
// items are its outfits, they carry no name of their own.
export const selectScaleFigureName = (state) =>
  state.appConfig.value?.features?.scaleFigures?.label || DEFAULT_NAME;

export default function useScaleFigures() {
  return useSelector(selectScaleFigures);
}

export function useScaleFigureName() {
  return useSelector(selectScaleFigureName);
}
