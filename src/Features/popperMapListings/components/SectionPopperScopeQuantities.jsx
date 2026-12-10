import { Box, Typography } from "@mui/material";

import BusinessObjectsTree from "Features/businessObjects/components/BusinessObjectsTree";

import activeListingCardSx from "../utils/activeListingCardSx";

// "Quantités" side of PopperMapListings (SCOPE module): recap of the
// quantities lists of the scope, like the objects side of the Quantités
// module but read-only — every list one under the other, its whole tree
// expanded (BusinessObjectsTree `expanded`), no creation / edition / linking
// action. `listings`: [{listing, count}] (useScopeQuantityListings).
// `baseMapIds`: the base maps taking part in the quantities (the popper's
// chips, BandQuantitiesBaseMaps) — the trees only count their annotations.
export default function SectionPopperScopeQuantities({ listings, baseMapIds }) {
  // render

  return (
    <Box
      sx={{
        overflowY: "auto",
        flex: 1,
        minHeight: 0,
        py: 1,
        display: "flex",
        flexDirection: "column",
        gap: 1,
        bgcolor: "background.default",
      }}
    >
      {listings.map(({ listing, count }) => (
        <Box
          key={listing.id}
          sx={{
            mx: 1,
            flexShrink: 0,
            overflow: "clip",
            ...activeListingCardSx("secondary.main"),
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              px: 1.5,
              py: 0.75,
              bgcolor: "panel.sectionBg",
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            <Typography
              variant="body2"
              noWrap
              sx={{ flex: 1, minWidth: 0, fontWeight: 700 }}
            >
              {listing.name ?? listing.label ?? ""}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontFamily: "monospace",
                fontWeight: 600,
                color: "secondary.main",
              }}
            >
              {count}
            </Typography>
          </Box>
          <BusinessObjectsTree
            listing={listing}
            readOnly
            expanded
            filterByBaseMapIds={baseMapIds}
          />
        </Box>
      ))}
    </Box>
  );
}
