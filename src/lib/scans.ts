/** The longest side of a saved photo: still easy to read, a fraction of a phone photo's size. */
const MAX_SIDE = 2200;
export const MAX_SCAN_BYTES = 20 * 1024 * 1024;
export const SCAN_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,application/pdf';

/**
 * Scales a photo down and saves it as JPEG, so scans do not fill up the database. PDFs, GIFs and anything
 * that cannot be decoded are sent as they are. (The phone camera page in server/phone.ts does the same.)
 */
export async function prepareScan(file: File): Promise<{ body: Blob; name: string }> {
  const original = { body: file, name: file.name };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return original;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return original;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
  if (!jpeg || jpeg.size >= file.size) return original;
  return { body: jpeg, name: `${file.name.replace(/\.[^.]*$/, '') || 'scan'}.jpg` };
}

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
