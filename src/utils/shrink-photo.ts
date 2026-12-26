export type PhotoProblem = 'type' | 'size'

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_PHOTO_BYTES = 25 * 1024 * 1024
const MAX_PIXELS = 4_000_000
const MAX_SIDE = 4096
const JPEG_QUALITY = 0.85

/** Returns the reason to reject the photo, or `null` when the photo is permitted. */
export function checkPhoto(photo: { type: string; size: number }): PhotoProblem | null {
  if (!PHOTO_TYPES.includes(photo.type)) return 'type'
  if (photo.size > MAX_PHOTO_BYTES) return 'size'
  return null
}

/** Returns the size after the scale-down. It never scales up. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(
    1,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height))
  )
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale))
  }
}

/** Decodes the photo with its rotation applied. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // Some browsers can show a photo in an <img> that createImageBitmap rejects.
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

/**
 * Returns a new, smaller JPEG of the photo. It rejects when the browser cannot decode the file.
 * It also encodes a small photo again. The original file can hold the location, so never return it.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const source = await decode(file)
  const canvas = document.createElement('canvas')
  try {
    const size = 'naturalWidth' in source
      ? fitPhoto(source.naturalWidth, source.naturalHeight)
      : fitPhoto(source.width, source.height)
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The photo was not made smaller: the canvas has no 2D context.')
    // JPEG has no transparency, so a transparent PNG needs a white background.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(source, 0, 0, size.width, size.height)
  } finally {
    if ('close' in source) source.close()
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The photo was not made smaller: the browser made no JPEG.'))
      },
      'image/jpeg',
      JPEG_QUALITY
    )
  })
}
