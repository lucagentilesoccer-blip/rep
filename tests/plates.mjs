// Plate math check: weights step only through totals you can load. Run: node tests/plates.mjs
// (store.js falls back to a blank phone without localStorage: 35 lb bar, 45/25/10 plates)
import assert from "node:assert/strict";
import { loadable, plateMath } from "../js/body.js";
import { stepW } from "../js/logic.js";

const bar = { bar: true };
assert.equal(plateMath(54.99).total, 55, "a total that rounds to a loadable one reports the loadable total");
assert.equal(loadable(54.99, -1), 55);
assert.equal(stepW(bar, 55, -1), 35, "one step lighter than 55 (10 a side) is the empty bar");
assert.equal(stepW(bar, 135, -1), 125);
assert.equal(stepW(bar, 135, 1), 145);
assert.equal(stepW(bar, 35, -1), 35, "never below the bar");
console.log("ok: plate math");
