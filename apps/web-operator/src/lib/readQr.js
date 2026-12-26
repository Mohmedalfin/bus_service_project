// Pembacaan QR di perangkat; gambar kamera dan foto tidak pernah dikirim.
const VIDEO_SIDE = 640;
const PHOTO_SIDES = [1000, 1800, 500]; // foto ponsel sangat besar; ukuran yang terbaca bergantung pada jarak

let decoder;
// Gagal terunduh (koneksi putus) tidak disimpan, supaya dapat dicoba lagi.
export function loadDecoder() {
  decoder ||= import('jsqr').then((m) => m.default).catch((error) => { decoder = undefined; throw error; });
  return decoder;
}

async function decode(canvas, source, width, height, side, inversionAttempts) {
  const jsQR = await loadDecoder();
  const scale = Math.min(1, side / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height, { inversionAttempts })?.data || null;
}

export const readFrame = (video, canvas) => decode(canvas, video, video.videoWidth, video.videoHeight, VIDEO_SIDE, 'dontInvert');

// null bila foto tidak memuat QR yang terbaca atau berkasnya bukan gambar. Melempar hanya bila pembaca QR gagal diunduh.
export async function readPhoto(file) {
  await loadDecoder();
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  try {
    for (const side of PHOTO_SIDES) {
      const code = await decode(canvas, bitmap, bitmap.width, bitmap.height, side, 'attemptBoth');
      if (code) {
        return code;
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}
