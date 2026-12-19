// Screenshot run: opens Rep at iPhone size with an empty phone, walks Today → check-in → a short
// workout → save, then Health, Progress and Atlas, and saves a picture of each step to tests/shots/.
// Fails if the page throws. Runs in GitHub Actions (.github/workflows/screens.yml); locally:
//   npm i --no-save playwright && npx playwright install chromium && python3 -m http.server 8765 & node tests/screens.mjs
import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.REP_URL || "http://localhost:8765/";
const OUT = new URL("./shots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", serviceWorkers: "block" });
// No network beyond the local server: no database, no fonts from elsewhere.
await ctx.route((url) => !url.href.startsWith(BASE), (r) => r.abort());
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`); });

let n = 0;
const shot = async (name, full = true) => {
  await page.waitForTimeout(900);
  const file = `${OUT}${String(++n).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: file, fullPage: full });
  console.log(process.env.CI ? `::notice title=Screen ${n}::${name}` : `shot ${file}`);
};
const visible = async (sel) => { const l = page.locator(sel).first(); return (await l.count()) && (await l.isVisible()) ? l : null; };
const tap = async (sel) => { const l = await visible(sel); if (!l) return false; await l.click(); await page.waitForTimeout(350); return true; };

await page.goto(BASE + "#today");
await page.waitForSelector("#app > *", { timeout: 15000 });
await shot("today");
await shot("today-top", false);

// Start today's lift, or pick one from "Do a different workout" on a rest day. A game or free day
// (Saturday) has neither, so open a lift day in the week strip and use its "Do this one today".
if (!(await tap('[data-act=checkin]'))) {
  if (await tap('[data-act=other-workouts]')) await tap('.sheet [data-act=checkin]');
  else { await tap('.week .wd.lift'); await page.waitForTimeout(400); await tap('.sheet [data-act=checkin]'); }
}
await shot("checkin", false);
await tap('.sheet [data-act=ci-go]');
await page.waitForTimeout(800);
await shot("workout-start", false);

// Log a few sets the way he would: one tap on the dock, pick a weight if asked, skip the rest.
for (let i = 0; i < 6; i++) {
  if (!(await tap('#logdock [data-act=log-next]'))) break;
  // a new lift asks for a weight, then reps, before the set logs
  for (let k = 0; k < 2 && (await tap('.sheet [data-act=dial-ok]')); k++) await tap('#logdock [data-act=log-next]');
  if (i === 0) await shot("rest-timer", false);
  await page.waitForTimeout(500); await tap('#logdock [data-act=rest-skip]'); await page.waitForTimeout(500);
  if (i === 1) await shot("workout-mid", false);
}
const logged = await page.locator('.tok[aria-label$=", done"]').count();
console.log(`${process.env.CI ? "::notice title=Workout::" : ""}set tokens marked done: ${logged}`);
await shot("workout-after-sets");
if (await tap('[data-act=w-finish]')) {
  await shot("finish-sheet", false);
  await tap('.sheet [data-act=w-save]');
  await page.waitForTimeout(800);
  await shot("after-save", false);
}
const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem("rep.v1") || "{}").sessions || []).length);
console.log(`${process.env.CI ? "::notice title=Saved::" : ""}workouts saved on the phone: ${saved}`);
if (!saved) errors.push("the workout was not saved");

for (const tab of ["today", "body", "progress", "coach"]) {
  await page.goto(BASE + "#" + tab);
  await page.waitForTimeout(600);
  await shot(`tab-${tab}`);
}

// A routine with a timed hold: the hold card mustn't cover the row you started it from, and guided mode's breaks
await page.goto(BASE + "#routine/ptCore");
await page.waitForTimeout(600);
await tap('.check [data-act=hold]');
await page.waitForTimeout(700);
{
  const covered = await page.evaluate(() => { const c = document.querySelector("#rest").getBoundingClientRect(), r = document.querySelector('.check [data-act=hold]').closest(".check").getBoundingClientRect(); return r.bottom > c.top && r.top < c.bottom; });
  if (covered) errors.push("the hold timer covers the row it was started from");
}
await shot("routine-hold", false);
await tap('#rest .rskip');
await tap('[data-act=rf-start]');
if (!(await visible('.rfring'))) await tap('[data-act=rf-skip]'); // past the side planks
if (await tap('[data-act=rf-go]')) {
  await shot("routine-get-ready", false);
  await tap('[data-act=rf-pause]'); // start the hold now
  await tap('[data-act=rf-pause]'); // end it early: on to switching sides
  const ring = await page.evaluate(() => document.querySelector(".rfring")?.getBoundingClientRect().height || 0);
  if (ring < 150) errors.push(`the timer ring is squashed between holds (${Math.round(ring)}px tall)`);
  await shot("routine-switch-sides", false);
}

await browser.close();
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`ok: ${n} screenshots, no page errors`);
