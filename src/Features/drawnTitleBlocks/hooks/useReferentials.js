import { useMemo } from "react";

import { useLiveQuery } from "dexie-react-hooks";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useDataMapping from "Features/appConfig/hooks/useDataMapping";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";

import {
  getBuiltInReferentialOverrides,
  listReferentials,
} from "../services/drawnTitleBlocksDb";
import {
  BUILT_IN_REFERENTIALS,
  REFERENTIAL_GROUP_ORGANISATION,
  REFERENTIAL_GROUP_PROJECT,
  getOrganisationReferentialKey,
} from "../constants/titleBlockContent";
import getBuiltInReferentialLabels from "../utils/getBuiltInReferentialLabels";

// Every referential a text template can point to, with its current value:
// the organisation rows (device-local db) then the ones read from the
// selected project / scope / user. Project labels follow the organisation
// vocabulary (appConfig strings) and the type of the project; a built-in
// value can be overridden on the device (user name).
// Returns { items: [{key, label, group, value, sourceValue}], valuesByKey }.
export default function useReferentials() {
  // data

  const organisationRows = useLiveQuery(() => listReferentials(), []);
  const overrides = useLiveQuery(() => getBuiltInReferentialOverrides(), []);
  const { object: mapping } = useDataMapping();
  const appConfig = useAppConfig();
  const { value: project } = useSelectedProject();

  // helpers

  const projectName = mapping.projectName ?? "";
  const projectClientRef = mapping.projectClientRef ?? "";
  const scopeName = mapping.scopeName ?? "";
  const userName = mapping.authorName ?? "";
  const projectType = project?.type;
  const strings = appConfig?.strings;

  return useMemo(() => {
    const builtInValues = {
      "project.name": projectName,
      "project.clientRef": projectClientRef,
      "scope.name": scopeName,
      "user.name": userName,
    };
    const { projectGroup, labelsByKey } = getBuiltInReferentialLabels({
      appConfig: { strings },
      project: { type: projectType },
    });
    const items = [
      ...(organisationRows ?? []).map((row) => ({
        key: getOrganisationReferentialKey(row.id),
        label: row.label || "Sans nom",
        group: REFERENTIAL_GROUP_ORGANISATION,
        value: row.value ?? "",
      })),
      ...BUILT_IN_REFERENTIALS.map((item) => {
        const sourceValue = builtInValues[item.key] ?? "";
        return {
          ...item,
          label: labelsByKey[item.key] ?? item.label,
          group:
            item.group === REFERENTIAL_GROUP_PROJECT
              ? projectGroup
              : item.group,
          groupKey: item.group,
          value: overrides?.[item.key] || sourceValue,
          sourceValue,
        };
      }),
    ];
    const valuesByKey = {};
    items.forEach((item) => (valuesByKey[item.key] = item.value));
    return { items, valuesByKey };
  }, [
    organisationRows,
    overrides,
    projectName,
    projectClientRef,
    scopeName,
    userName,
    projectType,
    strings,
  ]);
}
