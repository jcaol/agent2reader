// The PNG icons, drawn from public/icon.svg by the browser. Run after changing the SVG:
//   node dev/icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const svg = readFileSync("public/icon.svg", "utf8");
// Home screens cut their own corners: a full square, or the cut shows the rounded one inside it.
const square = svg.replace(' rx="96"', "");
if (square === svg) throw new Error("public/icon.svg: the background's rx=\"96\" was not found");

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
for (const [file, size, source] of [
  ["icon-192.png", 192, svg],
  ["icon-512.png", 512, svg],
  ["icon-maskable-512.png", 512, square],
  ["apple-touch-icon.png", 180, square],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  writeFileSync(`public/${file}`, await page.screenshot({ omitBackground: true }));
  await page.close();
  console.log(`public/${file} ${size}x${size}`);
}
await browser.close();
