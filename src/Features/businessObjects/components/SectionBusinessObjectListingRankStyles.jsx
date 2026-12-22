import {
  Box,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { FormatBold } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import {
  DEFAULT_RANK_STYLES,
  RANK_BG_TONES,
  RANK_TEXT_TONES,
  getRankRowStyle,
  normalizeRankStyles,
  setRankStyle,
} from "../utils/businessObjectRankStyles";

// compact buttons: a rank fits on one line of the properties panel
const toggleButtonSx = { p: 0.25, minWidth: 24, height: 26 };

// « Style par rang » section of a business-object listing's properties: the
// row style of each tree rank (bold, grey tone of the row background, black
// or grey text — listing.rankStyles, utils/businessObjectRankStyles.js).
// Switched off: the default display of the tree. Each rank shows a preview
// of its row.
// onChange(rankStyles | null): the host stores the value on the listing.
export default function SectionBusinessObjectListingRankStyles({
  listing,
  disabled = false,
  onChange,
}) {
  // strings

  const titleS = "Style par rang";
  const captionS =
    "Mise en forme des lignes selon leur niveau dans l'arborescence. Les niveaux suivants reprennent le style du dernier rang.";
  const boldS = "Gras";
  const bgS = "Fond de la ligne";
  const textS = "Couleur du texte";
  const rankS = "Rang";

  // data

  const rankStyles = normalizeRankStyles(listing?.rankStyles);
  const enabled = Boolean(rankStyles);

  // handlers

  function handleToggle(e) {
    onChange(e.target.checked ? DEFAULT_RANK_STYLES : null);
  }

  function handlePatch(rank, patch) {
    onChange(setRankStyle(rankStyles, rank, patch));
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ p: 1 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <WhiteSectionTitle>{titleS}</WhiteSectionTitle>
          <Switch
            size="small"
            checked={enabled}
            disabled={disabled}
            onChange={handleToggle}
            inputProps={{ "aria-label": titleS }}
          />
        </Box>
        <Typography
          variant="caption"
          sx={{ display: "block", color: "text.secondary" }}
        >
          {captionS}
        </Typography>

        {enabled &&
          rankStyles.map((style, index) => {
            const rank = index + 1;
            const rowStyle = getRankRowStyle(rankStyles, rank);
            return (
              <Box
                key={rank}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  mt: 1,
                }}
              >
                {/* preview of the row */}
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    px: 0.75,
                    py: 0.5,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 1,
                    bgcolor: rowStyle.bgcolor,
                  }}
                >
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{
                      color: rowStyle.color,
                      fontWeight: rowStyle.bold ? 700 : 400,
                    }}
                  >
                    {`${rankS} ${rank}`}
                  </Typography>
                </Box>

                <Tooltip title={boldS}>
                  <ToggleButton
                    value="bold"
                    size="small"
                    selected={style.bold}
                    disabled={disabled}
                    onChange={() => handlePatch(rank, { bold: !style.bold })}
                    aria-label={boldS}
                    sx={toggleButtonSx}
                  >
                    <FormatBold sx={{ fontSize: 18 }} />
                  </ToggleButton>
                </Tooltip>

                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={style.bgTone}
                  disabled={disabled}
                  onChange={(_, bgTone) =>
                    bgTone && handlePatch(rank, { bgTone })
                  }
                  aria-label={bgS}
                >
                  {RANK_BG_TONES.map((tone) => (
                    <ToggleButton
                      key={tone.key}
                      value={tone.key}
                      title={`${bgS} : ${tone.label}`}
                      sx={toggleButtonSx}
                    >
                      <Box
                        sx={{
                          width: 12,
                          height: 12,
                          borderRadius: "2px",
                          border: "1px solid",
                          borderColor: "grey.400",
                          bgcolor: tone.color,
                        }}
                      />
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>

                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={style.textTone}
                  disabled={disabled}
                  onChange={(_, textTone) =>
                    textTone && handlePatch(rank, { textTone })
                  }
                  aria-label={textS}
                >
                  {RANK_TEXT_TONES.map((tone) => (
                    <ToggleButton
                      key={tone.key}
                      value={tone.key}
                      title={`${textS} : ${tone.label}`}
                      sx={toggleButtonSx}
                    >
                      <Typography
                        variant="body2"
                        sx={{ color: tone.color, fontWeight: 700 }}
                      >
                        A
                      </Typography>
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>
            );
          })}
      </Box>
    </WhiteSectionGeneric>
  );
}
