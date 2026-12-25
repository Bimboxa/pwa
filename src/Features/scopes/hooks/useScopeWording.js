import { useMemo } from "react";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import getScopeWording from "../utils/getScopeWording";

export default function useScopeWording() {
  const appConfig = useAppConfig();
  return useMemo(() => getScopeWording(appConfig), [appConfig]);
}
