// Small derived images, always rendered from lossless pixels (master or
// master + logo), never from the exported JPG: the gallery WebP thumbnail and
// the tiny JPEG embedded in EXIF IFD1 (real phones always embed one).
import sharp, { type Sharp } from "sharp"

export type RawImage = {
  data: Buffer
  width: number
  height: number
  channels: 1 | 2 | 3 | 4
}

export const THUMB_MAX_EDGE = 512
export const EXIF_THUMB_MAX_EDGE = 160

function fromRaw(img: RawImage): Sharp {
  return sharp(img.data, {
    raw: { width: img.width, height: img.height, channels: img.channels },
  })
}

/** Gallery thumbnail: WebP, longest edge <= 512, no metadata. */
export async function renderWebpThumb(img: RawImage): Promise<Buffer> {
  return fromRaw(img)
    .resize(THUMB_MAX_EDGE, THUMB_MAX_EDGE, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82, effort: 4 })
    .toBuffer()
}

/** EXIF IFD1 thumbnail: baseline JPEG, longest edge 160, white background. */
export async function renderExifThumb(img: RawImage): Promise<Buffer> {
  return fromRaw(img)
    .resize(EXIF_THUMB_MAX_EDGE, EXIF_THUMB_MAX_EDGE, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 75, chromaSubsampling: "4:2:0" })
    .toBuffer()
}
