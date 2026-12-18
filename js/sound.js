// Rep's sounds, made on the phone (no audio files): struck iron bars, chalk and a low thud, all through a small room.
// An iron bar rings at 1 : 2.76 : 5.4 : 8.93, which is why these sound like plates and not like a phone beep.
let ac = null, out = null, room = null;

function ctx() {
  if (!ac) {
    // "ambient" mixes with your music instead of pausing it
    try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch {}
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 4; out.connect(ac.destination);
    const n = Math.floor(ac.sampleRate * 0.5), ir = ac.createBuffer(2, n, ac.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 5); }
    const g = ac.createGain(); g.gain.value = 0.22;
    room = ac.createConvolver(); room.buffer = ir; room.connect(g); g.connect(out);
  }
  return ac;
}
// iOS only starts audio from a tap, and can park it after a call or a trip to another app ("interrupted")
// loud = play even with the silent switch on ("playback" pauses other audio, and iOS doesn't start it again); otherwise "ambient" mixes with music and obeys the switch
export function route(loud) { try { if (navigator.audioSession) navigator.audioSession.type = loud ? "playback" : "ambient"; } catch {} }
// after a loud sound, hand the audio session back so the next taps don't keep music paused
let backT = null;
export function release(ms) { clearTimeout(backT); backT = setTimeout(() => route(false), ms + 350); }
export function unlock() { try { const c = ctx(); if (c.state !== "running") c.resume().catch(() => {}); } catch {} }

function send(node, pan = 0) {
  let n = node;
  if (ac.createStereoPanner) { n = ac.createStereoPanner(); n.pan.value = pan; node.connect(n); }
  n.connect(out); n.connect(room);
}
function env(g, t, vol, rise, len) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + len); }
function chalk(t, vol, f, len, pan) {
  const n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; q.type = "bandpass"; q.frequency.value = f; q.Q.value = 0.9; g.gain.value = vol;
  s.connect(q); q.connect(g); send(g, pan); s.start(t);
}
const PARTIALS = [[1, 1, 1], [1.004, 0.5, 0.9], [2.76, 0.42, 0.5], [5.4, 0.2, 0.25], [8.93, 0.09, 0.12]]; // [ratio, loudness, ring length]
function iron(t, f, vol, len, pan) {
  for (const [r, a, d] of PARTIALS) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * r; env(g, t, vol * a, 0.002, len * d); o.connect(g); send(g, pan); o.start(t); o.stop(t + len * d + 0.02); }
  chalk(t, vol * 0.5, 3800, 0.018, pan);
}
function thud(t, vol, f) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
  env(g, t, vol, 0.004, 0.28); o.connect(g); send(g); o.start(t); o.stop(t + 0.3);
}

const SOUNDS = {
  // 3, 2, 1: chalk taps, each a little higher (n = seconds left)
  tick: (t, n = 1) => { const k = 3 - n; chalk(t, 1.3, 1500 + k * 350, 0.03); iron(t, 294 + k * 49, 0.22, 0.16); },
  // rest is over: a plate slides on and lands
  go: (t) => { chalk(t, 0.12, 2600, 0.16, -0.3); iron(t + 0.14, 587, 0.2, 0.7, -0.2); iron(t + 0.3, 392, 0.26, 1.2, 0.2); thud(t + 0.3, 0.4, 74); },
  // new best: three plates stack, then the bar rings
  pr: (t) => {
    [392, 494, 587].forEach((f, i) => { iron(t + i * 0.15, f, 0.16 + i * 0.03, 0.6 + i * 0.2, -0.4 + i * 0.4); thud(t + i * 0.15, 0.16 + i * 0.1, 92 - i * 8); });
    iron(t + 0.56, 784, 0.2, 2.4); iron(t + 0.56, 392, 0.14, 2); thud(t + 0.56, 0.5, 62);
  },
  // finished: the bar racks, left then right, and rings out
  finish: (t) => {
    iron(t, 220, 0.3, 0.4, -0.6); thud(t, 0.75, 66); iron(t + 0.085, 233, 0.3, 0.4, 0.6); thud(t + 0.085, 0.45, 60);
    [294, 440, 587, 740].forEach((f, i) => iron(t + 0.42 + i * 0.07, f, 0.16, 2.6, -0.3 + i * 0.2));
  },
};
export function play(name, n) {
  try {
    if (!ac) return;
    const go = () => SOUNDS[name](ac.currentTime + 0.02, n);
    if (ac.state === "running") go(); else ac.resume().then(go).catch(() => {});
  } catch {}
}
