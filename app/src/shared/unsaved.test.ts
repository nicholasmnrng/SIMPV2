import { afterEach, describe, expect, it } from "vitest";
import { hasUnsaved, registerUnsaved, settleUnsaved } from "./unsaved";

const cleanups: (() => void)[] = [];
const add = (s: Parameters<typeof registerUnsaved>[0]) =>
  cleanups.push(registerUnsaved(s));
afterEach(() => cleanups.splice(0).forEach((c) => c()));

describe("isian belum tersimpan", () => {
  it("tanpa isian tertunda boleh langsung pindah", async () => {
    expect(await settleUnsaved("pindah")).toBe(true);
  });

  it("menyimpan otomatis lalu mengizinkan", async () => {
    let dirty = true;
    add({
      isDirty: () => dirty,
      save: async () => {
        dirty = false;
        return true;
      },
    });
    expect(await settleUnsaved("muat-ulang")).toBe(true);
  });

  it("menahan bila gagal, perlu tombol simpan, atau jaringan menggantung", async () => {
    add({ isDirty: () => true, save: () => Promise.reject(new Error("x")) });
    expect(await settleUnsaved("pindah")).toBe(false);
    cleanups.splice(0).forEach((c) => c());
    add({ isDirty: () => true });
    expect(await settleUnsaved("pindah")).toBe(false);
    cleanups.splice(0).forEach((c) => c());
    add({ isDirty: () => true, save: () => new Promise(() => {}) });
    expect(await settleUnsaved("pindah", 10)).toBe(false);
  });

  it("isian yang bertahan di memori hanya menahan pemuatan ulang", () => {
    add({ isDirty: () => true, survivesNavigation: true });
    expect(hasUnsaved("pindah")).toBe(false);
    expect(hasUnsaved("muat-ulang")).toBe(true);
  });
});
