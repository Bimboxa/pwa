import { useDispatch, useSelector } from "react-redux";

import { setOtherBaseMapsGreyed } from "Features/viewers/viewersSlice";

import { FilterBAndW } from "@mui/icons-material";

import ButtonBaseMapsGrid from "Features/baseMapsGrid/components/ButtonBaseMapsGrid";

// Bottom bar toggle of the Dessin module (SectionBaseMapsBottomBarControls,
// 2D and 3D editors): ON (default) greys the content of the OTHER displayed
// base maps — image and annotations — so the active base map stands out;
// OFF leaves it as is (viewers.otherBaseMapsGreyed, read by the 2D overlays
// of MainMapEditorV3, ImagesManager and ThreedSelectionDimmer).
export default function ButtonToggleOtherBaseMapsGreyed() {
  const dispatch = useDispatch();

  // strings

  const titleOnS = "Autres fonds de plan : grisés";
  const titleOffS = "Autres fonds de plan : intacts";

  // data

  const active = useSelector((s) => s.viewers.otherBaseMapsGreyed);

  // handlers

  function handleClick() {
    dispatch(setOtherBaseMapsGreyed(!active));
  }

  // render

  return (
    <ButtonBaseMapsGrid
      title={active ? titleOnS : titleOffS}
      icon={<FilterBAndW />}
      active={active}
      onClick={handleClick}
    />
  );
}
