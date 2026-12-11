// Tiny SVG line chart that redraws at real pixel size.
const observers = new WeakMap();

export function lineChart(box, pts, { min, max, fmt = (v) => v, color = "var(--chalk)", area = true } = {}) {
  const svg = box.querySelector("svg") || box.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  let lastW = 0, lastH = 0;
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H || (W === lastW && H === lastH)) return; // the size watcher fires once on start with the same size: skip the repeat
    lastW = W; lastH = H;
    if (!pts.length) { svg.innerHTML = ""; return; }
    const ys = pts.map((p) => p.y);
    let lo = min ?? Math.min(...ys), hi = max ?? Math.max(...ys);
    if (hi === lo) { hi += 1; lo -= 1; }
    // Small ranges (bodyweight within a pound or two) get one decimal so the three labels never repeat.
    const dec = hi - lo < 6;
    const padL = 4, padR = dec ? 52 : 44, padT = 14, padB = 24;
    const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (pts.length - 1));
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
    const lab = (v) => { const o = fmt(dec ? Math.round(v * 10) / 10 : Math.round(v)); return dec && typeof o === "number" ? o.toFixed(1) : o; };
    const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${padL}" x2="${W - padR + 6}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/><text x="${W - padR + 12}" y="${y(v) + 4}" font-size="12" fill="var(--dim)">${lab(v)}</text>`).join("");
    const narrow = W < 360;
    const step = Math.max(1, Math.ceil(pts.length / (narrow ? 3 : 5)));
    const xl = pts.map((p, i) => (i % step === 0 || i === pts.length - 1) && p.label ? `<text x="${x(i)}" y="${H - 4}" font-size="12" fill="var(--dim)" text-anchor="${i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"}">${p.label}</text>` : "").join("");
    const last = pts.length - 1;
    const fill = area && pts.length > 1 ? `<path d="${d}L${x(last)},${H - padB}L${x(0)},${H - padB}Z" fill="${color}" opacity=".08"/>` : "";
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="${i === last ? 5 : 3}" fill="${i === last ? color : "#0b1020"}" stroke="${color}" stroke-width="2"/>`).join("");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = grid + fill + `<path class="line" d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` + dots + xl;
    const ln = svg.querySelector(".line"); if (ln && !box.dataset.drawn) { ln.style.setProperty("--len", Math.ceil(ln.getTotalLength())); box.dataset.drawn = 1; } else if (ln) ln.classList.remove("line");
  };
  observers.get(box)?.disconnect();
  const ro = new ResizeObserver(draw); ro.observe(box); observers.set(box, ro);
  draw();
}
