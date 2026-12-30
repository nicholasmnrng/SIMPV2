/** Hanya untuk tes: sisipkan segmen EXIF GPS sintetis setelah penanda awal JPEG. */
export function withExifGps(
  jpeg: Uint8Array,
  latitude: number,
  longitude: number,
  littleEndian = false,
): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(128));
  const u16 = (o: number, n: number) => tiff.setUint16(o, n, littleEndian);
  const u32 = (o: number, n: number) => tiff.setUint32(o, n, littleEndian);
  u16(0, littleEndian ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  // IFD0: satu entri penunjuk direktori GPS di offset 26.
  u16(8, 1);
  u16(10, 0x8825);
  u16(12, 4);
  u32(14, 1);
  u32(18, 26);
  u16(26, 4);
  const entry = (i: number, tag: number, type: number, count: number) => {
    const o = 28 + i * 12;
    u16(o, tag);
    u16(o + 2, type);
    u32(o + 4, count);
    return o + 8;
  };
  tiff.setUint8(entry(0, 1, 2, 2), (latitude < 0 ? "S" : "N").charCodeAt(0));
  u32(entry(1, 2, 5, 3), 80);
  tiff.setUint8(entry(2, 3, 2, 2), (longitude < 0 ? "W" : "E").charCodeAt(0));
  u32(entry(3, 4, 5, 3), 104);
  for (const [at, value] of [
    [80, Math.abs(latitude)],
    [104, Math.abs(longitude)],
  ] as const) {
    const minutes = (value % 1) * 60;
    u32(at, Math.floor(value));
    u32(at + 4, 1);
    u32(at + 8, Math.floor(minutes));
    u32(at + 12, 1);
    u32(at + 16, Math.round((minutes % 1) * 60 * 10_000));
    u32(at + 20, 10_000);
  }
  const head = [0xff, 0xe1, 0, 2 + 6 + 128, 0x45, 0x78, 0x69, 0x66, 0, 0];
  return new Uint8Array([
    ...jpeg.slice(0, 2),
    ...head,
    ...new Uint8Array(tiff.buffer),
    ...jpeg.slice(2),
  ]);
}
