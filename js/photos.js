// Progress photos live in this phone's IndexedDB. They're never uploaded or synced.
const DB = "rep-photos", STORE = "photos";
let dbp;
function db() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); }); };
// shrink to ~1400px so photos don't eat the phone's storage
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  } catch { return file; }
}
export async function add(file, date) { const blob = await shrink(file); return tx("readwrite", (s) => s.put({ id: Date.now().toString(36), date, blob })); }
export async function all() { try { const r = await tx("readonly", (s) => s.getAll()); return (r || []).sort((a, b) => (a.id < b.id ? -1 : 1)); } catch { return []; } }
export async function remove(id) { return tx("readwrite", (s) => s.delete(id)); }
const urls = new Map();
export function url(p) { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(p.blob)); return urls.get(p.id); }
