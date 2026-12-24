import { IconButton, Tooltip } from "@mui/material";
import BugReportIcon from "@mui/icons-material/BugReport";
import DataObjectIcon from "@mui/icons-material/DataObject";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";
import SectionComments from "./SectionComments";

import useCommentListings from "../hooks/useCommentListings";
import useComments from "../hooks/useComments";
import exportCommentsConfigurationSeedService from "../services/exportCommentsConfigurationSeedService";

// Left drawer of the Infos module: the header (debug / configuration seed
// copies) over the infos management shared with the "Infos" side of the
// popper (SectionComments — listings block, creation buttons, infos of the
// displayed listing reordered by drag and drop).
export default function PanelComments() {
  // strings

  const titleS = "Infos";
  const copyDebugS = "Copier les données des infos (debug)";
  const copySeedS = "Copier comme modèle de configuration";

  // data

  const { commentListings, selectedListing, loading } = useCommentListings();
  const comments = useComments({ listingId: selectedListing?.id });

  // helpers

  const debugButtonSx = {
    flexShrink: 0,
    my: -0.5,
    color: "text.disabled",
    opacity: 0.4,
    "&:hover": { opacity: 1, bgcolor: "action.hover" },
  };

  // handlers

  function handleCopyDebug() {
    const data = JSON.stringify(
      { listing: selectedListing, comments },
      null,
      2
    );
    navigator.clipboard.writeText(data);
  }

  // the listing as the `comments` section of a Krto configuration (ids
  // replaced by keys)
  async function handleCopySeed() {
    const seed = await exportCommentsConfigurationSeedService({
      listing: selectedListing,
      comments,
    });
    if (!seed) return;
    await navigator.clipboard.writeText(JSON.stringify(seed, null, 2));
    if (seed.warnings.length) {
      console.warn("[comments] configuration seed warnings", seed.warnings);
      window.alert(
        `Modèle copié avec ${seed.warnings.length} référence(s) sans clé :\n\n${seed.warnings.join("\n")}`
      );
    }
  }

  // render

  return (
    <BoxFlexVStretch
      sx={{
        height: 1,
        bgcolor: "background.default",
        borderRight: "1px solid",
        borderColor: "divider",
      }}
    >
      <LeftDrawerPanelHeader
        title={titleS}
        actions={
          selectedListing && (
            <>
              <Tooltip title={copySeedS}>
                <IconButton
                  size="small"
                  onClick={handleCopySeed}
                  sx={debugButtonSx}
                >
                  <DataObjectIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
              <Tooltip title={copyDebugS}>
                <IconButton
                  size="small"
                  onClick={handleCopyDebug}
                  sx={debugButtonSx}
                >
                  <BugReportIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </>
          )
        }
      />

      <SectionComments
        commentListings={commentListings}
        selectedListing={selectedListing}
        comments={comments}
        loading={loading}
      />
    </BoxFlexVStretch>
  );
}
