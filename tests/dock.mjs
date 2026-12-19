// The workout dock, end to end: log, rate, rest, new best, superset, leaving mid-rest, the rating after the very last set.
//   python3 -m http.server 8765 & node tests/dock.mjs
import { chromium, devices } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.REP_URL || "http://localhost:8765/";
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
await ctx.route((u) => !u.href.startsWith(BASE), (r) => r.abort());
const page = await ctx.newPage(), errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// count which sounds play, by how many notes start
await page.addInitScript(() => { window.__notes = 0; const s = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__notes++; return s.apply(this, a); }; });

const set = (w, r = "") => ({ w, r, done: false, ghost: "" });
const ex = (id, name, rest, n, more = {}) => ({ id, name, reps: "6-8", rest, group: "upper", log: true, muscles: ["chest"], target: 100, why: "Same weight this week.", sets: Array.from({ length: n }, () => set(100, 7)), ...more });
async function start(list) {
  await page.goto(BASE); await page.waitForSelector("#app > *");
  await page.evaluate(async (list) => {
    const S = await import(new URL("js/store.js", location.href).href), D = S.get(), y = new Date(Date.now() - 864e5 * 3);
    D.sessions = [{ id: "old", date: S.iso(y), key: "A", kind: "lift", title: "Upper A", startedAt: +y, endedAt: +y + 3e6, notes: "", ex: [{ id: "t-press", name: "Press", group: "upper", muscles: ["chest"], log: true, reps: "6-8", sets: [{ w: 100, r: 7, done: true }, { w: 100, r: 7, done: true }] }] }];
    list[0].prev = { date: S.iso(y), sets: [{ w: 100, r: 7 }, { w: 100, r: 7 }] };
    D.active = { key: "A", title: "Upper A", date: S.iso(), startedAt: Date.now(), notes: [], ex: list, soreness: 2, areas: [], full: true };
    S.save(); location.hash = "workout";
  }, list);
  await page.waitForTimeout(700);
}
const say = () => page.locator(".dk-txt").textContent().then((t) => t.replace(/\u00a0/g, " "));
const btn = () => page.locator("#logdock .logbtn").textContent();
const resting = () => page.evaluate(() => document.querySelector("#logdock").classList.contains("resting"));
const rating = () => page.locator("#logdock .reff").isVisible();
const active = () => page.evaluate(() => JSON.parse(localStorage.getItem("rep.v1")).active);
const tap = async (s) => { await page.locator(s).first().click(); await page.waitForTimeout(560); };
const log = () => tap("#logdock [data-act=log-next]"), rate = (k) => tap(`#logdock [data-v=${k}]`);

// 1. log, rate, take the suggestion
await start([ex("t-press", "Press", 90, 3), ex("t-row", "Row", 90, 1)]);
assert.match(await say(), /Same weight this week/); assert.equal(await rating(), false);
await log();
assert.ok(await resting()); assert.ok(await rating()); assert.match(await say(), /Matched last time\. How did it feel/);
assert.equal(await page.locator("#toast.on").count(), 0, "nothing pops up in a workout");
await rate("max"); assert.match(await say(), /all-out/i); assert.equal((await active()).ex[0].sets[0].rpe, "max");
const use = page.locator(".dk-use"); assert.ok(await use.isVisible()); const lb = +(await use.textContent()).replace(/\D/g, "");
await tap(".dk-use"); assert.equal(+(await active()).ex[0].sets[1].w, lb);
// 2. leaving mid-rest shows the small timer, coming back puts it in the dock again
await page.evaluate(() => (location.hash = "today")); await page.waitForTimeout(500);
assert.ok(await page.locator("#rest.on.mini").isVisible()); assert.equal(await page.locator("#logdock.on").count(), 0);
await page.evaluate(() => (location.hash = "workout")); await page.waitForTimeout(500);
assert.equal(await page.locator("#rest.on").count(), 0); assert.ok(await resting());
// 3. a double tap on Log never skips the rest
await tap("#logdock [data-act=rest-skip]"); assert.equal(await resting(), false); assert.equal(await rating(), false);
await page.locator("#logdock [data-act=log-next]").dblclick(); await page.waitForTimeout(600); assert.ok(await resting(), "double tap must not skip");
// 4. a new best says so in the dock
await tap("#logdock [data-act=rest-skip]");
await page.evaluate(async () => { const S = await import(new URL("js/store.js", location.href).href); Object.assign(S.get().active.ex[0].sets[2], { w: 150, r: 8 }); S.save(); });
const before = await page.evaluate(() => window.__notes);
await log(); assert.match(await say(), /New best: 150 × 8/); assert.ok(await page.evaluate((n) => window.__notes - n, before) > 10, "new best plays");
await rate("hard"); assert.match(await say(), /Noted\. Next up is Row/);
// 5. the very last set still asks, then finishes
await tap("#logdock [data-act=rest-skip]"); await log(); await page.waitForTimeout(700);
assert.ok(await rating()); assert.match(await say(), /last one\. How did it feel/); assert.match(await btn(), /Finish without rating/);
await page.reload(); await page.waitForTimeout(900); assert.ok(await rating(), "still asks after reopening the app");
await rate("easy"); assert.match(await btn(), /Finish workout/);
await tap("#logdock [data-act=w-finish]"); await tap(".sheet [data-act=w-save]"); await page.waitForTimeout(400);
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("rep.v1")).sessions.at(-1));
assert.deepEqual(saved.ex.map((e) => e.sets.map((s) => s.rpe || "")), [["max", "", "hard"], ["easy"]]);
assert.equal(await page.locator("#logdock.on").count(), 0);
// 6. supersets: no rest between the pair, but you can still rate the first one; the timer ends on its own
await start([ex("t-curl", "Curl", 2, 1, { ss: true }), ex("t-dip", "Dip", 2, 2)]);
await log(); assert.equal(await resting(), false); assert.ok(await rating()); assert.match(await say(), /Now Dip\. How did that set feel/);
await rate("solid"); await log(); assert.ok(await resting());
await page.waitForTimeout(2600); assert.equal(await resting(), false); assert.match(await btn(), /Log set 2/);
// 7. finishing early from the header still offers the rating
await tap("[data-act=w-finish].wfin"); assert.ok(await page.locator(".sheet [data-act=eff]").first().isVisible());
// 8. a bodyweight lift reads BW, not "?"; a weighted lift with no weight yet still asks; the dial starts at BW and can add weight
const bwSets = (n) => Array.from({ length: n }, () => set("", 10));
await start([ex("t-row", "Row", 60, 1), ex("knee-raise", "Hanging knee raise", 60, 2, { reps: "10", target: null, sets: bwSets(2) }), ex("t-fly", "Fly", 60, 1, { target: null, sets: bwSets(1) })]);
await log(); await tap("#logdock [data-act=rest-skip]");
assert.equal((await page.locator(".ex.now .gw .v").first().textContent()).trim(), "BW"); assert.equal(await page.locator(".ex.now .gw small").count(), 0, "no lb after BW");
await tap(".ex.now .gw"); assert.equal((await page.locator(".dialv").first().textContent()).trim(), "BW"); assert.match(await page.locator("[data-act=dial-ok]").first().textContent(), /Use bodyweight/);
await tap("[data-act=dial-adj][data-v='1']"); assert.match(await page.locator(".dialv").first().textContent(), /^5\s*lb/);
await tap("[data-act=dial-adj][data-v='-1']"); assert.equal((await page.locator(".dialv").first().textContent()).trim(), "BW");
await tap("#scrim [data-act=close]:visible");
await log(); await tap("#logdock [data-act=rest-skip]"); await log(); await tap("#logdock [data-act=rest-skip]");
assert.equal((await page.locator(".ex.now .gw .v").first().textContent()).trim(), "?", "a weighted lift with no weight still asks");
// 9. a switched workout: Today shows the one you did, as completed, even when the plan said something else
await page.evaluate(async () => { const S = await import(new URL("js/store.js", location.href).href); S.get().active = null; S.save(); location.hash = "today"; });
const did = await page.evaluate(async () => {
  const S = await import(new URL("js/store.js", location.href).href), L = await import(new URL("js/logic.js", location.href).href);
  const P = S.plan(), planned = L.dayPlan(S.iso()).lift, key = Object.keys(P.sessions).find((k) => P.sessions[k].kind === "lift" && k !== planned && k !== "minimum");
  S.get().sessions.push({ id: "switched", date: S.iso(), key, kind: "lift", title: P.sessions[key].title, startedAt: Date.now() - 3e6, endedAt: Date.now(), notes: "", ex: [{ id: "t-press", name: "Press", group: "upper", muscles: ["chest"], log: true, reps: "6-8", sets: [{ w: 100, r: 8, done: true }] }] });
  S.save(); return P.sessions[key].title;
});
await page.reload(); await page.waitForTimeout(1500);
assert.equal((await page.locator(".liftcard .mast").first().textContent()).replace(/\s+/g, " ").trim(), did);
assert.match(await page.locator(".node.n-lift .stamp").first().textContent(), /Completed/);
assert.equal(await page.locator(".liftcard [data-act=len]").count(), 0, "no Start workout plan once it's done");

await browser.close();
assert.deepEqual(errors, []);
console.log("ok: dock");
