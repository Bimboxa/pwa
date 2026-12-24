// Sources offered by the baseMap creation section
// (SectionCreateBaseMapFullscreen cards + drop zone), all always available.
// `fileBased` sources feed the drop zone (accepted extensions + formats line).
const BASE_MAP_SOURCE_CATALOG = [
  {
    key: "DXF",
    label: "Fichier DXF",
    fileBased: true,
    extensions: [".dxf"],
    formats: ["DXF"],
  },
  {
    key: "SVG",
    label: "Fichier SVG",
    fileBased: true,
    extensions: [".svg"],
    formats: ["SVG"],
  },
  {
    key: "DWG",
    label: "Fichier DWG",
    fileBased: true,
    extensions: [".dwg"],
    formats: ["DWG"],
  },
  {
    key: "PDF",
    label: "PDF",
    fileBased: true,
    extensions: [".pdf"],
    formats: ["PDF"],
  },
  {
    key: "IMAGE",
    label: "Image",
    fileBased: true,
    extensions: [".png", ".jpg", ".jpeg"],
    formats: ["JPG", "PNG"],
  },
  // Photo of a plan / of the site: an image whose perspective is rectified
  // and scale set right after the pick. The photo as shot is kept in the
  // resources (baseMap.createdFrom = { type: "PHOTO", resourceId, quad }).
  // Not file based: a dropped image goes through the « Image » source.
  {
    key: "PHOTO",
    label: "Photo",
  },
  {
    key: "BLANK_PAGE",
    label: "Page blanche",
  },
  // A base map with its own data, in one file: the base map (a white page,
  // or its picture) and the annotations drawn on it. Written by the Export
  // tool (« Plan de repérage » card), see docs/baseMaps/REPERAGE_PLAN_FILE.md.
  {
    key: "REPERAGE_PLAN",
    label: "Plan de repérage",
    fileBased: true,
    extensions: [".zip"],
    formats: ["ZIP"],
  },
  // Empty orthomosaic (baseMap.isOrthophoto): the photos are added from the
  // Orthophotos tool, see docs/baseMaps/ORTHOPHOTOS.md.
  {
    key: "ORTHOPHOTO",
    label: "Orthophoto",
  },
  // Empty 3D reconstruction (baseMap.isReconstruction3d): the photos or the
  // video are added from the Reconstruction 3D tool, see
  // docs/baseMaps/RECONSTRUCTION_3D.md.
  {
    key: "RECONSTRUCTION_3D",
    label: "Reconstruction 3D",
  },
  {
    key: "SATELLITE",
    label: "Image satellite",
  },
  {
    key: "SCENE_3D",
    label: "Scène 3D",
    fileBased: true,
    extensions: [".ply", ".laz", ".las", ".glb"],
    formats: ["PLY", "LAZ", "GLB"],
  },
];

export default BASE_MAP_SOURCE_CATALOG;
