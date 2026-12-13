// Pictures pasted into a board post (2026-12-01): shrunk in the browser before upload so posts stay light.
// WebP when the browser can make it (keeps transparency), otherwise JPEG.

/** how much a picture is scaled: never up; the long side to `max`, the short side to `short` */
export const shrinkScale = (w: number, h: number, max: number, short = Infinity) => Math.min(1, max / Math.max(w, h), short / Math.min(w, h))

/** `max`: the long side at most; `short`: the short side at most (moments, 2026-12-13: 1280 · 720 = 720p) */
export async function shrinkImage(file: Blob, max: number, quality: number, short = Infinity): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const bmp = await createImageBitmap(file)
  const scale = shrinkScale(bmp.width, bmp.height, max, short)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bmp.width * scale))
  canvas.height = Math.max(1, Math.round(bmp.height * scale))
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvasBlob(canvas, quality)
}

/** a canvas as a picture file: WebP when the browser can make it, otherwise JPEG (also the moment photo editor's output) */
export async function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  const webp = await as('image/webp')
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpg = await as('image/jpeg')
  if (!jpg) throw new Error('사진을 읽지 못했습니다.')
  return { blob: jpg, ext: 'jpg' }
}
