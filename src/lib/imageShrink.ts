// Pictures pasted into a board post (2026-12-01): shrunk in the browser before upload so posts stay light.
// WebP when the browser can make it (keeps transparency), otherwise JPEG.

export async function shrinkImage(file: Blob, max: number, quality: number): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bmp.width * scale))
  canvas.height = Math.max(1, Math.round(bmp.height * scale))
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  const webp = await as('image/webp')
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpg = await as('image/jpeg')
  if (!jpg) throw new Error('사진을 읽지 못했습니다.')
  return { blob: jpg, ext: 'jpg' }
}
