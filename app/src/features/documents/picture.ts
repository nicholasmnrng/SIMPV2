import type { Picture } from "./sheet";

/** Ukuran gambar PNG/JPEG dari isinya; null bila bukan gambar yang didukung. */
export function readPicture(data: Uint8Array): Picture | null {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length > 33 && v.getUint32(0) === 0x89504e47)
    return {
      data,
      type: "png",
      width: v.getUint32(16),
      height: v.getUint32(20),
    };
  if (data.length < 4 || v.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < data.length;) {
    if (data[i] !== 0xff) return null;
    const marker = data[i + 1] ?? 0;
    // SOF0–SOF15 memuat ukuran, kecuali DHT, JPG dan DAC.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return {
        data,
        type: "jpeg",
        width: v.getUint16(i + 7),
        height: v.getUint16(i + 5),
      };
    i += marker === 0xff ? 1 : 2 + v.getUint16(i + 2);
  }
  return null;
}

/** PNG bertingkat (interlaced) tidak dapat dimuat ke PDF. */
export const isInterlacedPng = (data: Uint8Array) =>
  data[0] === 0x89 && data[28] === 1;
