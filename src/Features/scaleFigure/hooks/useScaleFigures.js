import { useSelector } from "react-redux";

const EMPTY = [];

// Characters offered by the organisation's configuration
// (appConfig.features.scaleFigures.items, resolved by resolveAppConfig:
// only the items whose image exists, with `imageUrl`).
export const selectScaleFigures = (state) =>
  state.appConfig.value?.features?.scaleFigures?.items ?? EMPTY;

export default function useScaleFigures() {
  return useSelector(selectScaleFigures);
}
