import { useDispatch, useSelector } from "react-redux";

import { setOpenedPanel } from "Features/listings/listingsSlice";

import { Box } from "@mui/material";

import PanelListingContainer from "Features/listings/components/PanelListingContainer";
import ButtonCloseLeftPanel from "./ButtonCloseLeftPanel";
import VerticalSelectorListing from "Features/listings/components/VerticalSelectorListing";
import VerticalBarInLeftPanel from "./VerticalBarInLeftPanel";
import { isBusinessObjectsModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";
import { isPluginModuleKey } from "Features/plugins/utils/pluginKeys";

export default function LeftPanel() {
  const dispatch = useDispatch();

  // data

  const openLeftPanel = useSelector((s) => s.leftPanel.openLeftPanel);
  const panelWidth = useSelector((s) => s.leftPanel.width);
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);

  // helpers

  let width = openLeftPanel ? panelWidth : 0;
  if (selectedViewerKey === "MAP") width = 0;
  if (selectedViewerKey === "PHOTOS") width = 0;
  if (selectedViewerKey === "THREED") width = 0;
  if (selectedViewerKey === "MESHES") width = 0;
  if (selectedViewerKey === "POINT_OF_VIEW") width = 0;
  if (selectedViewerKey === "TABLE") width = 0;
  if (selectedViewerKey === "PORTFOLIO") width = 0;
  if (selectedViewerKey === "BASE_MAPS") width = 0;
  if (selectedViewerKey === "ZONES") width = 0;
  if (selectedViewerKey === "COMMENTS") width = 0;
  if (isBusinessObjectsModuleKey(selectedViewerKey)) width = 0;
  if (selectedViewerKey === "SCOPE") width = 0;
  if (selectedViewerKey === "ADMIN") width = 0;
  if (isPluginModuleKey(selectedViewerKey)) width = 0;

  // handler

  function handleSeeAllClick() {
    console.log("handleSeeAllClick");
    dispatch(setOpenedPanel("LISTING_SELECTOR"));
  }

  // render

  return (
    <Box sx={{ display: "flex", zIndex: 2 }}>
      {selectedViewerKey !== "MAP" && selectedViewerKey !== "PHOTOS" && selectedViewerKey !== "THREED" && selectedViewerKey !== "MESHES" && selectedViewerKey !== "POINT_OF_VIEW" && selectedViewerKey !== "PORTFOLIO" && selectedViewerKey !== "BASE_MAPS" && selectedViewerKey !== "ZONES" && selectedViewerKey !== "COMMENTS" && !isBusinessObjectsModuleKey(selectedViewerKey) && selectedViewerKey !== "SCOPE" && selectedViewerKey !== "ADMIN" && !isPluginModuleKey(selectedViewerKey) && (
        <VerticalBarInLeftPanel>
          <VerticalSelectorListing onSeeAllClick={handleSeeAllClick} />
        </VerticalBarInLeftPanel>
      )}
      <Box
        sx={{
          width,
          minWidth: width,
          //borderRight: "1px solid #ccc",
          display: openLeftPanel ? "flex" : "none",
          flexDirection: "column",
          minHeight: 0,
          height: 1,
          position: "relative",
        }}
      >
        {width > 0 && <PanelListingContainer />}
        {/* <Box
          sx={{
            position: "absolute",
            top: 0,
            right: 0,
            transform: "translateX(100%)",
            zIndex: 1000,
          }}
        >
          <ButtonCloseLeftPanel />
        </Box> */}
      </Box>
    </Box>
  );
}
