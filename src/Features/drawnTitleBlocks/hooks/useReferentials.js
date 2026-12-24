import { useMemo } from "react";

import { useLiveQuery } from "dexie-react-hooks";

import useDataMapping from "Features/appConfig/hooks/useDataMapping";

import { listReferentials } from "../services/drawnTitleBlocksDb";
import {
  BUILT_IN_REFERENTIALS,
  REFERENTIAL_GROUP_ORGANISATION,
  getOrganisationReferentialKey,
} from "../constants/titleBlockContent";

// Every referential a text template can point to, with its current value:
// the organisation rows (device-local db) then the ones read from the
// selected project / scope / user.
// Returns { items: [{key, label, group, value}], valuesByKey }.
export default function useReferentials() {
  // data

  const organisationRows = useLiveQuery(() => listReferentials(), []);
  const { object: mapping } = useDataMapping();

  // helpers

  const projectName = mapping.projectName ?? "";
  const projectClientRef = mapping.projectClientRef ?? "";
  const scopeName = mapping.scopeName ?? "";
  const userName = mapping.authorName ?? "";

  return useMemo(() => {
    const builtInValues = {
      "project.name": projectName,
      "project.clientRef": projectClientRef,
      "scope.name": scopeName,
      "user.name": userName,
    };
    const items = [
      ...(organisationRows ?? []).map((row) => ({
        key: getOrganisationReferentialKey(row.id),
        label: row.label || "Sans nom",
        group: REFERENTIAL_GROUP_ORGANISATION,
        value: row.value ?? "",
      })),
      ...BUILT_IN_REFERENTIALS.map((item) => ({
        ...item,
        value: builtInValues[item.key] ?? "",
      })),
    ];
    const valuesByKey = {};
    items.forEach((item) => (valuesByKey[item.key] = item.value));
    return { items, valuesByKey };
  }, [organisationRows, projectName, projectClientRef, scopeName, userName]);
}
