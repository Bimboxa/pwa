import { useLiveQuery } from "dexie-react-hooks";

import { Box, Button, IconButton, InputBase, Typography } from "@mui/material";
import { Add, DeleteOutline } from "@mui/icons-material";

import PageConfigLayout from "Features/scopeConfig/components/PageConfigLayout";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import useReferentials from "../hooks/useReferentials";
import {
  createReferential,
  deleteReferential,
  listReferentials,
  updateReferential,
} from "../services/drawnTitleBlocksDb";
import {
  REFERENTIAL_GROUP_ORGANISATION,
  REFERENTIAL_GROUP_PROJECT,
  REFERENTIAL_GROUP_USER,
} from "../constants/titleBlockContent";

const rowSx = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  py: 0.5,
  px: 1,
  borderTop: (theme) => `1px solid ${theme.palette.divider}`,
};
const inputSx = { flex: 1, minWidth: 0, fontSize: 14 };

function stopKeys(e) {
  if (e.key === "Enter") e.target.blur();
  e.stopPropagation();
}

// "Généralités > Référentiels" page of the Configuration dialog: the values
// a text template of type « Référentiel » can point to. Organisation values
// are edited here (device-local); project and user values are read from the
// current project / plan / user.
export default function PageReferentials() {
  // strings

  const titleS = "Référentiels";
  const subtitleS =
    "Valeurs reprises par les textes de type « Référentiel » (gabarits de texte), notamment dans les cartouches.";
  const addS = "Ajouter une valeur";
  const labelPlaceholderS = "Libellé";
  const valuePlaceholderS = "Valeur";
  const emptyValueS = "—";

  // data

  const organisationRows = useLiveQuery(() => listReferentials(), []);
  const { items } = useReferentials();

  // helpers

  const readOnlyGroups = [REFERENTIAL_GROUP_PROJECT, REFERENTIAL_GROUP_USER];

  // render

  return (
    <PageConfigLayout title={titleS} subtitle={subtitleS}>
      <WhiteSectionGeneric>
        <WhiteSectionTitle>{REFERENTIAL_GROUP_ORGANISATION}</WhiteSectionTitle>
        {(organisationRows ?? []).map((row) => (
          <Box key={row.id} sx={rowSx}>
            <InputBase
              defaultValue={row.label}
              placeholder={labelPlaceholderS}
              onBlur={(e) =>
                updateReferential(row.id, { label: e.target.value })
              }
              onKeyDown={stopKeys}
              sx={{ ...inputSx, fontWeight: 600 }}
            />
            <InputBase
              defaultValue={row.value}
              placeholder={valuePlaceholderS}
              onBlur={(e) =>
                updateReferential(row.id, { value: e.target.value })
              }
              onKeyDown={stopKeys}
              sx={inputSx}
            />
            <IconButton size="small" onClick={() => deleteReferential(row.id)}>
              <DeleteOutline fontSize="small" />
            </IconButton>
          </Box>
        ))}
        <Box sx={{ p: 1 }}>
          <Button
            size="small"
            startIcon={<Add />}
            onClick={() => createReferential()}
            sx={{ textTransform: "none" }}
          >
            {addS}
          </Button>
        </Box>
      </WhiteSectionGeneric>

      {readOnlyGroups.map((group) => (
        <WhiteSectionGeneric key={group}>
          <WhiteSectionTitle>{group}</WhiteSectionTitle>
          {items
            .filter((item) => item.group === group)
            .map((item) => (
              <Box key={item.key} sx={rowSx}>
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
                  {item.label}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ flex: 1 }}
                  noWrap
                >
                  {item.value || emptyValueS}
                </Typography>
              </Box>
            ))}
        </WhiteSectionGeneric>
      ))}
    </PageConfigLayout>
  );
}
