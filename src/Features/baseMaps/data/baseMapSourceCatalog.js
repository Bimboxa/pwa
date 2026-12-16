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
  {
    key: "BLANK_PAGE",
    label: "Page blanche",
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
