import { useLiveQuery } from "dexie-react-hooks";

import { Box, Button, IconButton, InputBase, Typography } from "@mui/material";
import { Add, DeleteOutline } from "@mui/icons-material";

import PageConfigLayout from "Features/scopeConfig/components/PageConfigLayout";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";
import useUpdateProject from "Features/projects/hooks/useUpdateProject";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useUpdateScope from "Features/scopes/hooks/useUpdateScope";

import useReferentials from "../hooks/useReferentials";
import {
  createReferential,
  deleteReferential,
  listReferentials,
  setBuiltInReferentialOverride,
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
// are edited here (device-local). Project values are those of the current
// project / plan: editing one here renames the project / plan itself. The
// user name comes from the sign-in: editing it stores a device-local
// override (emptied = back to the sign-in name).
export default function PageReferentials() {
  // strings

  const titleS = "Référentiels";
  const subtitleS =
    "Valeurs reprises par les textes de type « Référentiel » (gabarits de texte), notamment dans les cartouches.";
  const addS = "Ajouter une valeur";
  const labelPlaceholderS = "Libellé";
  const valuePlaceholderS = "Valeur";
  const noProjectS = "Aucun projet ouvert";

  // data

  const organisationRows = useLiveQuery(() => listReferentials(), []);
  const { items } = useReferentials();
  const { value: project } = useSelectedProject();
  const { value: scope } = useSelectedScope();
  const updateProject = useUpdateProject();
  const updateScope = useUpdateScope();

  // helpers

  const builtInGroups = [REFERENTIAL_GROUP_PROJECT, REFERENTIAL_GROUP_USER];

  function canEdit(key) {
    if (key === "scope.name") return Boolean(scope?.id);
    if (key.startsWith("project.")) return Boolean(project?.id);
    return true;
  }

  // handlers

  function handleBuiltInBlur(item, e) {
    const value = e.target.value.trim();
    if (item.key === "user.name") {
      // same as the sign-in name = no override
      setBuiltInReferentialOverride(
        item.key,
        value === item.sourceValue ? "" : value
      );
      if (!value) e.target.value = item.sourceValue;
      return;
    }
    // a project / plan name cannot be emptied
    if (!value && item.key !== "project.clientRef") {
      e.target.value = item.value;
      return;
    }
    if (value === item.value) return;
    if (item.key === "project.name") {
      updateProject({ id: project.id, name: value });
    } else if (item.key === "project.clientRef") {
      updateProject({ id: project.id, clientRef: value });
    } else if (item.key === "scope.name") {
      updateScope({ id: scope.id, name: value });
    }
  }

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

      {builtInGroups.map((groupKey) => {
        const groupItems = items.filter((item) => item.groupKey === groupKey);
        return (
          <WhiteSectionGeneric key={groupKey}>
            <WhiteSectionTitle>{groupItems[0]?.group}</WhiteSectionTitle>
            {groupItems.map((item) => (
              <Box key={item.key} sx={rowSx}>
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
                  {item.label}
                </Typography>
                <InputBase
                  // remounted when the stored value changes elsewhere
                  key={item.value}
                  defaultValue={item.value}
                  placeholder={
                    canEdit(item.key) ? valuePlaceholderS : noProjectS
                  }
                  disabled={!canEdit(item.key)}
                  onBlur={(e) => handleBuiltInBlur(item, e)}
                  onKeyDown={stopKeys}
                  sx={inputSx}
                />
              </Box>
            ))}
          </WhiteSectionGeneric>
        );
      })}
    </PageConfigLayout>
  );
}
