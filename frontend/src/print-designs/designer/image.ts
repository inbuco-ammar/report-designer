/** The server takes 400,000 characters for one picture (DesignValidator.MaxImageChars). */
const MAX_CHARS = 390_000

const read = (file: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(reader.result as string)
  reader.onerror = () => fail(reader.error)
  reader.readAsDataURL(file)
})

/** Returns the picture as it is when it is small enough, or a smaller JPEG on white. Nothing when it is not a picture. */
export async function pagePicture(file: File): Promise<string | undefined> {
  if (!['image/png', 'image/jpeg'].includes(file.type)) return undefined
  try {
    const bitmap = await createImageBitmap(file)
    if (file.size * 1.34 < MAX_CHARS) return await read(file)
    const canvas = document.createElement('canvas')
    for (let longest = 2000; longest >= 700; longest -= 325) {
      const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      const g = canvas.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, canvas.width, canvas.height)
      g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.88, 0.75, 0.6]) {
        const url = canvas.toDataURL('image/jpeg', quality)
        if (url.length <= MAX_CHARS) return url
      }
    }
  } catch { /* A file with the right name but no readable picture in it. */ }
  return undefined
}
