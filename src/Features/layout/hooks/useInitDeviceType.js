import { useEffect } from "react";

import { useDispatch } from "react-redux";

import { setDeviceType } from "../layoutSlice";

import { useMediaQuery } from "@mui/material";

// A phone: a touch screen whose SMALL side is below the "sm" breakpoint. The
// test holds in portrait and in landscape (a phone in landscape is ~850px
// wide, a width-only test would switch it back to the desktop layout). A
// narrow desktop window (mouse) stays "DESKTOP": it gets the compact layout.
const PHONE_MEDIA_QUERY =
  "(pointer: coarse) and (max-width: 599.95px), (pointer: coarse) and (max-height: 599.95px)";

export default function useInitDeviceType() {
  const dispatch = useDispatch();

  const isPhone = useMediaQuery(PHONE_MEDIA_QUERY, { noSsr: true });

  useEffect(() => {
    dispatch(setDeviceType(isPhone ? "MOBILE" : "DESKTOP"));
  }, [dispatch, isPhone]);
}
