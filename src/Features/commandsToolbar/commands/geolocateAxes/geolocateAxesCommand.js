import PublicIcon from "@mui/icons-material/Public";

import ButtonGeolocateAxes from "./ButtonGeolocateAxes";
import { EDITOR_3D } from "../../constants/commandEditors";

// « Géolocaliser le repère » (3D): a dialog gives the user frame its GPS
// position and the compass bearing of its X axis, typed in or deduced from
// a geolocated base map (Features/geolocation). The geolocation is stored
// on the project, anchored on the world frame, so the values shown for the
// user frame follow it when it is moved, turned or reset.
export default {
  key: "GEOLOCATE_AXES",
  usesSelection: false,
  label: "Géolocaliser le repère",
  Icon: PublicIcon,
  Button: ButtonGeolocateAxes,
  editors: [EDITOR_3D],
  getState() {
    return { enabled: true };
  },
};
