import { ListSubheader, MenuItem, Select } from "@mui/material";

import useReferentials from "../hooks/useReferentials";

// Select of a referential (organisation / project / user value), grouped.
export default function SelectReferential({ value, onChange, sx }) {
  // data

  const { items } = useReferentials();

  // helpers

  const hasKey = items.some((item) => item.key === value);
  const groups = [...new Set(items.map((item) => item.group))];

  // render

  return (
    <Select
      size="small"
      displayEmpty
      value={hasKey ? value : ""}
      onChange={(e) => onChange(e.target.value)}
      sx={sx}
    >
      {groups.flatMap((group) => [
        <ListSubheader key={`group-${group}`}>{group}</ListSubheader>,
        ...items
          .filter((item) => item.group === group)
          .map((item) => (
            <MenuItem key={item.key} value={item.key}>
              {item.label}
            </MenuItem>
          )),
      ])}
    </Select>
  );
}
