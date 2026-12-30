import { describe, expect, it } from "vitest";
import {
  locatePhoto,
  locationText,
  mapHref,
  readExifLocation,
} from "./photo-location";
import { withExifGps } from "./photo-location.fixture";

const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9,
]);
const read = (b: Uint8Array) => readExifLocation(new Uint8Array(b).buffer);

describe("lokasi foto dari EXIF", () => {
  it.each([false, true])(
    "membaca lintang selatan dan bujur timur (little endian: %s)",
    (little) => {
      const l = read(withExifGps(JPEG, -7.123456, 110.654321, little));
      expect(l?.latitude).toBeCloseTo(-7.123456, 5);
      expect(l?.longitude).toBeCloseTo(110.654321, 5);
      expect(l?.source).toBe("foto");
    },
  );

  it("tanpa EXIF, 0/0, di luar rentang atau terpotong = tanpa lokasi", () => {
    expect(read(JPEG)).toBeNull();
    expect(read(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(read(withExifGps(JPEG, 0, 0))).toBeNull();
    expect(read(withExifGps(JPEG, 95, 110))).toBeNull();
    expect(read(withExifGps(JPEG, -7.1, 110.6).slice(0, 70))).toBeNull();
  });

  it("foto galeri tanpa EXIF tidak memakai lokasi perangkat", async () => {
    const file = new File([JPEG], "a.jpg", { type: "image/jpeg" });
    expect(await locatePhoto(file, false)).toBeNull();
  });

  it("menyebut sumber dan ketelitian", () => {
    const base = { latitude: -7.1, longitude: 110.5 };
    expect(locationText({ ...base, accuracy: null, source: "foto" })).toBe(
      "-7,10000; 110,50000 • dari data foto",
    );
    expect(
      locationText({ ...base, accuracy: 11.2, source: "perangkat" }),
    ).toContain("lokasi HP saat memotret, ketelitian ±12 m");
    expect(mapHref({ ...base, accuracy: null, source: "foto" })).toContain(
      "q=-7.100000,110.500000",
    );
  });
});
