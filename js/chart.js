// Tiny SVG line chart that redraws at real pixel size.
const observers = new WeakMap();

export function lineChart(box, pts, { min, max, fmt = (v) => v, color = "var(--accent)", area = true } = {}) {
  const svg = box.querySelector("svg") || box.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    if (!pts.length) { svg.innerHTML = ""; return; }
    const ys = pts.map((p) => p.y);
    let lo = min ?? Math.min(...ys), hi = max ?? Math.max(...ys);
    if (hi === lo) { hi += 1; lo -= 1; }
    const padL = 4, padR = 44, padT = 14, padB = 24;
    const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (pts.length - 1));
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
    const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${padL}" x2="${W - padR + 6}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${W - padR + 12}" y="${y(v) + 4}" font-size="11" fill="var(--faint)">${fmt(Math.round(v))}</text>`).join("");
    const narrow = W < 360;
    const step = Math.max(1, Math.ceil(pts.length / (narrow ? 3 : 5)));
    const xl = pts.map((p, i) => (i % step === 0 || i === pts.length - 1) && p.label ? `<text x="${x(i)}" y="${H - 4}" font-size="11" fill="var(--faint)" text-anchor="${i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"}">${p.label}</text>` : "").join("");
    const last = pts.length - 1;
    const fill = area && pts.length > 1 ? `<path d="${d}L${x(last)},${H - padB}L${x(0)},${H - padB}Z" fill="${color}" opacity=".08"/>` : "";
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="${i === last ? 5 : 3}" fill="${i === last ? color : "var(--card)"}" stroke="${color}" stroke-width="2"/>`).join("");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = grid + fill + `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` + dots + xl;
  };
  observers.get(box)?.disconnect();
  const ro = new ResizeObserver(draw); ro.observe(box); observers.set(box, ro);
  draw();
}
