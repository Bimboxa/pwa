import { resolvePrintZone } from "Features/baseMaps/utils/printZone";
import { nanoid } from "@reduxjs/toolkit";
import ImageObject from "Features/images/js/ImageObject";
import getDateString from "Features/misc/utils/getDateString";
import { getDetailImageCacheKey } from "Features/baseMaps/services/detailBaseMapUtils";
import createWhitePageImage, {
  getWhitePageCacheKey,
  testIsWhitePageImage,
} from "Features/baseMaps/utils/createWhitePageImage";
import db from "App/db/db";
import editor from "App/editor";

function getImageCacheKey(image) {
  if (!image) return null;
  const base =
    image.fileName ||
    image.imageUrlClient ||
    image.imageUrlRemote ||
    image.url ||
    null;
  if (base && image.fileUpdatedAt) return `${base}@${image.fileUpdatedAt}`;
  return base;
}

// Loads the stored image of a record / a version from db.files.
// → ImageObject, or null when the file is not on this device.
//
// Shared between the concurrent hydrations: at page load dozens of hooks
// (useMainBaseMap, useBaseMaps…) hydrate the same base map before the first
// one has filled editor.baseMapsCache. Without this, each of them read the
// whole blob from IndexedDB and decoded the image on its own — seconds of
// load and several copies in memory for a large image (an orthomosaic).
const pendingStoredImageLoads = new Map();

function loadStoredImage(image) {
  const key = getImageCacheKey(image);
  const pending = pendingStoredImageLoads.get(key);
  if (pending) return pending;

  const load = (async () => {
    const fileRecord = await db.files.get(image.fileName);
    if (!fileRecord) return null;
    const { fileArrayBuffer, fileMime, fileName } = fileRecord;
    const file = new File([fileArrayBuffer], fileName, { type: fileMime });
    return ImageObject.create({
      imageFile: file,
      thumbnail: image.thumbnail,
    });
  })().finally(() => pendingStoredImageLoads.delete(key));

  pendingStoredImageLoads.set(key, load);
  return load;
}

// Image to draw for a stored image: the file, else its preview-only stand-in.
// A caller served by a load started by ANOTHER live query never read
// db.files itself: when the file is missing it runs a key-only count, so its
// own live query is still re-run when the file is attached again.
async function loadStoredImageOrPreview(image) {
  const loaded = await loadStoredImage(image);
  if (loaded) return loaded;
  await db.files.where("fileName").equals(image.fileName).count();
  return createPreviewOnlyImage(image);
}

// Stand-in image when the db.files row is missing on this device (the
// folder was hidden in the scope when the Krto was saved, so the zip shipped
// the row without its file — createKrtoZip): the inline low-res preview is
// drawn in the REAL image frame (imageSize from the record), so annotations
// stay aligned. Flagged isPreviewOnly: never cached, so the full image takes
// over as soon as the file is back (new version / replacement / import).
function createPreviewOnlyImage(image) {
  if (!image?.preview) return null;
  const previewImage = new ImageObject({
    fileName: image.fileName,
    fileSize: image.fileSize,
    imageSize: image.imageSize,
    imageUrlClient: image.preview,
    thumbnail: image.thumbnail,
  });
  previewImage.isPreviewOnly = true;
  return previewImage;
}

// White page base map (record.whitePage): its image has no file, it is
// synthesized in memory (a white sheet). Returns the createWhitePageImage
// args for a stored image, or null for a regular one.
function getWhitePageArgs(image) {
  if (!testIsWhitePageImage(image)) return null;
  return { imageSize: image.imageSize };
}

export default class BaseMap {
  constructor({
    id,
    createdAt,
    projectId,
    listingId,
    name,
    image,
    imageEnhanced,
    showEnhanced,
    meterByPx,
    latLng,
    // provenance of a satellite capture ({ mode, crs, bbox, … }) — read by
    // Features/geolocation (getBaseMapGeolocation)
    geo,
    opacity,
    opacityEnhanced,
    grayScale,
    mainAngleInDeg,
    rotation2D, // in deg
    // 3D placement (used by the threedEditor; see getBaseMapTransform).
    // - orientation: "HORIZONTAL" | "VERTICAL" (default HORIZONTAL = floor).
    // - angleDeg:    rotation around the scene's vertical axis (Three.js +Y).
    // - position:    {x, y, z} translation in Three.js coords.
    orientation,
    angleDeg,
    position,
    // Photo baseMap: a perspective photo (not an orthographic plan). Photo
    // baseMaps carry photoPlans (db.photoPlans) instead of a flat 3D plane.
    isPhoto,
    // Photo <-> flattened ("mise à plat") pairing: the photo points to its
    // rectified counterpart (which hides the photo in the baseMaps lists),
    // the flattened one points back to its source photo.
    flattenedBaseMapId,
    sourcePhotoBaseMapId,
    // Orthomosaic base map: assembled from several top-down photos. Its
    // unit orthophotos live in db.orthophotos (Features/orthophotos).
    isOrthophoto,
    // 3D reconstruction base map: a GLB rebuilt by an AI chat from photos or
    // a video (Features/reconstruction3d). `reconstruction3d` = {mediaType:
    // "VIDEO" | "PHOTOS", video: {fileName, srcFileName, durationS, width,
    // height, fileSize} | null}; its images live in db.reconstructionFrames.
    isReconstruction3d,
    reconstruction3d,
    // Detail baseMap: created from a PDF page dropped from the Resources
    // panel. Stores NO file in db.files: the image is rendered on the fly
    // from createdFrom = {type:"PDF_PAGE", pdfFileName, resourceId,
    // pageNumber, rotation, bboxInRatio, dpi, blueprintScale} and cached in
    // memory for the session. createdFrom is also written (provenance only)
    // by the baseMapCreator PDF flow, without isDetail.
    isDetail,
    createdFrom,
    // Blocks base map (Features/blocks): a white page hosting the member
    // annotations of the blocks. Belongs to no base map listing (listingId
    // null, like a detail) and its annotations only count through the block
    // instances.
    isBlocksBaseMap,
    // Short reference displayed in the DETAIL annotation bubbles linked to
    // this baseMap (e.g. "1", "A"). Editable on any baseMap.
    detailRef,
    // Scan base map (« Scène 3D »): the image is the top-down projection of
    // a photogrammetry scan whose mesh + height map live in the local-only
    // db.scene3dAssets — see docs/baseMaps/SCENE_3D_BASE_MAPS.md.
    scene3d,
    // Base map projected from a local point cloud (Scan 3D tool):
    // {resourceId, matrix} — the scan pose in the base map group frame, so
    // the 3D scan follows the base map (localScans/README.md).
    localScan,
    fromDXF,
    dxf,
    // Same provenance shape as `dxf`, for a base map imported from an SVG
    // (vectorImport/utils/vectorImportSource.js).
    fromSVG,
    svg,
    // Vectors read from the PDF page the base map was made of
    // (Features/pdfVectors), same reader as `dxf` / `svg`.
    pdf,
    // Print zone (« Zone d'impression »): { format, orientation, scale, x, y,
    // width, height } — sheet rect in REFERENCE image px, see
    // baseMaps/utils/printZone.js. null = resolved at read time (getPrintZone).
    printZone,
    // Clipping slab of the base map used as a 3D clipping plane (« Plan de
    // coupe »): { frontM, backM, toleranceM }, see
    // baseMapClipping/utils/getBaseMapClipping3d.js. null = defaults.
    clipping3d,
    // White page (« Page blanche »): {} marker of a base map created with
    // no image file — the image is synthesized at hydration, see
    // baseMaps/utils/createWhitePageImage.js.
    whitePage,
    // version system
    versions,
    refWidth,
    refHeight,
  }) {
    this.id = id;
    this.createdAt = createdAt;
    this.projectId = projectId;
    this.listingId = listingId;
    this.name = name;
    this.image = image;
    this.imageEnhanced = imageEnhanced;
    this.showEnhanced = showEnhanced;
    this.meterByPx = meterByPx;
    this.latLng = latLng;
    this.geo = geo;
    this.opacity = opacity;
    this.opacityEnhanced = opacityEnhanced;
    this.grayScale = grayScale;
    this.mainAngleInDeg = mainAngleInDeg;
    this.rotation2D = rotation2D;
    // 3D placement
    this.orientation = orientation;
    this.angleDeg = angleDeg;
    this.position = position;
    this.isPhoto = isPhoto;
    this.flattenedBaseMapId = flattenedBaseMapId;
    this.sourcePhotoBaseMapId = sourcePhotoBaseMapId;
    this.isOrthophoto = Boolean(isOrthophoto);
    this.isReconstruction3d = Boolean(isReconstruction3d);
    this.reconstruction3d = reconstruction3d ?? null;
    this.isDetail = isDetail;
    this.isBlocksBaseMap = Boolean(isBlocksBaseMap);
    this.createdFrom = createdFrom;
    this.detailRef = detailRef ?? null;
    this.printZone = printZone ?? null;
    this.whitePage = whitePage ?? null;
    this.scene3d = scene3d ?? null;
    this.localScan = localScan ?? null;
    this.clipping3d = clipping3d ?? null;
    this.fromDXF = Boolean(fromDXF);
    this.dxf = dxf ?? null;
    this.fromSVG = Boolean(fromSVG);
    this.svg = svg ?? null;
    this.pdf = pdf ?? null;
    // version system
    this.versions = versions || [];
    this.refWidth = refWidth || null;
    this.refHeight = refHeight || null;
  }

  // STATIC METHOD

  static async create({
    projectId,
    name,
    imageFile,
    image,
    imageEnhancedFile,
    imageEnhanced,
    showEnhanced,
    opacity,
    opacityEnhanced,
    grayScale,
    meterByPx,
    latLng,
    mainAngleInDeg,
    rotation2D,
  }) {
    const baseMap = new BaseMap({
      projectId,
      name,
      image,
      imageEnhanced,
      showEnhanced,
      opacity,
      opacityEnhanced,
      grayScale,
      meterByPx,
      latLng,
      mainAngleInDeg,
      rotation2D,
    });
    await baseMap.initialize({ imageFile, imageEnhancedFile });
    return baseMap;
  }

  static async createFromRecord(record, versions = [], options) {
    try {
      if (!record) return null;

      editor.baseMapsCache = editor.baseMapsCache || {};
      const cacheEntry = editor.baseMapsCache[record.id];

      // --- Detail baseMap: no stored file, image regenerated on the fly
      // from the source PDF (createdFrom) and cached for the session. ---
      if (record.isDetail && !record.image?.fileName) {
        const imageKey = getDetailImageCacheKey(record);
        let bmImage =
          cacheEntry?.imageKey === imageKey ? cacheEntry.image : null;
        // Bulk consumers (useBaseMaps joins) pass skipDetailRender: they only
        // need record-level data (imageSize, name), so an uncached detail
        // must not trigger a PDF render there.
        if (!bmImage && options?.skipDetailRender) {
          return new BaseMap({ ...record });
        }
        if (!bmImage) {
          // Dynamic import keeps pdfjs out of the base hydration path.
          const { default: renderDetailBaseMapImage } =
            await import("Features/baseMaps/services/renderDetailBaseMapImage");
          bmImage = await renderDetailBaseMapImage(record);
          if (bmImage) {
            editor.baseMapsCache[record.id] = {
              imageKey,
              image: bmImage,
              imageEnhancedKey: null,
              imageEnhanced: null,
            };
          }
        }
        // Fallback: thumbnail-only record image (getUrl() stays null until
        // the source PDF is available again).
        return new BaseMap({ ...record, image: bmImage ?? record.image });
      }

      // --- Version system: load ALL version images ---
      if (versions?.length > 0) {
        const cachedImages = cacheEntry?.versionImages || {};

        const hydratedVersions = await Promise.all(
          versions.map(async (v) => {
            const whitePageArgs = getWhitePageArgs(v.image);
            const key = whitePageArgs
              ? getWhitePageCacheKey(whitePageArgs)
              : getImageCacheKey(v.image);
            let loadedImage =
              cachedImages[v.id]?.key === key ? cachedImages[v.id].image : null;

            if (!loadedImage && whitePageArgs) {
              loadedImage = createWhitePageImage(whitePageArgs);
            } else if (!loadedImage && v.image?.fileName) {
              loadedImage = await loadStoredImageOrPreview(v.image);
            }

            // A preview-only image is not cached: the next live-query pass
            // retries db.files, so a re-attached file is picked up at once.
            cachedImages[v.id] = {
              key,
              image: loadedImage?.isPreviewOnly ? null : loadedImage,
            };
            return { ...v, image: loadedImage || v.image };
          })
        );

        editor.baseMapsCache[record.id] = { versionImages: cachedImages };

        const activeVersion =
          hydratedVersions.find((v) => v.isActive) || hydratedVersions[0];

        const baseMap = new BaseMap({
          ...record,
          versions: hydratedVersions,
          // Legacy fields: keep image from active version for backward compat
          image: activeVersion?.image,
        });

        return baseMap;
      }

      // --- Legacy path: image + imageEnhanced ---
      const whitePageArgs = getWhitePageArgs(record.image);
      const imageKey = whitePageArgs
        ? getWhitePageCacheKey(whitePageArgs)
        : getImageCacheKey(record.image);
      const imageEnhancedKey = getImageCacheKey(record.imageEnhanced);

      let bmImage =
        cacheEntry && cacheEntry.imageKey === imageKey
          ? cacheEntry.image
          : null;
      let bmImageEnhanced =
        cacheEntry && cacheEntry.imageEnhancedKey === imageEnhancedKey
          ? cacheEntry.imageEnhanced
          : null;

      if (!bmImage && whitePageArgs) {
        bmImage = createWhitePageImage(whitePageArgs);
      } else if (!bmImage && record?.image?.fileName) {
        bmImage = await loadStoredImageOrPreview(record.image);
      }

      if (!bmImageEnhanced && record?.imageEnhanced?.fileName) {
        const fileEnhancedRecord = await db.files.get(
          record.imageEnhanced.fileName
        );
        if (fileEnhancedRecord) {
          const { fileArrayBuffer, fileMime, fileName } = fileEnhancedRecord;
          const fileEnhanced = new File([fileArrayBuffer], fileName, {
            type: fileMime,
          });
          bmImageEnhanced = await ImageObject.create({
            imageFile: fileEnhanced,
            thumbnail: record.imageEnhanced.thumbnail,
          });
        }
      }

      editor.baseMapsCache[record.id] = {
        imageKey,
        imageEnhancedKey,
        image: bmImage?.isPreviewOnly ? null : bmImage,
        imageEnhanced: bmImageEnhanced,
      };

      const baseMap = new BaseMap({
        ...record,
        // No file and no preview: keep the record image (imageSize /
        // thumbnail stay usable, getUrl() stays null) like the versions path.
        image: bmImage ?? record.image,
        imageEnhanced: bmImageEnhanced,
      });

      return baseMap;
    } catch (e) {
      console.error("debug_0915 error createFromRecord", e);
      return null;
    }
  }

  // INIT

  async initialize({ imageFile, imageEnhancedFile }) {
    if (!this.id) this.id = nanoid();

    if (!this.createdAt) this.createdAt = getDateString(Date.now());

    // imageFile
    if (!this.image && imageFile) {
      this.image = await ImageObject.create({ imageFile: imageFile });
    }

    // imageEnhancedFile
    if (!this.imageEnhanced && imageEnhancedFile) {
      this.imageEnhanced = await ImageObject.create({
        imageFile: imageEnhancedFile,
      });
    }

    if (!this.name && this.image) this.name = this.image.fileName;
  }

  // GETTERS

  getActiveVersion = () => {
    if (this.versions?.length > 0) {
      return this.versions.find((v) => v.isActive) || this.versions[0];
    }
    return null;
  };

  getVersion = (versionId) => {
    if (versionId) {
      const v = this.versions?.find((v) => v.id === versionId);
      if (v) return v;
    }
    return this.getActiveVersion();
  };

  getVersionUrl = (versionId) => {
    const version = this.versions?.find((v) => v.id === versionId);
    if (!version) return null;
    const img = version.image;
    return img?.imageUrlClient ?? img?.imageUrlRemote;
  };

  getUrl = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      const img = activeVersion.image;
      return img?.imageUrlClient ?? img?.imageUrlRemote;
    }
    // Legacy fallback
    const imageToUse =
      this.showEnhanced && this.imageEnhanced ? this.imageEnhanced : this.image;
    return imageToUse?.imageUrlClient ?? imageToUse?.imageUrlRemote;
  };

  getThumbnail = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      return activeVersion.image?.thumbnail;
    }
    // Legacy fallback
    const imageToUse =
      this.showEnhanced && this.imageEnhanced ? this.imageEnhanced : this.image;
    return imageToUse?.thumbnail;
  };

  // The active image expects a db.files row that this device does not have
  // (hidden folder at save time, file not re-attached yet): drawn from the
  // inline preview when there is one, blank otherwise. Detail base maps
  // without a file are regenerated from their PDF — not a missing file.
  isFileMissing = () => {
    if (this.isDetail && !this.image?.fileName) return false;
    const activeVersion = this.getActiveVersion();
    const img = activeVersion ? activeVersion.image : this.image;
    if (!img?.fileName) return false;
    return Boolean(img.isPreviewOnly) || !this.getUrl();
  };

  // Whether the active image is a synthesized white page (no pixels to
  // process: the pixel tools are pointless on it). False once a real image
  // version is active, even on a base map created as a white page.
  isWhitePage = () => {
    const activeVersion = this.getActiveVersion();
    const img = activeVersion ? activeVersion.image : this.image;
    return Boolean(img?.isWhitePage);
  };

  // Whether the active image is the inline low-res preview (file missing).
  isPreviewOnly = () => {
    const activeVersion = this.getActiveVersion();
    const img = activeVersion ? activeVersion.image : this.image;
    return Boolean(img?.isPreviewOnly);
  };

  // Returns reference coordinate space (used for annotation resolution)
  getImageSize = () => {
    if (this.versions?.length > 0 && this.refWidth && this.refHeight) {
      return { width: this.refWidth, height: this.refHeight };
    }
    // Legacy fallback
    const imageToUse =
      this.showEnhanced && this.imageEnhanced ? this.imageEnhanced : this.image;
    return imageToUse?.imageSize;
  };

  // Returns the actual pixel dimensions of the active version's image
  getActiveImageSize = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      return activeVersion.image?.imageSize;
    }
    // Legacy fallback
    const imageToUse =
      this.showEnhanced && this.imageEnhanced ? this.imageEnhanced : this.image;
    return imageToUse?.imageSize;
  };

  getImageScale = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      return activeVersion.transform?.scale ?? 1;
    }
    // Legacy fallback
    let scale = 1;
    if (this.showEnhanced && this.imageEnhanced && this.image) {
      scale = this.imageEnhanced.imageSize.width / this.image.imageSize.width;
    }
    return scale;
  };

  getImageOffset = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      return {
        x: activeVersion.transform?.x ?? 0,
        y: activeVersion.transform?.y ?? 0,
      };
    }
    // Legacy fallback
    let offset = { x: 0, y: 0 };
    if (this.showEnhanced && this.imageEnhanced && this.image) {
      const scale = this.getImageScale();
      offset = {
        x:
          (this.image.imageSize.width -
            this.imageEnhanced.imageSize.width / scale) /
          2,
        y:
          (this.image.imageSize.height -
            this.imageEnhanced.imageSize.height / scale) /
          2,
      };
    }
    return offset;
  };

  getActiveVersionTransform = () => {
    const activeVersion = this.getActiveVersion();
    if (activeVersion) {
      return activeVersion.transform || { x: 0, y: 0, rotation: 0, scale: 1 };
    }
    return { x: 0, y: 0, rotation: 0, scale: 1 };
  };

  getMeterByPx = (options) => {
    const variant = options?.variant; // "imageEnhanced", "image"

    if (!this.meterByPx) return null;

    // if (this.showEnhanced && this.imageEnhanced && this.image || variant === "imageEnhanced") {
    //   return this.meterByPx * 1 / (this.imageEnhanced.imageSize.width / this.image.imageSize.width);
    // }
    return this.meterByPx;
  };

  // Print zone (« Zone d'impression »): the stored one, else the PDF page
  // sheet, else an A3 landscape sheet fitted to the image. null only without
  // an image size.
  getPrintZone = () => {
    return resolvePrintZone({
      printZone: this.printZone,
      createdFrom: this.createdFrom,
      imageSize: this.getImageSize(),
    });
  };

  // SERIALIZER

  toJSON() {
    const json = {
      id: this.id,
      createdAt: this.createdAt,
      projectId: this.projectId,
      name: this.name,
      meterByPx: this.meterByPx,
      opacity: this.opacity,
      grayScale: this.grayScale,
      latLng: this.latLng,
      geo: this.geo ?? null,
      mainAngleInDeg: this.mainAngleInDeg,
      rotation2D: this.rotation2D,
      printZone: this.printZone ?? null,
      whitePage: this.whitePage ?? null,
      scene3d: this.scene3d ?? null,
      localScan: this.localScan ?? null,
      clipping3d: this.clipping3d ?? null,
      isOrthophoto: this.isOrthophoto,
      isReconstruction3d: this.isReconstruction3d,
      reconstruction3d: this.reconstruction3d ?? null,
      fromDXF: this.fromDXF,
      dxf: this.dxf ?? null,
      fromSVG: this.fromSVG,
      svg: this.svg ?? null,
      pdf: this.pdf ?? null,
    };

    if (this.versions?.length > 0) {
      json.versions = this.versions.map((v) => ({
        ...v,
        image: v.image?.toJSON ? v.image.toJSON() : v.image,
      }));
      json.refWidth = this.refWidth;
      json.refHeight = this.refHeight;
    }

    // Legacy fields (kept for backward compat)
    json.image = this.image?.toJSON ? this.image.toJSON() : this.image;
    json.imageEnhanced = this.imageEnhanced?.toJSON
      ? this.imageEnhanced.toJSON()
      : this.imageEnhanced;
    json.showEnhanced = this.showEnhanced;
    json.opacityEnhanced = this.opacityEnhanced;

    return json;
  }

  toKonva = () => {
    const url = this.getUrl();
    const imageSize = this.getImageSize();
    return {
      id: this.id,
      url,
      width: imageSize?.width,
      height: imageSize?.height,
      nodeType: "MAP",
    };
  };
}
