// PNG-значки из icons/icon.svg (запускать при изменении значка; нужен Playwright).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "..", "icons");
(async () => {
  const svg = fs.readFileSync(path.join(dir, "icon.svg"), "utf8");
  const browser = await chromium.launch();
  const make = async (size, file, pad = 0, bg = "transparent") => {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const inner = size - 2 * pad;
    await page.setContent(`<html><body style="margin:0;background:${bg}"><div style="padding:${pad}px;width:${inner}px;height:${inner}px">${svg.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
    await page.screenshot({ path: path.join(dir, file), omitBackground: bg === "transparent" });
    await page.close();
  };
  await make(192, "icon-192.png");
  await make(512, "icon-512.png");
  await make(512, "maskable-512.png", 52, "#7a3b4b");
  await make(180, "apple-touch-icon.png", 0, "#7a3b4b");
  await browser.close();
})();
