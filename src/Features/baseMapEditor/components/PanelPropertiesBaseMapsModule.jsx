import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import HeaderPanelPropertiesModule from "Features/viewers/components/HeaderPanelPropertiesModule";
import SectionModuleDescription from "Features/viewers/components/SectionModuleDescription";
import SectionBaseMapsImageMode from "Features/baseMaps/components/SectionBaseMapsImageMode";
import PanelBaseMapProperties from "Features/baseMaps/components/PanelBaseMapProperties";

// ---------------------------------------------------------------------------
// PanelPropertiesBaseMapsModule — default properties panel of the Fonds de
// plan module (empty selection): the properties of the main base map (the
// one highlighted in the base maps list). Without any base map: what the
// module is for and the global display of the base map images.
// ---------------------------------------------------------------------------

export default function PanelPropertiesBaseMapsModule() {
  // data

  const { value: selectedScope } = useSelectedScope();
  const mainBaseMap = useMainBaseMap();

  // helpers

  const titleS = selectedScope?.name ?? "-";

  // render

  if (mainBaseMap) return <PanelBaseMapProperties isModuleRoot />;

  return (
    <BoxFlexVStretch sx={{ height: "100%" }}>
      <HeaderPanelPropertiesModule moduleKey="BASE_MAPS" title={titleS} />

      <BoxFlexVStretch sx={{ overflow: "auto", gap: 1, p: 1 }}>
        <SectionModuleDescription moduleKey="BASE_MAPS" />

        <SectionBaseMapsImageMode />
      </BoxFlexVStretch>
    </BoxFlexVStretch>
  );
}
