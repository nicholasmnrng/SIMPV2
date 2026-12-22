// Membuat ikon PNG lokal dari SVG memakai Chromium Playwright. Jalankan: npm run icons
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const svg = await readFile(
  new URL("../src/app/icon.svg", import.meta.url),
  "utf8",
);
// Maskable: ikon tanpa sudut membulat dengan area aman 80%.
const maskable = svg
  .replace('rx="14"', 'rx="0"')
  .replace(
    /<path|<circle/,
    (m) => `<g transform="translate(6.4 6.4) scale(0.8)">${m}`,
  )
  .replace("</svg>", "</g></svg>");

const targets = [
  { file: "public/icons/icon-192.png", size: 192, src: svg },
  { file: "public/icons/icon-512.png", size: 512, src: svg },
  { file: "public/icons/icon-maskable-512.png", size: 512, src: maskable },
  { file: "src/app/apple-icon.png", size: 180, src: maskable },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${t.src.replace("<svg ", `<svg width="${t.size}" height="${t.size}" `)}</body></html>`,
  );
  const png = await page.locator("svg").screenshot({ omitBackground: true });
  await writeFile(new URL(`../${t.file}`, import.meta.url), png);
  console.log("ikon", t.file);
}
await browser.close();
