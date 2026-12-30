import type { PhotoLocation } from "@/features/reports/types";

/*
 * Lokasi foto sebagai bukti. Dibaca dari berkas asli sebelum dikompresi, karena
 * kompresi membuang seluruh metadata.
 */

/** Metadata EXIF berada di awal berkas; sisanya data gambar. */
const HEAD_BYTES = 256 * 1024;
/** Batas tunggu, termasuk saat pengguna menjawab izin lokasi. */
const DEVICE_WAIT_MS = 30_000;

/** Koordinat GPS dari EXIF JPEG; null bila tidak ada atau rusak. */
export function readExifLocation(buffer: ArrayBuffer): PhotoLocation | null {
  try {
    return parse(new DataView(buffer));
  } catch {
    // Offset di luar berkas: metadata rusak, perlakukan sebagai tanpa lokasi.
    return null;
  }
}

function parse(v: DataView): PhotoLocation | null {
  if (v.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 4 <= v.byteLength) {
    const marker = v.getUint16(at);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null;
    const isExif =
      marker === 0xffe1 &&
      v.getUint32(at + 4) === 0x45786966 && // "Exif"
      v.getUint16(at + 8) === 0;
    if (isExif) return readTiff(v, at + 10);
    at += 2 + v.getUint16(at + 2);
  }
  return null;
}

function readTiff(v: DataView, tiff: number): PhotoLocation | null {
  const little = v.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => v.getUint16(tiff + o, little);
  const u32 = (o: number) => v.getUint32(tiff + o, little);
  /** Posisi nilai (4 byte terakhir entri) suatu tag dalam satu direktori. */
  const find = (dir: number, tag: number): number | null => {
    const n = u16(dir);
    for (let i = 0; i < n; i++) {
      const entry = dir + 2 + i * 12;
      if (u16(entry) === tag) return entry + 8;
    }
    return null;
  };
  const pointer = find(u32(4), 0x8825);
  if (pointer === null) return null;
  const gps = u32(pointer);
  const degrees = (refTag: number, valueTag: number, negative: string) => {
    const ref = find(gps, refTag);
    const value = find(gps, valueTag);
    if (ref === null || value === null) return NaN;
    const o = u32(value);
    const part = (i: number) => {
      const denominator = u32(o + i * 8 + 4);
      // Detik sering ditulis 0/0 bila menitnya sudah berdesimal.
      return denominator === 0 && i === 2 ? 0 : u32(o + i * 8) / denominator;
    };
    const d = part(0) + part(1) / 60 + part(2) / 3600;
    return String.fromCharCode(v.getUint8(tiff + ref)) === negative ? -d : d;
  };
  const latitude = degrees(1, 2, "S");
  const longitude = degrees(3, 4, "W");
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  // 0,0 ditulis sebagian kamera saat GPS belum terkunci.
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude, accuracy: null, source: "foto" };
}

function deviceLocation(): Promise<PhotoLocation | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation)
    return Promise.resolve(null);
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve(null), DEVICE_WAIT_MS);
    const done = (l: PhotoLocation | null) => {
      clearTimeout(giveUp);
      resolve(l);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        done({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          source: "perangkat",
        }),
      () => done(null),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    );
  });
}

/**
 * Lokasi satu foto. Lokasi perangkat hanya dipakai untuk foto yang baru diambil
 * dengan kamera; foto galeri bisa berasal dari tempat dan waktu lain.
 */
export async function locatePhoto(
  file: File,
  fromCamera: boolean,
): Promise<PhotoLocation | null> {
  const head = await file
    .slice(0, HEAD_BYTES)
    .arrayBuffer()
    .catch(() => null);
  const exif = head && readExifLocation(head);
  return exif ?? (fromCamera ? deviceLocation() : null);
}

const COORDINATE = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 5,
  maximumFractionDigits: 5,
});

export function locationText(l: PhotoLocation): string {
  const place = `${COORDINATE.format(l.latitude)}; ${COORDINATE.format(l.longitude)}`;
  if (l.source === "foto") return `${place} • dari data foto`;
  const near =
    l.accuracy === null ? "" : `, ketelitian ±${Math.ceil(l.accuracy)} m`;
  return `${place} • lokasi HP saat memotret${near}`;
}

export function mapHref(l: PhotoLocation): string {
  return `https://www.google.com/maps?q=${l.latitude.toFixed(6)},${l.longitude.toFixed(6)}`;
}
