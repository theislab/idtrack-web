import { chromium } from "playwright";
const b = await chromium.launch();
const go = async (url, w, h, name) => { const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto("http://127.0.0.1:9380" + url); await p.waitForTimeout(5000);
  await p.screenshot({ path: `../../shots/${name}.png` }); console.log(name, (await p.evaluate(() => document.querySelector("main")?.innerText ?? "")).slice(0, 900).replace(/\n+/g, " | ")); await p.close(); };
for (const a of process.argv.slice(2)) { const [url, w, h, name] = a.split(","); await go(url, +w, +h, name); }
await b.close();
