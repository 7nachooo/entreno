'use strict';
// Si alguien incrusta la app en un iframe de otra web, se sale del marco (clickjacking).
if (window.top !== window.self) { try { window.top.location = window.self.location; } catch { document.documentElement.innerHTML = ''; } }
{
/* ================= utilidades ================= */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const dt = s => new Date(s + 'T12:00:00');
const addDays = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return ymd(d); };
const dayDiff = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const nf = (n, d = 1) => (n == null ? '–' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: d }));
const fdate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => dt(s).toLocaleDateString('es-ES', o);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const e1 = (kg, r) => (kg > 0 && r > 0 && r <= 12) ? (r === 1 ? kg : kg * (1 + r / 30)) : 0;
const toast = (t, act, fn, ms) => { const el = $('#toast'); el.textContent = t; S.toastFn = null; if (act) { const b = document.createElement('button'); b.className = 'tact'; b.dataset.a = 'toastact'; b.textContent = act; el.append(' ', b); S.toastFn = fn; }
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.textContent = ''; S.toastFn = null; }, ms || (act ? 6000 : 3000)); };
const WEEK = ['S1 base', 'S2 acumulación', 'S3 máximo', 'Descarga'];
const STORES = ['sessions', 'sets', 'pain', 'body', 'meta', 'photos'];
const MODS = [['count', 'Cuenta atrás al empezar', 'Un 3, 2, 1 antes de la primera serie'], ['ready', 'Preparación del día', 'Sueño, energía y molestias antes de entrenar'], ['habits', 'Hábitos', 'La lista para marcar cada día'], ['health', 'Pasos y calorías', 'Lo que traes de Salud con el atajo'],
  ['week', 'Resumen de la semana en Hoy', 'Carga, entrenos y racha'], ['coach', 'Avisos del entrenador', 'Descarga y bajar peso cuando te estancas'], ['level', 'Nivel y XP', 'Puntos por entrenar y subir de nivel'],
  ['map', 'Mapa muscular', 'En Semana'], ['trends', 'Tendencias', 'Carga de 8 semanas, preparación y hábitos en Semana'], ['comp', 'Composición corporal', 'Grasa y masa muscular en Cuerpo'],
  ['measures', 'Medidas', 'Cintura, pecho, brazo y muslo'], ['photos', 'Fotos de progreso', 'En Cuerpo, solo en este dispositivo']];
const shown = k => !((R && R.hide) || []).includes(k);
// Las zonas de molestia y sus reglas vienen del perfil de cada usuario (nunca del código).
const zones = () => (R && R.zones) || [];
const ZN = () => zones().map(z => z.name);

/* ================= validación de datos importados =================
   Todo archivo importado es entrada no confiable: se reconstruye campo a campo con
   listas blancas de tipos, longitudes y rangos. Las claves desconocidas (también
   __proto__ o constructor) se descartan, así que no hay contaminación de prototipos. */
const MAX_IMPORT = 5 * 1024 * 1024;
const isStr = (v, max = 120) => typeof v === 'string' && v.length <= max;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(dt(v));
const isId = v => typeof v === 'string' && /^[\w.:-]{1,80}$/u.test(v.normalize('NFC').replace(/[^\x00-\x7F]/g, 'x'));
const adjMap = m => { const o = {}; if (!m || typeof m !== 'object' || Array.isArray(m)) return o;
  for (const [k, v] of Object.entries(m).slice(0, 40)) if (/^\d{1,2}$/.test(k) && v && isNum(v.n, 1, 12) && isNum(v.reps, 1, 600) && (v.kg === null || isNum(v.kg, 0, 1000)))
    o[k] = { n: Math.round(v.n), reps: Math.round(v.reps), kg: v.kg === null ? null : Math.round(v.kg * 100) / 100 };
  return o; };
const nextMap = m => Object.fromEntries(Object.entries(strMap(m)).filter(([, v]) => ['up', 'keep', 'down'].includes(v)));
const isTime = v => isStr(v, 40) && !isNaN(Date.parse(v));
const fail = what => { throw new Error('Archivo no válido: ' + what); };
const strList = (a, max = 20) => Array.isArray(a) ? a.filter(x => isStr(x, 80)).slice(0, max) : [];
const strMap = o => { const out = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o).slice(0, 40)) if (isStr(k, 80) && isStr(v, 200) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k] = v; return out; };
const opt = (v, ok, dflt = null) => (v === undefined || v === null) ? dflt : ok(v) ? v : fail('valor fuera de rango');
// Técnica por ejercicio: pasos de texto y un enlace https a su vídeo
const isHttps = v => { if (!isStr(v, 300)) return false; try { return new URL(v).protocol === 'https:'; } catch { return false; } };
function cleanHowto(o) {
  const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o).slice(0, 80)) {
    if (!isStr(k, 80) || ['__proto__', 'constructor', 'prototype'].includes(k) || !v || typeof v !== 'object') continue;
    const steps = Array.isArray(v.steps) ? v.steps.filter(x => isStr(x, 220)).slice(0, 8) : [];
    if (steps.length || isHttps(v.video)) out[k] = { steps, video: isHttps(v.video) ? v.video : null };
  }
  return out;
}
// Vídeos de Google Drive: se reproducen dentro de la app con el reproductor de Drive, y solo se cargan al tocar
const driveId = u => { const m = typeof u === 'string' && u.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,100})\/(view|preview)(\?[^#]*)?$/); return m ? m[1] : null; };
const howOf = name => (R && R.howto && Object.hasOwn(R.howto, name)) ? R.howto[name] : null;
function howHtml(name) {
  const h = howOf(name); if (!h) return '';
  const id = driveId(h.video);
  const vid = id ? `<div class="vid" id="vid-${esc(id)}"><button class="btn main wide" data-a="playvid" data-id="${esc(id)}">Ver el vídeo de la técnica</button><a class="vlink" href="${esc(h.video)}" target="_blank" rel="noopener noreferrer">Abrir en Google Drive</a></div>`
    : h.video ? `<a class="btn wide howv" href="${esc(h.video)}" target="_blank" rel="noopener noreferrer">Ver el vídeo de la técnica</a>` : '';
  return `${vid}${h.steps.length ? `<ol class="how">${h.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}`;
}
function cleanMk(o) {
  const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  const L = (a, n, m) => Array.isArray(a) ? a.filter(x => isStr(x, m)).slice(0, n) : [];
  for (const [k, v] of Object.entries(o).slice(0, 120)) {
    if (!isStr(k, 80) || ['__proto__', 'constructor', 'prototype'].includes(k) || !v || typeof v !== 'object' || typeof v.slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(v.slug)) continue;
    out[k] = { slug: v.slug, name: isStr(v.name, 120) ? v.name : '', desc: isStr(v.desc, 400) ? v.desc : '', prim: L(v.prim, 6, 30), sec: L(v.sec, 6, 30), equip: L(v.equip, 6, 30), pattern: L(v.pattern, 4, 30),
      diff: isStr(v.diff, 20) ? v.diff : '', mech: isStr(v.mech, 20) ? v.mech : '', met: isNum(v.met, 0, 25) ? v.met : null, uni: v.uni === true };
  }
  return out;
}
const mkOf = name => (R && R.mk && Object.hasOwn(R.mk, name)) ? R.mk[name] : null;
const MK_CREDIT = 'Datos de ejercicios de <a href="https://movekit.com" target="_blank" rel="noopener noreferrer">MoveKit</a>, licencia <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener noreferrer nofollow">CC BY 4.0</a>.';
function mkHtml(name, full) {
  const m = mkOf(name); if (!m) return '';
  const row = (l, v) => v ? `<div class="row mkr"><div class="g"><small>${l}</small></div><span class="v">${esc(v)}</span></div>` : '';
  return `<div class="mk">${full ? `<p class="mkn">${esc(m.name)}</p>` : `<p class="lbl" style="margin-top:16px">Ficha del ejercicio: ${esc(m.name)}</p>`}${m.desc ? `<p class="mkd">${esc(m.desc)}</p>` : ''}
  ${row('Trabaja', m.prim.join(', '))}${row('También', m.sec.join(', '))}${row('Material', m.equip.join(', '))}${row('Tipo', [m.mech, m.pattern.join(', ').toLowerCase()].filter(Boolean).join(', ') + (m.uni ? ', a una mano o pierna' : ''))}${full ? row('Dificultad', m.diff) + row('Intensidad', m.met ? 'MET ' + nf(m.met, 1) : '') : ''}
  <a class="list-btn" href="https://movekit.com/exercises/${esc(m.slug)}" target="_blank" rel="noopener noreferrer">Ver la ficha en MoveKit</a><p class="credit">${MK_CREDIT}</p></div>`;
}
function cleanProfile(p) {
  if (!p || typeof p !== 'object') fail('perfil');
  const sessions = {};
  for (const [code, ses] of Object.entries(p.sessions || {}).slice(0, 14)) {
    if (!/^[A-Za-z0-9_-]{1,12}$/.test(code) || !ses || !Array.isArray(ses.ex)) fail('sesión ' + code);
    sessions[code] = { name: opt(ses.name, v => isStr(v, 40), code), full: opt(ses.full, v => isStr(v, 80), ''), ex: ses.ex.slice(0, 30).map(e => {
      if (!e || !isStr(e.n, 80) || !e.n.trim()) fail('ejercicio');
      return { n: e.n.trim(), sets: opt(e.sets, v => isNum(v, 1, 20), 3), lo: opt(e.lo, v => isNum(v, 0, 3600), 0), hi: opt(e.hi, v => isNum(v, 0, 3600), 0), rest: opt(e.rest, v => isNum(v, 0, 900), 90),
        m: opt(e.m, v => isStr(v, 40), ''), m2: opt(e.m2, v => isStr(v, 40), null), inc: opt(e.inc, v => isNum(v, 0, 50), 2.5), alt: opt(e.alt, v => isStr(v, 80), null),
        note: opt(e.note, v => isStr(v, 300), ''), unit: e.unit === 's' ? 's' : 'reps', ss: e.ss === true, wu: e.wu === true, warmN: e.nowarm === true ? 0 : opt(e.warmN, v => Number.isInteger(v) && v >= 0 && v <= 3, null) };
    }) };
  }
  if (!Object.keys(sessions).length) fail('rutina vacía');
  const byWeekday = {};
  for (const [d, c] of Object.entries(p.byWeekday || {})) if (/^[0-6]$/.test(d) && Object.hasOwn(sessions, c)) byWeekday[d] = c;
  const zones = (Array.isArray(p.zones) ? p.zones : []).slice(0, 8).map(z => {
    if (!z || !isStr(z.name, 40) || !z.name.trim()) fail('zona de molestia');
    return { name: z.name.trim(), threshold: opt(z.threshold, v => isNum(v, 1, 10), 3), skip: strList(z.skip), lighter: strList(z.lighter), notes: strMap(z.notes), swap: strMap(z.swap) };
  });
  return { cycleStart: opt(p.cycleStart, isDate, ymd(new Date())), byWeekday, sessions, zones,
    mobilityDays: (Array.isArray(p.mobilityDays) ? p.mobilityDays : []).filter(v => isNum(v, 0, 6) && Number.isInteger(v)),
    howto: cleanHowto(p.howto), mk: cleanMk(p.mk),
    goalKg: opt(p.goalKg, v => isNum(v, 30, 300), null), goalFat: opt(p.goalFat, v => isNum(v, 3, 60), null), cycle: p.cycle !== false,
    hide: strList(p.hide, 20).filter(k => MODS.some(([m]) => m === k)),
    habits: strList(p.habits, 6).map(x => x.trim().slice(0, 30)).filter(Boolean),
    weeklyGoal: opt(p.weeklyGoal, v => isNum(v, 1, 7) && Number.isInteger(v), Object.keys(byWeekday).length || 3),
    mobility: (Array.isArray(p.mobility) ? p.mobility : []).slice(0, 8).filter(b => b && isStr(b.name, 60)).map(b => ({ name: b.name, mins: opt(b.mins, v => isNum(v, 1, 60), 5), detail: opt(b.detail, v => isStr(v, 200), ''), items: strList(b.items, 12) })) };
}
function cleanData(d) {
  const arr = (a, max) => Array.isArray(a) ? (a.length > max ? fail('demasiados registros') : a) : [];
  const alt = o => { const out = {}; if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (/^\d{1,2}$/.test(k) && typeof v === 'boolean') out[k] = v; return out; };
  return {
    sessions: arr(d.sessions, 5000).map(x => { if (!isDate(x.date)) fail('sesión'); return { id: x.date, date: x.date, code: x.code === null ? null : opt(x.code, v => /^[A-Za-z0-9_-]{1,12}$/.test(v), undefined),
      cinta: opt(x.cinta, v => isNum(v, 0, 300), 0), energia: opt(x.energia, v => isNum(v, 1, 5), null), sueno: opt(x.sueno, v => isNum(v, 1, 5), null), horas: opt(x.horas, v => isNum(v, 3, 14), null), nota: opt(x.nota, v => isStr(v, 2000), ''),
      alt: alt(x.alt), checked: x.checked === true, cintaSet: x.cintaSet === true, fin: x.fin === true, start: opt(x.start, isTime, null), end: opt(x.end, isTime, null), pauseAt: opt(x.pauseAt, isTime, null), paused: opt(x.paused, v => isNum(v, 0, 864e5), 0), adj: adjMap(x.adj), next: nextMap(x.next),
      notes: strMap(x.notes), swap: Object.fromEntries(Object.entries(strMap(x.swap)).filter(([k]) => /^\d{1,2}$/.test(k))),
      mob: Array.isArray(x.mob) ? x.mob.filter(v => isNum(v, 0, 7) && Number.isInteger(v)).slice(0, 8) : [] }; }),
    sets: arr(d.sets, 100000).map(x => { if (!isId(x.id) || !isDate(x.date) || !isStr(x.ex, 80)) fail('serie');
      return { id: x.id, date: x.date, ex: x.ex, order: opt(x.order, v => isNum(v, 1, 200), 1), t: ['w', 'd', 'f'].includes(x.t) ? x.t : undefined, kg: opt(x.kg, v => isNum(v, 0, 1000), 0), reps: opt(x.reps, v => isNum(v, 0, 3600), 0), rir: opt(x.rir, v => isNum(v, 0, 10), null), ts: opt(x.ts, v => isStr(v, 40), '') }; }),
    pain: arr(d.pain, 10000).map(x => { if (!isDate(x.date) || !isStr(x.zone, 40)) fail('molestia'); return { id: x.date + '-' + x.zone, date: x.date, zone: x.zone, v: opt(x.v, v => isNum(v, 0, 10), 0) }; }),
    body: arr(d.body, 10000).map(x => { if (!isDate(x.date)) fail('peso'); return { id: x.date, date: x.date, kg: opt(x.kg, v => isNum(v, 20, 400), null), waist: opt(x.waist, v => isNum(v, 30, 250), null),
      chest: opt(x.chest, v => isNum(v, 40, 250), null), arm: opt(x.arm, v => isNum(v, 10, 80), null), thigh: opt(x.thigh, v => isNum(v, 20, 120), null), fat: opt(x.fat, v => isNum(v, 3, 60), null), muscle: opt(x.muscle, v => isNum(v, 10, 150), null) }; }),
  };
}

/* ================= cifrado de copias (AES-256-GCM, clave por PBKDF2-SHA256) =================
   La contraseña no se guarda nunca: solo deriva la clave en el momento.
   600.000 iteraciones es la recomendación de OWASP para PBKDF2-HMAC-SHA256. */
const KDF_ITER = 600000;
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriveKey(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptJSON(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt, KDF_ITER), aad = new TextEncoder().encode('entreno-cifrado/v1');
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, new TextEncoder().encode(JSON.stringify(obj))));
  return JSON.stringify({ format: 'entreno-cifrado', v: 1, kdf: 'PBKDF2-SHA256', iter: KDF_ITER, cipher: 'AES-256-GCM', salt: b64(salt), iv: b64(iv), data: b64(ct) });
}
async function decryptJSON(env, pass) {
  if (env.v !== 1 || !isNum(env.iter, 100000, 5000000) || !isStr(env.salt, 64) || !isStr(env.iv, 64) || typeof env.data !== 'string') fail('copia cifrada');
  const key = await deriveKey(pass, unb64(env.salt), env.iter);
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv), additionalData: new TextEncoder().encode('entreno-cifrado/v1') }, key, unb64(env.data)))); }
  catch { throw new Error('Contraseña incorrecta o archivo modificado.'); }
}

/* ================= datos: IndexedDB con copia en memoria ================= */
const mem = Object.fromEntries(STORES.map(s => [s, new Map()]));
let idb = null;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('entreno', 2);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function tx(store, mode, fn) {
  return new Promise((res, rej) => { const t = idb.transaction(store, mode); const q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
}
let setsVer = 0, IDX = null, IDXv = -1;
const touch = store => { if (store === 'sets') setsVer++; };
function idx() { if (IDX && IDXv === setsVer) return IDX; const byDate = new Map(), byEx = new Map();
  for (const x of mem.sets.values()) { (byDate.get(x.date) || byDate.set(x.date, []).get(x.date)).push(x); (byEx.get(x.ex) || byEx.set(x.ex, []).get(x.ex)).push(x); }
  IDX = { byDate, byEx, sum: new Map(), hist: new Map() }; IDXv = setsVer; return IDX; }
async function put(store, obj) {
  obj.updated_at = Date.now(); mem[store].set(obj.id, obj); touch(store);
  if (idb) { try { await tx(store, 'readwrite', s => s.put(obj)); } catch (e) { toast('No se pudo guardar en el iPhone.'); } }
}
async function putMany(store, list) {
  list.forEach(o => { o.updated_at = o.updated_at || Date.now(); mem[store].set(o.id, o); }); touch(store);
  if (idb) await tx(store, 'readwrite', s => { list.forEach(o => s.put(o)); });
}
async function del(store, id) { mem[store].delete(id); touch(store); if (idb) { try { await tx(store, 'readwrite', s => s.delete(id)); } catch {} } }
const all = store => [...mem[store].values()];

/* ================= estado ================= */
let R = null; // rutina
const S = { tab: 'hoy', date: today(), sheet: null, rest: null, ex: '', alt: {} };

const cycleWeek = date => ((Math.floor(dayDiff(R.cycleStart, date) / 7) % 4) + 4) % 4;
const setsFor = (ex, w) => { let n = ex.sets; if (R && R.cycle === false) return n; if ((w === 1 || w === 2) && (ex.m === 'pecho' || ex.m === 'hombro lateral')) n++; if (w === 3) n = Math.ceil(n / 2); return n; };
const rirFor = (ex, w) => R && R.cycle === false ? (ex.rest >= 150 ? 2 : 1) : w === 0 ? 2 : w === 1 ? 2 : w === 2 ? (ex.rest >= 150 ? 1 : 0) : 3;
const rirTxt = w => R && R.cycle === false ? 'Deja 1 o 2 repeticiones en reserva. Cuando llegues al tope del rango en todas las series, sube peso.' : ['Semana 1 de 4, base: RIR 2–3.', 'Semana 2 de 4, acumulación: RIR 2.', 'Semana 3 de 4, máximo: RIR 1 en básicos y 0 en aislamiento.', 'Semana de descarga: la mitad de las series, RIR 3 o más.'][w];
const session = date => mem.sessions.get(date);
function ensureSession(date, code) {
  let s = session(date);
  if (!s) { s = { id: date, date, code, cinta: 0, energia: null, sueno: null, nota: '', alt: {} }; mem.sessions.set(date, s); }
  return s;
}
function codeFor(date) {
  const s = session(date); if (s && s.code !== undefined) return s.code;
  return R.byWeekday[String(dt(date).getDay())] || null;
}
const isWork = x => x.t !== 'w';
const warmsOn = (date, name) => (idx().byDate.get(date) || []).filter(x => x.ex === name && x.t === 'w');
const setsOn = (date, name) => (idx().byDate.get(date) || []).filter(x => x.ex === name && isWork(x)).sort((a, b) => a.order - b.order);
function history(name, before) {
  const I = idx(), key = name + '|' + before; if (I.hist.has(key)) return I.hist.get(key);
  const by = new Map();
  for (const x of (I.byEx.get(name) || [])) if (x.date < before && isWork(x)) { if (!by.has(x.date)) by.set(x.date, []); by.get(x.date).push(x); }
  const out = [...by.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([date, sets]) => ({ date, sets: sets.sort((a, b) => a.order - b.order) }));
  I.hist.set(key, out); return out;
}
const bestE1 = sets => Math.max(0, ...sets.map(s => e1(+s.kg, +s.reps)));
function nextWeight(name, top, inc) {
  const seen = [...new Set(all('sets').filter(x => x.ex === name).map(x => +x.kg))].filter(k => k > top).sort((a, b) => a - b);
  if (seen.length && seen[0] - top <= Math.max(inc, 2.5) * 3) return seen[0];
  return inc ? top + inc : top;
}
// Lo que decidiste al terminar el ejercicio la última vez manda sobre la propuesta automática
function proposal(ex, name, date, n) {
  const p = proposal0(ex, name, date, n), L = p.last; if (!L || !ex.inc || ex.unit === 's') return p;
  const ch = ((session(L.date) || {}).next || {})[name]; if (!ch) return p;
  const top = Math.max(...L.sets.map(x => +x.kg || 0)); if (!top) return p;
  if (ch === 'up') return { ...p, kg: Math.round((top + ex.inc) * 100) / 100, reps: Array(n).fill(ex.lo || p.reps[0]), up: true, down: false, chosen: true };
  if (ch === 'down') return { ...p, kg: Math.max(0, Math.round((top - ex.inc) * 100) / 100), reps: Array(n).fill(ex.lo || p.reps[0]), up: false, down: false, chosen: true };
  return { ...p, kg: top, reps: p.kg === top ? p.reps : Array.from({ length: n }, (_, j) => Math.min(ex.hi || 99, (L.sets[j] || L.sets[L.sets.length - 1]).reps + 1)), up: false, down: false, chosen: true };
}
function nextAuto(x) { const r = proposal0(x.ex, x.name, addDays(S.date, 1), x.n); return r.up ? 'up' : r.down ? 'down' : 'keep'; }
function nextPick(x, withName) {
  const { ex, name, done } = x; if (deloadDay(S.date) || !ex.inc || ex.unit === 's' || !done.length || freeSlot(x) >= 0) return '';
  const top = Math.max(...done.map(d => +d.kg || 0)); if (!top) return '';
  const auto = nextAuto(x), cur = ((session(S.date) || {}).next || {})[name] || auto, inc = ex.inc;
  const opt = (v, t, kg) => `<button class="btn${cur === v ? ' on' : ''}" data-a="nextp" data-n="${esc(name)}" data-v="${v}" aria-pressed="${cur === v}">${t} ${nf(kg, 2)}<small>${v === auto ? 'sugerido' : '&nbsp;'}</small></button>`;
  return `<div class="nextp">${withName ? `<b>${esc(name)}</b><small class="n">${esc(setsTxt(done))}</small>` : '<p class="lbl" style="margin:14px 0 6px">La próxima vez</p>'}
  <div class="seg c3">${opt('down', 'Bajar a', Math.max(0, top - inc))}${opt('keep', 'Mantener', top)}${opt('up', 'Subir a', top + inc)}</div></div>`;
}
function proposal0(ex, name, date, n) {
  const hAll = history(name, date), hN = hAll.filter(x => !deloadDay(x.date)), h = hN.length ? hN : hAll, last = h[h.length - 1];
  if (!last) return { kg: ex.inc === 0 ? 0 : null, reps: Array(n).fill(ex.lo || ex.hi || 10), last: null, up: false };
  const top = Math.max(...last.sets.map(s => +s.kg || 0)), atTop = last.sets.filter(s => (+s.kg || 0) === top);
  if (ex.hi && ex.unit !== 's' && atTop.every(s => s.reps >= ex.hi) && ex.inc) {
    const kg = nextWeight(name, top, ex.inc);
    return { kg, reps: Array(n).fill(ex.lo), last, up: kg > top };
  }
  // dos sesiones seguidas con el mismo peso y todas las series por debajo del rango: baja un escalón
  if (ex.inc && ex.lo && ex.unit !== 's' && top > ex.inc && h.length >= 2) {
    const pv = h[h.length - 2], ptop = Math.max(...pv.sets.map(s => +s.kg || 0));
    if (ptop === top && atTop.every(s => s.reps < ex.lo) && pv.sets.filter(s => (+s.kg || 0) === top).every(s => s.reps < ex.lo))
      return { kg: Math.round((top - ex.inc) * 100) / 100, reps: Array(n).fill(ex.lo), last, up: false, down: true };
  }
  const reps = Array.from({ length: n }, (_, j) => { const ls = atTop[j] || atTop[atTop.length - 1]; return ex.unit === 's' ? ex.hi : ex.hi ? Math.min(ex.hi, ls.reps + 1) : ls.reps; });
  return { kg: top, reps, last, up: false };
}
const roundTo = (v, step) => Math.max(step, Math.round(v / step) * step);
const lastPain = zone => { const p = all('pain').filter(x => x.zone === zone).sort((a, b) => a.date < b.date ? -1 : 1).pop(); return p; };
const painToday = (date, zone) => all('pain').find(x => x.date === date && x.zone === zone);

/* ================= movimiento ================= */
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Muelle de Apple con dos parámetros: respuesta (s) y amortiguación (1 = sin rebote). Parte del valor visible y conserva la velocidad.
function spring({ from, to, v = 0, response = .35, damping = 1, onUpdate, onDone }) {
  const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
  let x = from, vel = v, last = performance.now(), id = 0, alive = true;
  const h = { stop() { alive = false; cancelAnimationFrame(id); } };
  if (RM()) { onUpdate(to); onDone && onDone(); return h; }
  const step = now => { if (!alive) return; let dt = Math.min(.064, (now - last) / 1000); last = now;
    while (dt > 0) { const st = Math.min(dt, 1 / 240); vel += (-k * (x - to) - c * vel) * st; x += vel * st; dt -= st; }
    if (Math.abs(x - to) < .4 && Math.abs(vel) < 8) { onUpdate(to); alive = false; onDone && onDone(); return; }
    onUpdate(x); id = requestAnimationFrame(step); };
  id = requestAnimationFrame(step); return h;
}
const project = (v, d = .998) => (v / 1000) * d / (1 - d);           // dónde acabaría un gesto lanzado
const rubber = (o, dim, c = .55) => (o * dim * c) / (dim + c * Math.abs(o)); // resistencia progresiva en los bordes
const velocity = hist => { if (hist.length < 2) return 0; const a = hist[0], b = hist[hist.length - 1]; return b[0] - a[0] > 0 ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0; };

/* ================= barra "Ahora": siguiente serie o descanso ================= */
let rT = 0, actx = null;
function beep() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + .25); } catch {} }
const restPrefs = () => (mem.meta.get('rest') || {}).data || {};
const restFor = (name, sec) => { const v = restPrefs()[name]; return isNum(v, 15, 900) ? v : sec; };
async function rememberRest(d) { const r = S.rest; if (!r || !r.name) return; r.base = Math.max(15, Math.min(900, (r.base || 90) + d));
  const m = { ...restPrefs(), [r.name]: r.base }; const keys = Object.keys(m); if (keys.length > 80) delete m[keys[0]]; await put('meta', { id: 'rest', data: m }); }
function startRest(sec, name) { S.rest = { end: Date.now() + sec * 1000, total: sec * 1000, beeped: false, name, base: sec }; pushRest(); clearInterval(rT); rT = setInterval(tick, 250); try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} renderDock(); }
function stopRest() { if (S.rest) { S.rest = null; pushRest(); } S.rest = null; clearInterval(rT); renderDock(); }
function tick() {
  if (!S.rest) return; const left = Math.round((S.rest.end - Date.now()) / 1000);
  if (left <= 0 && !S.rest.beeped) { S.rest.beeped = true; beep(); }
  if (left <= -8) return stopRest();
  const v = Math.max(0, left), t = $('#dock-t'), l = $('#dock-l');
  if (!t) return renderDock();
  t.textContent = Math.floor(v / 60) + ':' + pad(v % 60);
  const pb = $('#dock-p'); if (pb) pb.style.transform = `scaleX(${Math.max(0, Math.min(1, (S.rest.end - Date.now()) / S.rest.total))})`;
  if (left <= 0 && !$('#dock').classList.contains('end')) renderDock();
}
function renderDock() {
  const el = $('#dock'); let html = '', cls = '';
  const P = R && S.tab === 'hoy' ? plan(S.date) : null, x = P ? current(P) : null, j = x ? freeSlot(x) : -1;
  const nextTxt = x ? `${x.name}, serie ${j + 1} de ${x.n}` : '';
  if (S.rest && R) {
    const left = Math.round((S.rest.end - Date.now()) / 1000), v = Math.max(0, left);
    cls = left <= 0 ? 'rest end' : 'rest';
    html = `<div class="g"><small id="dock-l">${left <= 0 ? 'A por la siguiente' : S.pushOff ? 'Sin cobertura: avisa la app si la tienes abierta' : 'Descanso'}${x && !S.pushOff ? '. Después: ' + esc(nextTxt) : ''}</small><b id="dock-t" class="n" aria-live="off">${Math.floor(v / 60)}:${pad(v % 60)}</b></div>
      ${S.pushOff ? '' : ''}<button class="btn mini" data-a="rest-m" aria-label="Quitar 15 segundos">−15</button><button class="btn mini" data-a="rest-p" aria-label="Añadir 15 segundos">+15</button><button class="btn mini" data-a="rest-x">Saltar</button><i class="rp"><i id="dock-p" style="transform:scaleX(${Math.max(0, Math.min(1, (S.rest.end - Date.now()) / (S.rest.total || 1)))})"></i></i>`;
  } else if (x && (S.date !== today() || (session(S.date) || {}).start || P.items.some(y => y.done.length))) {
    const ex = x.ex, isS = ex.unit === 's', reps = x.p.reps[j] ?? x.p.reps[x.p.reps.length - 1];
    const big = isS ? reps + ' s' : x.p.kg == null ? reps + ' reps' : x.p.kg > 0 ? `${nf(x.p.kg, 2)} kg × ${reps}` : `${reps} reps`;
    html = `<div class="g"><small>${esc(nextTxt)}</small><b class="n">${esc(big)}</b></div><button class="go" data-a="log" data-i="${x.i}" data-j="${j}">${x.p.kg == null ? 'Anotar' : 'Hecha'}</button>`;
  }
  el.className = cls; el.innerHTML = html; el.hidden = !html;
  document.body.classList.toggle('docked', !!html);
}

/* ================= pantalla Hoy ================= */
function plan(date) {
  const code = codeFor(date); if (!code || !R.sessions[code]) return null;
  const ses = R.sessions[code], w = cycleWeek(date), s = session(date), alt = (s && s.alt) || {}, swap = (s && s.swap) || {}, adj = (s && s.adj) || {};
  let g = 0; const grp = ses.ex.map((e, i) => { const id = g; if (!e.ss) g++; return id; });
  const pains = Object.fromEntries(ZN().map(z => [z, (painToday(date, z) || {}).v || 0]));
  const has = (list, name) => (list || []).some(k => name.includes(k)), dl = deloadOn(date);
  const items = ses.ex.map((ex, i) => {
    let name = Object.hasOwn(swap, String(i)) ? swap[i] : alt[i] && ex.alt ? ex.alt : ex.n, skip = '', note = ex.note, hurt = false, lighter = false;
    for (const z of zones()) {
      if (pains[z.name] < (z.threshold || 3)) continue;
      if (Object.hasOwn(z.swap || {}, name)) { name = z.swap[name]; note = 'Cambiado por la molestia en ' + z.name; hurt = true; }
      if (has(z.skip, name)) { skip = 'Hoy no: molestia en ' + z.name; hurt = true; }
      for (const [k, t] of Object.entries(z.notes || {})) if (name.includes(k)) { note = t; hurt = true; }
      if (has(z.lighter, name)) { lighter = true; hurt = true; }
    }
    let n = dl ? Math.ceil(setsFor(ex, w) / 2) : setsFor(ex, w); const p = proposal(ex, name, date, n);
    if (lighter && p.kg) { p.kg = Math.max(0, p.kg - (ex.inc || 2.5)); p.up = false; }
    if (dl && p.kg && ex.inc) { p.kg = roundTo(p.kg * .9, ex.inc); p.up = p.down = false; }
    const a = adj[i]; if (a) { n = a.n; if (a.kg !== null) p.kg = a.kg; p.reps = Array(n).fill(a.reps); p.up = p.down = false; p.adj = true; }
    return { i, ex, name, n, p, note, hurt, skip, g: grp[i], swapped: Object.hasOwn(swap, String(i)), done: setsOn(date, name) };
  });
  return { code, ses, w, items, pains, dl };
}
const freeSlot = x => { for (let j = 0; j < x.n; j++) if (!x.done.some(d => d.order === j + 1)) return j; return -1; };
const fmtSet = (s, isS) => isS ? s.reps + ' s' : (s.kg ? nf(s.kg, 2) + '×' : '') + s.reps;
const setsTxt = sets => sets.map(x => (x.kg ? nf(x.kg, 2) + '×' : '') + x.reps).join(', ');
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
function spark(ys) {
  if (ys.length < 2) return '';
  const W = 56, H = 24, lo = Math.min(...ys), hi = Math.max(...ys), r = hi - lo || 1;
  const pt = (v, i) => (i / (ys.length - 1) * (W - 4) + 2).toFixed(1) + ' ' + (H - 3 - (v - lo) / r * (H - 6)).toFixed(1);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="M${ys.map(pt).join('L')}" fill="none" stroke="var(--acc)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function current(P) {
  { const ss = session(S.date); if (ss && ss.fin) return null; }
  const items = P.items.filter(x => !x.skip);
  const f = S.focus != null && items.find(x => x.i === S.focus && freeSlot(x) >= 0); if (f) return f;
  const first = items.find(x => freeSlot(x) >= 0); if (!first) return null;
  // superserie: alterna entre los ejercicios del grupo, el que lleve menos series primero
  const grp = items.filter(x => x.g === first.g && freeSlot(x) >= 0);
  return grp.reduce((a, x) => x.done.length < a.done.length ? x : a, grp[0]);
}
function vHoy() {
  const date = S.date, P = plan(date), s = session(date), isToday = date === today();
  const day = fdate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  const top = extra => `<div class="htop"><span class="pill day${isToday ? ' on' : ''}"><i aria-hidden="true"></i>${isToday ? 'Hoy, ' + esc(fdate(date, { weekday: 'long' })) + ' ' + +date.slice(8) : esc(cap(day))}</span>${extra || ''}<button class="pill" data-a="pick">Cambiar</button></div>`;
  if (!P) { let nd = null; for (let k = 1; k <= 7 && !nd; k++) if (codeFor(addDays(date, k))) nd = addDays(date, k);
    const k = nd ? dayDiff(date, nd) : 0, NS = nd && R.sessions[codeFor(nd)];
    return `<header class="hoyh rest pre">${top()}<h1>Descanso</h1>${NS ? `<b class="num1 n">${k}<small>${k === 1 ? 'día' : 'días'}</small></b><p class="hs">para ${esc(NS.name)}</p>` : ''}<div class="gapv"></div></header>`
      + dayTiles(date) + (isToday ? readyCard(date) + habitsCard(date) + healthCard(date) + dash(date, false) + backupNag() : '') + vRest(date); }
  const needsCheck = ZN().length && ZN().some(z => !painToday(date, z)) && !(s && s.checked);
  const hurtNow = ZN().filter(z => (painToday(date, z) || {}).v > 0).map(z => cap(z) + ' ' + painToday(date, z).v);
  const painLine = ZN().length && !needsCheck ? `<button class="list-btn painl" data-a="painsheet">${hurtNow.length ? 'Molestias: ' + esc(hurtNow.join(', ')) + '. Cambiar' : 'Sin molestias hoy. Anotar molestia'}</button>` : '';
  const check = needsCheck ? `<section class="card pad"><p class="big" style="margin-bottom:12px">¿Alguna molestia antes de empezar?</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn main" data-a="nopain">Ninguna</button><button class="btn" data-a="painsheet">Anotar molestia</button></div></section>` : '';
  const planned = P.items.filter(x => !x.skip).reduce((a, x) => a + x.n, 0), done = P.items.reduce((a, x) => a + x.done.length, 0);
  const doneSets = P.items.flatMap(x => x.done), vol = doneSets.reduce((a, d) => a + (+d.kg || 0) * (+d.reps || 0), 0);
  const ts = doneSets.map(d => Date.parse(d.ts)).filter(Boolean).sort((a, b) => a - b);
  const t0 = s && s.start ? Date.parse(s.start) : ts[0], running = isToday && !!t0 && !(s && s.end) && !!current(P), onPause = running && !!(s && s.pauseAt);
  const t1 = s && s.end ? Date.parse(s.end) : running ? Date.now() : ts[ts.length - 1];
  const el = t0 && t1 ? Math.max(0, t1 - t0 - ((s && s.paused) || 0) - (onPause ? Date.now() - Date.parse(s.pauseAt) : 0)) : 0, mins = Math.round(el / 60000), dur = fmtMins(mins);
  const kcalNow = liveKcal(doneSets, mins);
  const started = done > 0 || !!(s && s.start), live = P.items.filter(x => !x.skip);
  const cur = current(P), show = S.open != null ? S.open : cur ? cur.i : null;
  const jd = x => !!S.justDone && S.justDone.d === date && S.justDone.i === x.i;
  const rank = x => x.i === show ? 0 : jd(x) && !x.skip ? 1 : x.skip ? 4 : freeSlot(x) < 0 && x.done.length ? 3 : 2;
  const cards = P.items.map((x, k) => ({ x, k })).sort((a, b) => rank(a.x) - rank(b.x) || a.k - b.k)
    .map(({ x, k }) => x.skip ? exCard(P, x, k) : x.i === show || (jd(x) && rank(x) === 1) ? exCard(P, x, k, x === cur) : compactCard(x)).join('');
  const fin = (s && s.fin) || (!cur && done > 0), SM = fin ? summary(date) : null;
  const allDone = SM ? sumCard(SM, P) : '';
  const c = s ? s.cinta : 0;
  const tail = `<h2 class="sec">Al terminar</h2>
  <section class="card"><p class="lbl">Cinta inclinada, en minutos</p><div class="seg c6">${[0, 10, 15, 20, 25, 30].map(m => `<button class="btn${s && s.cintaSet && c === m ? ' on' : ''}" data-a="cinta" data-v="${m}" aria-pressed="${!!(s && s.cintaSet && c === m)}">${m}</button>`).join('')}</div></section>
  <section class="card"><p class="lbl">Notas</p><textarea id="nota" data-f="nota" aria-label="Notas de la sesión" placeholder="Qué has cambiado, cómo te has sentido">${esc(s ? s.nota : '')}</textarea></section>`;
  const finBtn = done && !fin ? '<button class="btn main wide" data-a="finish" style="margin-top:4px"><i class="hf" aria-hidden="true"></i><span>Terminar sesión</span></button>' : fin && s && s.fin ? '<button class="list-btn add" data-a="unfinish">Seguir con la sesión</button>' : '';
  const pre = isToday && !started;
  const estMin = Math.round(live.reduce((a, x) => a + x.n * ((x.ex.rest || 90) + 40), 0) / 60 / 5) * 5 + 5;
  const stat = (l, v) => `<div><span>${l}</span><b class="n">${v}</b></div>`, frac = planned ? Math.min(1, done / planned) : 0;
  const route = (l1, x1, l2, x2) => `<div class="route"><span>${l1}</span><span>${l2}</span><b>${esc(x1 ? x1.name : '–')}</b><b>${esc(x2 ? x2.name : '–')}</b></div>
    <div class="trk" role="progressbar" aria-valuemin="0" aria-valuemax="${planned}" aria-valuenow="${done}" aria-label="Series hechas"><i style="width:${(frac * 100).toFixed(1)}%"></i><em style="left:${(4 + frac * 92).toFixed(1)}%" aria-hidden="true">${DUMB}</em></div>`;
  const hero = () => {
    if (fin) return `<header class="hoyh fin">${top()}<h1>${esc(P.ses.name)}</h1></header>`;
    if (started) { const nx = live.filter(x => x !== cur && freeSlot(x) >= 0)[0];
      const pz = running ? `<button class="pill ic${onPause ? ' on' : ''}" data-a="spause" aria-label="${onPause ? 'Seguir' : 'Pausar'} la sesión">${onPause ? PLAY : '<svg viewBox="0 0 12 14" width="13" height="15" aria-hidden="true"><rect x="1" y="1" width="3.6" height="12" rx="1.2" fill="currentColor"/><rect x="7.4" y="1" width="3.6" height="12" rx="1.2" fill="currentColor"/></svg>'}</button>` : '';
      return `<header class="hoyh live">${top(pz)}<h1>${esc(P.ses.name)}</h1><b class="num1 n" id="dur"${running && !onPause ? ` data-t0="${t0 + ((s && s.paused) || 0)}"` : ''}>${hms(el)}</b><p class="hs">${onPause ? 'En pausa' : running ? 'Tiempo de sesión' : 'Duración'}</p>
      <section class="glass">${route('Ahora', cur, nx ? 'Después' : 'Después, fin', nx)}<div class="h3">${stat('Series', done + '<small> de ' + planned + '</small>')}${stat('Volumen', nf(vol, 0) + '<small> kg</small>')}${stat('Gasto', kcalNow != null ? kcalNow + '<small> kcal</small>' : '–')}</div>
      <p class="hn">${P.dl ? 'Semana de descarga: la mitad de las series, un 10 % menos de peso y RIR 3 o más.' : rirTxt(P.w)}</p></section></header>`; }
    const by = {}; live.forEach(x => { if (x.ex.m) by[x.ex.m] = (by[x.ex.m] || 0) + x.n; }); const foc = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    const toMove = live.reduce((a, x) => a + (x.ex.unit === 's' || !(x.p.kg > 0) ? 0 : Array.from({ length: x.n }, (_, j) => +(x.p.reps[j] ?? x.p.reps[x.p.reps.length - 1]) || 0).reduce((p, r) => p + r, 0) * x.p.kg), 0);
    return `<header class="hoyh pre">${top()}<h1>${esc(P.ses.name)}</h1><b class="num1 n">${estMin}<small>min</small></b><p class="hs">Estimado, ${live.length} ejercicios</p>
      <section class="glass">${route('Primero', live[0], 'Último', live[live.length - 1])}<div class="h3">${stat('Foco', foc ? esc(cap(foc[0])) : '–')}${stat('Series', planned)}${stat('Por mover', toMove ? nf(toMove, 0) + '<small> kg</small>' : '–')}</div></section>
      ${pre ? `<button class="cta" data-a="sstart">${PLAY}Empezar entrenamiento</button>` : ''}</header>`; };
  const intro = pre ? readyCard(date, needsCheck) + habitsCard(date) + healthCard(date) + weekMini(date) + coachCard() + backupNag() : '';
  return hero() + (!done ? dayTiles(date) : '') + intro + allDone + (pre ? '' : check) + (pre || fin ? '' : painLine) + (pre ? '<h2 class="sec">Ejercicios</h2>' : '') + cards + tail + finBtn;
}
function vRest(date) {
  const dow = dt(date).getDay(), mob = (R.mobilityDays || []).includes(dow);
  let nd = null; for (let k = 1; k <= 7 && !nd; k++) if (codeFor(addDays(date, k))) nd = addDays(date, k);
  const NP = nd && plan(nd), k = nd ? dayDiff(date, nd) : 0;
  const when = k === 1 ? 'Mañana' : fdate(nd || date, { weekday: 'long' }).replace(/^./, c => c.toUpperCase());
  const rows = NP ? NP.items.filter(x => !x.skip).map(x => { const ex = x.ex, isS = ex.unit === 's';
    const range = ex.hi ? (ex.lo === ex.hi ? ex.hi : ex.lo + '–' + ex.hi) + (isS ? ' s' : '') : 'al fallo';
    return `<div class="row">${muscleThumb(ex)}<div class="g"><b>${esc(x.name)}</b><small class="n">${x.n} series de ${range}</small></div>${x.p.kg ? `<span class="v n">${nf(x.p.kg, 2)}<small> kg</small></span>` : ''}</div>`; }).join('') : '';
  const s = session(date), MB = R.mobility || [], doneB = (s && s.mob) || [], mins = MB.reduce((a, b) => a + b.mins, 0);
  const mobCard = MB.length ? `<h2 class="sec">Movilidad${mins ? ', unos ' + mins + ' min' : ''}</h2><section class="card">${MB.map((b, k) => { const ok = doneB.includes(k);
    return `<button class="row mob${ok ? ' ok' : ''}" data-a="mob" data-k="${k}" aria-pressed="${ok}"><div class="g"><b>${esc(b.name)}</b><small>${esc(b.detail || b.items.slice(0, 3).join(', '))}</small></div><span class="v n">${b.mins}<small> min</small></span><span class="tick" aria-hidden="true"></span></button>`; }).join('')}</section>
    ${doneB.length === MB.length ? '<p class="sub foot ok" style="margin-top:-12px">Movilidad hecha. Mañana llegas más suelto.</p>' : ''}` : '';
  return `<section class="card pad"><p class="big">${mob ? 'Día de movilidad' : 'Día de descanso'}</p><p class="sub" style="margin:4px 0 0">Recuperar también es entrenar.</p></section>${mob || doneB.length ? mobCard : ''}
  ${NP ? `<h2 class="sec">${esc(when)}: ${esc(NP.ses.name)}</h2><section class="card">${rows}</section>` : ''}
  <button class="btn wide" data-a="pick">Entrenar hoy igualmente</button>`;
}
function weekVol(from, to) { let v = 0; for (let d = from; d <= to; d = addDays(d, 1)) for (const x of idx().byDate.get(d) || []) if (isWork(x)) v += (+x.kg || 0) * (+x.reps || 0); return v; }
function nextRow(x) {
  const { ex, name, done } = x; if (deloadDay(S.date) || !ex.inc || ex.unit === 's' || !done.length || freeSlot(x) >= 0) return null;
  const top = Math.max(...done.map(d => +d.kg || 0)); if (!top) return null;
  const auto = nextAuto(x), cur = ((session(S.date) || {}).next || {})[name] || auto, inc = ex.inc, kg = { down: Math.max(0, top - inc), keep: top, up: top + inc };
  const b = (v, sym, l) => `<button class="btn${cur === v ? ' on' : ''}" data-a="nextp" data-n="${esc(name)}" data-v="${v}" aria-pressed="${cur === v}" aria-label="${l} ${nf(kg[v], 2)} kilos${v === auto ? ', sugerido' : ''}">${sym}</button>`;
  return { cur, auto, html: `<div class="np"><div class="g"><b>${esc(name)}</b><small class="n">${nf(kg[cur], 2)} kg${cur === auto ? ', sugerido' : ''}</small></div><div class="seg c3">${b('down', '−', 'Bajar a')}${b('keep', '=', 'Mantener')}${b('up', '+', 'Subir a')}</div></div>` };
}
function sumCard(M, P) {
  const mon = monday(S.date), wk = weekVol(mon, S.date), lw = weekVol(addDays(mon, -7), addDays(S.date, -7)), wd = lw ? Math.round((wk - lw) / lw * 100) : null;
  const X = xpStats(), got = X.byDay.get(S.date) || 0, before = X.xp - [...X.byDay].filter(([d]) => d >= S.date).reduce((a, [, g]) => a + g, 0);
  const up = levelOf(before).L < levelOf(before + got).L ? levelOf(before + got).L : 0;
  const rows = P ? P.items.filter(x => !x.skip).map(nextRow).filter(Boolean) : [];
  const nUp = rows.filter(r => r.cur === 'up').length, nDown = rows.filter(r => r.cur === 'down').length, nKeep = rows.length - nUp - nDown;
  const plan = [nUp && `subes ${nUp}`, nKeep && `mantienes ${nKeep}`, nDown && `bajas ${nDown}`].filter(Boolean);
  const dv = M.prevVol != null ? M.vol - M.prevVol : null, mins = M.mins != null && M.mins >= 5 ? M.mins : null;
  const cell = (l, v) => `<div><span>${l}</span><b class="n">${v}</b></div>`;
  const chip = (good, txt) => `<span class="chip${good ? ' ok' : ''}">${good ? '↑' : '↓'} ${txt}</span>`;
  const chips = [dv != null && Math.abs(dv) >= 1 ? chip(dv > 0, `${nf(Math.abs(dv), 0)} kg frente al ${esc(fdate(M.prevDate, { day: 'numeric', month: 'short' }))}`) : '',
    wd != null && wd !== 0 ? chip(wd > 0, `${Math.abs(wd)} % en la semana`) : ''].filter(Boolean).join('');
  const open = S.nextOpen;
  return `<section class="card sumc"><div class="sumh"><span class="ck" aria-hidden="true"></span><div><b>Sesión completada</b><small>${M.recs.length ? (M.recs.length === 1 ? '1 récord' : M.recs.length + ' récords') + ' hoy' : up ? 'Subes al nivel ' + up : 'Buen trabajo'}</small></div></div>
  <div class="sumg4${(mins || M.kcal ? 1 : 0) + (shown('level') ? 1 : 0) === 2 ? '' : ' c3'}">${cell('Volumen', nf(M.vol, 0) + '<small> kg</small>')}${cell('Series', M.sets)}${mins ? cell('Duración', fmtMins(mins)) : M.kcal ? cell('Gasto', M.kcal + '<small> kcal</small>') : ''}${shown('level') ? cell('XP', got ? '+' + nf(got, 0) : '–') : ''}</div>
  ${chips ? `<div class="chips">${chips}</div>` : ''}
  ${M.recs.length ? `<div class="recs">${M.recs.map(r => `<div class="row"><div class="g"><b>${esc(r.name)}</b><small>Nuevo récord</small></div><span class="v n recc">${esc(fmtSet(r.set, false))}</span></div>`).join('')}</div>` : ''}
  ${rows.length ? `<button class="row nph" data-a="nextopen" aria-expanded="${!!open}"><div class="g"><b>La próxima vez</b><small>${esc(cap(plan.join(', ')))}</small></div><span class="v">${open ? 'Cerrar' : 'Revisar'}</span></button>${open ? `<div class="nplist">${rows.map(r => r.html).join('')}</div>` : ''}` : ''}
  <button class="btn wide sharebtn" data-a="sharesum">Compartir resumen</button></section>`;
}
function compactCard(x) {
  const isS = x.ex.unit === 's', fin = freeSlot(x) < 0 && x.done.length;
  const range = x.ex.hi ? (x.ex.lo === x.ex.hi ? x.ex.hi : x.ex.lo + '–' + x.ex.hi) + (isS ? ' s' : '') : 'al fallo';
  const line = fin ? x.done.map(d => fmtSet(d, isS)).join(', ')
    : (x.p.kg ? nf(x.p.kg, 2) + ' kg, ' : '') + x.n + ' series de ' + range + (x.done.length ? ` (${x.done.length} hechas)` : '');
  return `<button class="card ex compact${fin ? ' fin' : ''}" data-k="${x.i}" data-a="open" data-i="${x.i}">
    ${muscleThumb(x.ex)}<span class="g"><b>${esc(x.name)}</b><small class="n">${esc(line)}<span class="vh">. ${fin ? 'Terminado' : 'Pendiente'}</span></small></span></button>`;
}
function exCard(P, x, k, isCur) {
  const { ex, name, n, p, done } = x;
  if (x.skip) return `<section class="card ex" data-k="${x.i}"><div class="top"><h2>${esc(name)}</h2></div><p class="note hurt">${esc(x.skip)}</p></section>`;
  const isS = ex.unit === 's', bw = ex.inc === 0 && !(p.kg > 0);
  const range = ex.hi ? (ex.lo === ex.hi ? ex.hi : ex.lo + '–' + ex.hi) + (isS ? ' s' : ' reps') : 'al fallo';
  const target = isS ? `<b class="n">${ex.hi} s</b><span>${n} series</span>` : bw ? `<b class="n">${p.reps[0] ? p.reps.join(', ') : range}</b><span>peso corporal, ${range}</span>`
    : p.kg == null ? `<b class="n">–</b><span>${range}. Primera vez: anota el peso en la primera serie.</span>` : `<b class="n">${nf(p.kg, 2)} kg</b><span>${range}</span>${p.up ? '<span class="up">sube peso</span>' : p.down ? '<span class="dn">baja peso</span>' : ''}`;
  const last = '';
  const firstK = P.items.findIndex(y => !y.skip && !y.ex.wu), hasWu = P.items.some(y => !y.skip && y.ex.wu), wn = isS || ex.wu || !(p.kg > 20) ? 0 : ex.warmN != null ? ex.warmN : !hasWu && ((k === firstK && ex.rest >= 120) || ex.rest >= 180) ? 3 : 0;
  const WU = ({ 0: [], 1: [[.6, 8]], 2: [[.5, 8], [.75, 4]], 3: [[.5, 8], [.7, 5], [.85, 3]] }[wn]).map(([f, r]) => ({ kg: roundTo(p.kg * f, ex.inc || 2.5), reps: r })), wDone = warmsOn(S.date, name);
  const warmRows = WU.map((w, k) => { const d = wDone.find(s => s.order === 101 + k);
    return `<div class="sr warm${d ? ' done' : ''}" role="row"><span class="num">C</span><span class="prev">Calentamiento</span><span class="val">${nf(d ? d.kg : w.kg, 2)}</span><span class="val">${d ? d.reps : w.reps}</span>
    <button class="chk" data-a="${d ? 'edit' : 'logwarm'}" data-id="${d ? esc(d.id) : ''}" data-i="${x.i}" data-k="${k}" data-kg="${w.kg}" data-r="${w.reps}" aria-label="${d ? 'Calentamiento hecho. Editar' : 'Marcar calentamiento ' + (k + 1)}"></button></div>`; }).join('');
  const warm = '';
  const best = Math.max(0, ...history(name, S.date).map(h => bestE1(h.sets)));
  const count = Math.max(n, done.length), prevSets = p.last ? p.last.sets : [];
  const rows = Array.from({ length: count }, (_, j) => {
    const d = done.find(s => s.order === j + 1), pv = prevSets[j], prev = pv ? fmtSet(pv, isS) : '–';
    if (d) { const rec = best && e1(+d.kg, +d.reps) > best + .01, T = { f: 'F', d: 'D' }[d.t];
      return `<div class="sr done${rec ? ' rec' : ''}" role="row"><span class="num">${T || j + 1}</span><span class="prev">${esc(prev)}</span>
      <button class="val${isS || bw ? ' dash' : ''}" data-a="edit" data-id="${esc(d.id)}" aria-label="Serie ${j + 1}: ${isS ? d.reps + ' segundos' : nf(d.kg, 2) + ' kilos por ' + d.reps}${rec ? ', récord' : ''}. Editar">${isS || bw ? '' : nf(d.kg, 2)}</button><button class="val" data-a="edit" data-id="${esc(d.id)}" tabindex="-1" aria-hidden="true">${d.reps}</button>
      <button class="chk" data-a="edit" data-id="${esc(d.id)}" tabindex="-1" aria-hidden="true"></button></div>`; }
    const pr = p.reps[j] ?? p.reps[p.reps.length - 1];
    return `<div class="sr" role="row"><span class="num">${j + 1}</span>${pv ? `<button class="prev" data-a="logprev" data-i="${x.i}" data-j="${j}" aria-label="Repetir ${esc(prev)} de la última vez">${esc(prev)}</button>` : `<span class="prev">${esc(prev)}</span>`}
    <button class="val ghost${isS || bw || p.kg == null ? ' dash' : ''}" data-a="logedit" data-i="${x.i}" data-j="${j}" aria-label="${isS || bw || p.kg == null ? '' : nf(p.kg, 2) + ' kilos por '}${pr}${isS ? ' segundos' : ' repeticiones'}. Cambiar la serie ${j + 1}">${isS || bw || p.kg == null ? '' : nf(p.kg, 2)}</button><button class="val ghost" data-a="logedit" data-i="${x.i}" data-j="${j}" tabindex="-1" aria-hidden="true">${pr}</button>
    <button class="chk" data-a="log" data-i="${x.i}" data-j="${j}" aria-label="Marcar serie ${j + 1} como hecha"></button></div>`;
  }).join('');
  const grouped = S.grp && S.grp.has(x.i), pend = count - done.length, gr = p.reps[done.length] ?? p.reps[p.reps.length - 1] ?? ex.lo ?? 8;
  const seg = `<div class="seg c2 gseg" role="group" aria-label="Cómo editar las series"><button class="btn${grouped ? '' : ' on'}" data-a="grp" data-i="${x.i}" data-v="0" aria-pressed="${!grouped}">Serie a serie</button><button class="btn${grouped ? ' on' : ''}" data-a="grp" data-i="${x.i}" data-v="1" aria-pressed="${grouped}">Agrupadas</button></div>`;
  const gst = (f, val, unit, lbl) => `<div class="gst"><span>${lbl}</span><div><button class="btn" data-a="gadj" data-i="${x.i}" data-f="${f}" data-d="-1" aria-label="Menos ${lbl.toLowerCase()}">−</button><b class="n">${val}${unit ? `<small> ${unit}</small>` : ''}</b><button class="btn" data-a="gadj" data-i="${x.i}" data-f="${f}" data-d="1" aria-label="Más ${lbl.toLowerCase()}">+</button></div></div>`;
  const gview = `<div class="gset">${gst('n', count, '', 'Series')}${isS || bw ? '' : gst('kg', p.kg == null ? '–' : nf(p.kg, 2), '', 'Peso, kg')}${gst('reps', gr, isS ? 's' : '', isS ? 'Segundos' : 'Reps')}</div>
  <p class="sub gsub">${done.length ? `Hechas: ${esc(setsTxt(done))}. ` : ''}${pend > 0 ? `Cambia ${pend === 1 ? 'la serie que falta' : 'las ' + pend + ' series que faltan'} a la vez.` : 'No quedan series por hacer.'}${p.adj ? ` <button class="link" data-a="greset" data-i="${x.i}">Volver a lo propuesto</button>` : ''}</p>`;
  const cellify = h => h.replace(/<button class="(prev|val|chk)([^"]*)"([^>]*)>([^<]*)<\/button>/g, '<span role="cell" class="cw"><button class="$1$2"$3>$4</button></span>').replace(/<span class="(num|prev|val|chk)/g, '<span role="cell" class="$1');
  const dots = grouped ? seg + gview : seg + `<div class="sets" role="table" aria-label="Series de ${esc(name)}"><div class="sh" role="row"><span role="columnheader">Serie</span><span role="columnheader">Anterior</span><span role="columnheader">${isS ? '' : 'kg'}</span><span role="columnheader">${isS ? 's' : 'Reps'}</span><span role="columnheader"><span class="vh">Hecha</span></span></div>${cellify(warmRows + rows)}</div>
  <div class="addrm"><button class="list-btn add" data-a="log" data-i="${x.i}" data-j="${count}" data-new="1">Añadir serie</button>${count > done.length ? `<button class="list-btn add rm" data-a="gadj" data-i="${x.i}" data-f="n" data-d="-1" aria-label="Quitar la serie ${count}, que aún no has hecho">Quitar serie</button>` : ''}</div>`;
  const ses = session(S.date), myNote = ses && ses.notes && ses.notes[name], lastNote = prevNote(name, S.date);
  const mates = P.items.filter(y => y.g === x.g && y !== x);
  const howB = `<div class="links">${howOf(name) || mkOf(name) ? `<button class="howb" data-a="how" data-n="${esc(name)}">Cómo se hace</button>` : ''}<button class="howb" data-a="note" data-n="${esc(name)}">${myNote ? 'Editar nota' : 'Nota'}</button><button class="howb" data-a="swap" data-i="${x.i}">Cambiar</button></div>
  ${mates.length ? `<p class="note">Superserie con ${esc(mates.map(m => m.name).join(' y '))}: alterna una serie de cada.</p>` : ''}
  ${myNote ? `<p class="exnote">${esc(myNote)}</p>` : lastNote ? `<p class="note">La última vez: ${esc(lastNote)}</p>` : ''}`;
  const long = isCur && count >= 4, pos = Math.min(count, done.length + 1);
  return `<section class="card ex${isCur ? ' cur' : ''}${long ? ' long' : ''}" data-k="${x.i}"><div class="top"><h2>${esc(name)}${ex.wu ? '<span class="wutag">Calentamiento</span>' : ''}</h2>${long ? `<span class="pos n" aria-label="Serie ${pos} de ${count}">${pos}/${count}</span>` : ''}${ex.alt ? `<button class="alt" data-a="alt" data-i="${x.i}">${name === ex.n ? 'Alternativa' : 'Original'}</button>` : ''}</div>
  <div class="target">${target}</div>${p.down ? `<p class="note">Dos sesiones por debajo de ${ex.lo} repeticiones con ${nf(p.kg + ex.inc, 2)} kg. Baja ${nf(ex.inc, 2)} kg, completa el rango y vuelve a subir desde ahí.</p>` : ''}${last}${warm}${howB}${x.note ? `<p class="note${x.hurt ? ' hurt' : ''}">${esc(x.note)}</p>` : ''}${p.chosen && !done.length ? '<p class="note">Lo decidiste al terminar la última vez.</p>' : ''}${dots}${nextPick(x)}</section>`;
}

/* ================= hoja inferior ================= */
const SH = { y: 0, h: 1, anim: null, closing: false, moved: false };
function setSheetY(y) { SH.y = y; $('#sheet .in').style.transform = `translate3d(0,${y}px,0)`; $('#scrim').style.opacity = Math.max(0, Math.min(1, 1 - y / SH.h)); }
function openSheet(html) {
  $('#sheet-in').innerHTML = html; const root = $('#sheet'); $('#sheet .in').setAttribute('aria-label', (($('#sheet-in .big') || $('#sheet-in h2') || {}).textContent || 'Detalle').trim().slice(0, 60));
  if (!root.hidden && !SH.closing) return;   // solo cambia el contenido
  const wasHidden = root.hidden; root.hidden = false;
  if (wasHidden) { SH.ret = document.activeElement; requestAnimationFrame(() => $('#sheet .in').focus({ preventScroll: true })); } SH.closing = false; SH.h = $('#sheet .in').offsetHeight || 400;
  if (SH.anim) SH.anim.stop(); if (wasHidden) setSheetY(SH.h);   // si se estaba cerrando, sigue desde donde está
  SH.anim = spring({ from: SH.y, to: 0, response: .4, damping: 1, onUpdate: setSheetY });
}
function dismissSheet(v = 0) {
  const root = $('#sheet'); S.sheet = null; if (root.hidden || SH.closing) return;
  SH.closing = true; SH.h = $('#sheet .in').offsetHeight || 400; if (SH.anim) SH.anim.stop();
  SH.anim = spring({ from: SH.y, to: SH.h + 24, v, response: .32, damping: 1, onUpdate: setSheetY, onDone: () => { root.hidden = true; SH.closing = false; SH.anim = null; const r = SH.ret; SH.ret = null; if (r && r.isConnected && r !== document.body) r.focus({ preventScroll: true }); } });
}
function closeSheet(v) { dismissSheet(v); render(); }
(() => { const panel = $('#sheet .in'); let d = null;
  panel.addEventListener('pointerdown', e => { if (SH.closing) return; d = { y0: e.clientY, start: SH.y, hist: [[e.timeStamp, e.clientY]], on: false, id: e.pointerId }; });
  panel.addEventListener('pointermove', e => { if (!d) return; const dy = e.clientY - d.y0;
    if (!d.on) { if (Math.abs(dy) < 10) return; if (dy > 0 && panel.scrollTop > 0) { d = null; return; } d.on = true; panel.setPointerCapture(d.id); if (SH.anim) SH.anim.stop(); d.start = SH.y; d.y0 = e.clientY; }
    let y = d.start + e.clientY - d.y0; if (y < 0) y = -rubber(-y, SH.h); setSheetY(y);
    d.hist.push([e.timeStamp, e.clientY]); if (d.hist.length > 6) d.hist.shift(); });
  const end = () => { if (!d) return; const g = d; d = null; if (!g.on) return; SH.moved = true; setTimeout(() => { SH.moved = false; }, 60);
    const v = velocity(g.hist); if (SH.y + project(v) > SH.h * .45) return closeSheet(v);
    SH.anim = spring({ from: SH.y, to: 0, v, response: .3, damping: .8, onUpdate: setSheetY }); };
  panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
})();
function editSheet() {
  const st = S.sheet, isS = st.unit === 's';
  openSheet(`<p class="big">${esc(st.name)}</p><p class="sub" style="margin:2px 0 6px">${st.t === 'w' ? 'Calentamiento' : 'Serie ' + st.order}</p>
  ${st.bw ? '' : `<div class="step"><button class="btn" data-a="sk" data-d="-1" aria-label="Menos peso">−</button><div><b>${nf(st.kg, 2)}</b><small>kg</small></div><button class="btn" data-a="sk" data-d="1" aria-label="Más peso">+</button></div>`}
  <div class="step"><button class="btn" data-a="sr" data-d="-1" aria-label="Menos">−</button><div><b>${st.reps}</b><small>${isS ? 'segundos' : 'repeticiones'}</small></div><button class="btn" data-a="sr" data-d="1" aria-label="Más">+</button></div>
  ${st.t === 'w' || isS ? '' : `<p class="lbl" style="margin-top:6px">Tipo de serie</p><div class="seg c3">${[['', 'Normal'], ['f', 'Al fallo'], ['d', 'Drop set']].map(([k, l]) => `<button class="btn${(st.t || '') === k ? ' on' : ''}" data-a="stype" data-v="${k}">${l}</button>`).join('')}</div>`}
  ${!st.bw && !isS && st.kg > 0 ? platesHtml(st.kg) : ''}
  ${isS || st.t === 'w' ? '' : `<p class="lbl" style="margin-top:6px">RIR (repeticiones en reserva)</p><div class="seg c5">${[0, 1, 2, 3, 4].map(v => `<button class="btn${st.rir === v ? ' on' : ''}" data-a="srir" data-v="${v}">${v}</button>`).join('')}</div>`}
  <div style="display:flex;gap:8px;margin-top:16px"><button class="btn main" style="flex:1" data-a="ssave">${st.id ? 'Guardar' : 'Marcar serie'}</button>${st.id ? '<button class="btn hurt" data-a="sdel">Borrar</button>' : ''}<button class="btn" data-a="sclose">Cancelar</button></div>`);
}
function zoneSummary(Z) { const p = []; if ((Z.skip || []).length) p.push('quita ' + Z.skip.length); if ((Z.lighter || []).length) p.push('baja peso en ' + Z.lighter.length); const sw = Object.keys(Z.swap || {}).length; if (sw) p.push('cambia ' + sw); return p.length ? p.join(', ') + (p.length === 1 && (Z.skip || []).length === 1 ? ' ejercicio.' : ' ejercicios.') : 'añade avisos de técnica.'; }
function painSheet() {
  const vals = S.sheet.vals;
  openSheet(`<p class="big" style="margin-bottom:4px">Molestias</p><p class="sub" style="margin-bottom:8px">De 0 a 10. Mueve cada zona y la sesión se recalcula al guardar.</p>
  ${zones().map(Z => { const z = Z.name, v = vals[z] || 0, on = v >= (Z.threshold || 3);
    return `<div class="pz"><div class="pzt"><b>${esc(cap(z))}</b><span class="n${on ? ' hurt' : ''}">${v} de 10</span></div><input type="range" min="0" max="10" step="1" value="${v}" data-f="pain" data-z="${esc(z)}" aria-label="Molestia en ${esc(z)}"><small class="${on ? 'hurt' : 'mut'}">${on ? 'La sesión se adapta: ' + esc(zoneSummary(Z)) : 'Desde ' + (Z.threshold || 3) + ' la sesión se adapta.'}</small></div>`; }).join('')}
  <div style="display:flex;gap:8px;margin-top:18px"><button class="btn main" style="flex:1" data-a="psave">Guardar</button><button class="btn" data-a="sclose">Cancelar</button></div>`);
}
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
function platesHtml(kg) {
  const bar = (() => { try { return +(localStorage.getItem('bar') ?? 20); } catch { return 20; } })();
  let left = (kg - bar) / 2; const out = [];
  if (left >= 0) for (const p of PLATES) while (left >= p - 1e-9) { out.push(p); left -= p; }
  const txt = kg < bar ? 'Menos que la barra.' : out.length ? out.map(p => nf(p, 2)).join(' + ') + (left > .01 ? `, faltan ${nf(left * 2, 2)} kg` : '') : 'Solo la barra.';
  return `<p class="lbl" style="margin-top:6px">Discos por lado</p><div class="plates"><b class="n">${esc(txt)}</b><div class="seg c3">${[[0, 'Sin barra'], [15, 'Barra 15'], [20, 'Barra 20']].map(([v, l]) => `<button class="btn${bar === v ? ' on' : ''}" data-a="bar" data-v="${v}">${l}</button>`).join('')}</div></div>`;
}
function prevNote(name, date) { const ds = [...mem.sessions.values()].filter(s => s.date < date && s.notes && s.notes[name]).sort((a, b) => a.date < b.date ? 1 : -1); return ds.length ? ds[0].notes[name] : ''; }
function noteSheet(name) { const s = session(S.date), v = (s && s.notes && s.notes[name]) || '', last = prevNote(name, S.date);
  openSheet(`<p class="big">${esc(name)}</p><p class="sub" style="margin:2px 0 10px">Nota de hoy: asiento, agarre, cómo te has sentido</p>${last ? `<p class="note" style="margin:0 0 8px">La última vez: ${esc(last)}</p>` : ''}
  <textarea class="field" id="exnota" data-f="exnota" data-n="${esc(name)}" maxlength="200" aria-label="Nota del ejercicio">${esc(v)}</textarea><button class="btn main wide" style="margin-top:12px" data-a="sclose">Hecho</button>`);
  setTimeout(() => { const f = $('#exnota'); if (f) f.focus(); }, 60); }
function swapSheet(i) {
  const P = plan(S.date), x = P.items.find(it => it.i === i), ex = x.ex, opts = [ex.n, ex.alt].filter(Boolean);
  Object.values(R.sessions).forEach(s => s.ex.forEach(e => { if (e.m === ex.m) [e.n, e.alt].forEach(n => { if (n && !opts.includes(n)) opts.push(n); }); }));
  openSheet(`<p class="big">Cambiar ${esc(x.name)}</p><p class="sub" style="margin:2px 0 10px">Solo para hoy. Se mantienen las series y el rango.</p>
  <div class="card">${opts.map(n => `<button class="row" data-a="swapto" data-i="${i}" data-n="${esc(n)}"><div class="g"><b>${esc(n)}</b>${n === ex.n ? '<small>El de tu rutina</small>' : ''}</div>${n === x.name ? '<span class="v ok">Actual</span>' : ''}</button>`).join('')}</section>
  ${(() => { const alts = altsFor(ex.n); return alts.length ? `<p class="lbl">Si está ocupado: mismo músculo, otro material</p><div class="card">${alts.map(e => `<button class="row" data-a="swapto" data-i="${i}" data-n="${esc(e.name)}"><div class="g"><b>${esc(e.name)}</b><small>${esc(e.equip.join(', '))}</small></div>${e.name === x.name ? '<span class="v ok">Actual</span>' : ''}</button>`).join('')}</div><p class="credit" style="margin:-4px 4px 12px">${MK_CREDIT}</p>` : ''; })()}
  <p class="lbl">Otro ejercicio</p><form id="swapform" data-i="${i}" style="display:flex;gap:8px"><input class="pw" style="margin:0;flex:1" id="swapname" maxlength="60" autocomplete="off" placeholder="Nombre" aria-label="Nombre del ejercicio"><button class="btn main" type="submit">Usar</button></form>
  <button class="btn wide" style="margin-top:12px" data-a="sclose">Cancelar</button>`.replace('</section>', '</div>'));
}
function measureSheet() { const bs = all('body').filter(b => b.date === today())[0] || {};
  const F = [['waist', 'Cintura'], ['chest', 'Pecho'], ['arm', 'Brazo'], ['thigh', 'Muslo']];
  openSheet(`<p class="big">Medidas de hoy</p><p class="sub" style="margin:2px 0 10px">Deja vacío lo que no midas.</p>
  <form id="measform"><p class="lbl" style="margin:0 0 6px">Centímetros</p><div class="meas">${F.map(([k, l]) => `<label><span>${l}</span><input class="pw" name="${k}" type="number" inputmode="decimal" step="0.1" min="10" max="250" value="${bs[k] ?? ''}"></label>`).join('')}</div>
  <p class="lbl" style="margin:14px 0 6px">Composición, de tu báscula o escáner</p><div class="meas"><label><span>Grasa corporal, %</span><input class="pw" name="fat" type="number" inputmode="decimal" step="0.1" min="3" max="60" value="${bs.fat ?? ''}"></label><label><span>Masa muscular, kg</span><input class="pw" name="muscle" type="number" inputmode="decimal" step="0.1" min="10" max="150" value="${bs.muscle ?? ''}"></label></div>
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn main" style="flex:1" type="submit">Guardar</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`); }
function howSheet(name) { openSheet(`<p class="big" style="margin-bottom:2px">${esc(name)}</p><p class="sub" style="margin:0 0 6px">Cómo se hace</p>${howHtml(name)}${mkHtml(name, false)}<button class="btn wide" style="margin-top:8px" data-a="sclose">Cerrar</button>`); }
function pickSheet() {
  const cur = codeFor(S.date);
  openSheet(`<p class="big" style="margin-bottom:12px">¿Qué sesión haces hoy?</p>
  ${Object.entries(R.sessions).map(([c, s]) => `<button class="btn wide pick${cur === c ? ' on' : ''}" data-a="setcode" data-c="${c}"><b style="display:block">${esc(s.name)}</b><small>${esc(s.full)}</small></button>`).join('')}
  <button class="btn wide${cur === null ? ' on' : ''}" style="margin-bottom:8px" data-a="setcode" data-c="">Descanso</button>
  <p class="lbl" style="margin-top:10px">Otro día</p><input class="pw" type="date" id="anyday" max="${addDays(today(), 7)}" value="${S.date}" aria-label="Elegir cualquier día" style="margin:0 0 10px"><div class="seg c4">${[-2, -1, 0, 1].map(d => { const x = addDays(today(), d); return `<button class="btn${x === S.date ? ' on' : ''}" data-a="setdate" data-d="${x}">${esc(fdate(x, { weekday: 'short', day: 'numeric' }))}</button>`; }).join('')}</div>
  <button class="btn wide" style="margin-top:14px" data-a="sclose">Cerrar</button>`);
}

function passSheet(msg) {
  const exp = S.sheet.mode === 'export';
  openSheet(`<p class="big" style="margin-bottom:4px">${exp ? 'Cifrar copia' : 'Abrir copia cifrada'}</p>
  <p class="sub" style="margin-bottom:12px">${exp ? 'Elige una contraseña de al menos 12 caracteres. Si la pierdes, la copia no se puede recuperar.' : 'Escribe la contraseña con la que la cifraste.'}</p>
  <form id="passform" autocomplete="on"><input type="text" name="username" value="Entreno" autocomplete="username" hidden>
  <input class="pw" id="pw1" type="password" autocomplete="${exp ? 'new-password' : 'current-password'}" maxlength="256" required placeholder="Contraseña" aria-label="Contraseña">
  ${exp ? '<input class="pw" id="pw2" type="password" autocomplete="new-password" maxlength="256" required placeholder="Repite la contraseña" aria-label="Repite la contraseña">' : ''}
  ${msg ? `<p class="hurt" style="margin:8px 0 0;font-size:var(--t1)">${esc(msg)}</p>` : ''}
  <div style="display:flex;gap:8px;margin-top:16px"><button class="btn main" style="flex:1" type="submit">${exp ? 'Cifrar y exportar' : 'Abrir'}</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
  setTimeout(() => { const f = $('#pw1'); if (f) f.focus(); }, 50);
}
function wipeSheet() {
  openSheet(`<p class="big" style="margin-bottom:4px">Borrar todos tus datos</p>
  <p class="sub" style="margin-bottom:14px">Se borran tu rutina, tus ${mem.sets.size} series, tus pesos y tus molestias de este dispositivo. No se puede deshacer. Si quieres conservarlos, exporta antes una copia.</p>
  ${CLOUD() ? '<p class="sub" style="margin:-6px 0 14px">También se borra tu copia en la nube.</p>' : ''}<div style="display:flex;gap:8px"><button class="btn" style="flex:1;background:var(--hurt);border-color:var(--hurt);color:#0B0B0B" data-a="wipeok" data-cloud="1">Borrar todo</button><button class="btn" data-a="sclose">Cancelar</button></div>`);
}
async function importText(text, pass) {
  let d; try { d = JSON.parse(text); } catch { fail('no es JSON'); }
  if (d && d.format === 'entreno-cifrado') {
    if (pass === undefined) { S.pendingImport = text; S.sheet = { kind: 'pass', mode: 'import' }; return passSheet(); }
    d = await decryptJSON(d, pass);
  }
  if (!d || typeof d !== 'object') fail('contenido');
  const profile = d.profile ? cleanProfile(d.profile) : null, data = cleanData(d);
  if (!profile && !R) fail('no incluye rutina');
  if (profile) { R = profile; await put('meta', { id: 'profile', data: R }); }
  for (const k of ['sessions', 'sets', 'pain', 'body']) if (data[k].length) await putMany(k, data[k]);
  if (d.extra && typeof d.extra === 'object' && JSON.stringify(d.extra).length < 2e6) for (const k of EXTRA) { const v = d.extra[k]; if (v && typeof v === 'object' && !Array.isArray(v)) await put('meta', { id: k, data: JSON.parse(JSON.stringify(v, (key, val) => key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val)) }); }
  S.pendingImport = null; dismissSheet();
  toast('Datos importados en este dispositivo.'); render();
}
const EXTRA = ['hab', 'health', 'status', 'rest', 'deload'];
const backup = () => ({ version: 1, exported: new Date().toISOString(), profile: R, sessions: all('sessions'), sets: all('sets'), pain: all('pain'), body: all('body'), extra: Object.fromEntries(EXTRA.map(k => [k, (mem.meta.get(k) || {}).data]).filter(([, v]) => v)) });

/* ================= Semana ================= */
function vSemana() {
  const t = today(), off = S.wkOff || 0, ref = off ? addDays(monday(t), -7 * off + 6) : t, w = cycleWeek(ref), mon = monday(ref), start = addDays(mon, -7 * w);
  const first = [...idx().byDate.keys()].sort()[0], canBack = first && first < mon;
  const cyc = WEEK.map((name, i) => `<div class="${i === w ? 'on' : ''}"><b>${name.split(' ')[0]}</b>${esc(fdate(addDays(start, 7 * i), { day: 'numeric', month: 'short' }))}</div>`).join('');
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const doneDays = days.filter(d => all('sets').some(x => x.date === d));
  const rows = days.map(d => {
    const c = codeFor(d), did = doneDays.includes(d), past = d < t;  // estado real respecto a hoy
    const nd = all('sets').filter(x => x.date === d).length;
    const st = did ? `<span class="ok n">${nd} series</span>` : c === null ? '<span class="mut">Descanso</span>' : past ? '<span class="hurt">Sin hacer</span>' : d === t ? '<span style="color:var(--acc)">Hoy</span>' : '<span class="ter">Pendiente</span>';
    return `<button class="row${d === t ? ' today' : ''}" data-a="goday" data-d="${d}"><div class="g"><b>${esc(cap(fdate(d, { weekday: 'long', day: 'numeric' })))}</b><small>${c ? esc(R.sessions[c].name) : (R.mobilityDays || []).includes(dt(d).getDay()) ? 'Movilidad' : 'Descanso'}</small></div>${st}</button>`;
  }).join('');
  // series por músculo: hechas (1 principal, 0,5 secundario) frente a planificadas
  const dl = deloadDay(ref), musc = {}, add = (m, v, k) => { if (!m) return; musc[m] = musc[m] || { plan: 0, done: 0 }; musc[m][k] += v; };
  const lookup = {}; Object.values(R.sessions).forEach(s => s.ex.forEach(e => { lookup[e.n] = e; if (e.alt) lookup[e.alt] = e; }));
  Object.values(R.sessions).forEach(s => s.ex.forEach(e => { const n = dl ? Math.ceil(setsFor(e, w) / 2) : setsFor(e, w); add(e.m, n, 'plan'); add(e.m2, n / 2, 'plan'); }));
  all('sets').filter(x => x.date >= mon && x.date <= addDays(mon, 6) && (x.rir == null || x.rir <= 3)).forEach(x => { const e = lookup[x.ex]; if (e) { add(e.m, 1, 'done'); add(e.m2, .5, 'done'); } });
  const bars = Object.entries(musc).sort((a, b) => b[1].plan - a[1].plan).map(([m, v]) => { const pc = Math.min(100, v.done / v.plan * 100); return `<div><span class="m">${esc(cap(m))}</span><i><em class="${pc >= 100 ? 'full' : ''}" style="width:${pc}%"></em></i><span>${nf(v.done)} / ${nf(v.plan)}</span></div>`; }).join('');
  const lo = Object.entries(musc).filter(([m, v]) => v.plan > 0 && v.plan < 10 && !['hombro anterior', 'abdomen', 'gemelo'].includes(m)).map(([m]) => m), hi = Object.entries(musc).filter(([, v]) => v.plan > 22).map(([m]) => m);
  const listY = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0];
  const vadv = dl ? '' : [lo.length ? `Menos de 10 series a la semana en ${esc(listY(lo))}. Para que crezca, apunta a 10–20: añade 2 o 3 series en tu rutina.` : '', hi.length ? `Más de 22 series en ${esc(listY(hi))}. Si te cuesta recuperar o se estanca, quita alguna.` : ''].filter(Boolean).map(t => `<p class="note" style="margin:10px 0 0">${t}</p>`).join('');
  const past = off ? doneDays.slice().reverse() : [...new Set(all('sets').map(x => x.date))].filter(d => d < mon).sort().reverse().slice(0, 12);
  const hist = past.map(d => { const M = summary(d), c = codeFor(d);
    return `<button class="row" data-a="goday" data-d="${d}"><div class="g"><b>${esc(c && R.sessions[c] ? R.sessions[c].name : 'Entreno')}</b><small class="n">${esc(cap(fdate(d)))}, ${M.sets} series${M.recs.length ? `, <span class="recc">${M.recs.length} ${M.recs.length === 1 ? 'récord' : 'récords'}</span>` : ''}</small></div><span class="v n">${nf(M.vol, 0)}<small> kg</small></span></button>`; }).join('');
  const span = `${+mon.slice(8)}${mon.slice(5, 7) !== addDays(mon, 6).slice(5, 7) ? ' ' + fdate(mon, { month: 'short' }) : ''} al ${esc(fdate(addDays(mon, 6), { day: 'numeric', month: 'short' }))}`;
  const nav = `<div class="wnav"><button class="wbtn" data-a="wk" data-d="1" aria-label="Semana anterior"${canBack ? '' : ' disabled'}><svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><path d="M8 2 2 8l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <div><b>${off === 0 ? 'Esta semana' : off === 1 ? 'Semana pasada' : 'Hace ' + off + ' semanas'}</b><small class="n">Del ${span}</small></div>
    <button class="wbtn" data-a="wk" data-d="-1" aria-label="Semana siguiente"${off ? '' : ' disabled'}><svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><path d="m2 2 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
  return `<div class="hd"><div><h1>Semana</h1><p class="sub">${R.cycle === false ? 'Tu rutina, día a día.' : esc(cap(WEEK[w])) + '.'}</p></div>${off ? '<button class="link" data-a="wk" data-d="0">Hoy</button>' : ''}</div>
  ${nav}${dayTiles(ref, off ? null : t)}${dash(ref, false, true)}${off ? '' : (shown('trends') ? loadTrend() + readyTrend() + habitImpact() : '') + coachCard() + deloadPick()}
  ${R.cycle === false ? '' : `<section class="card"><p class="lbl">Ciclo de 4 semanas</p><div class="cyc">${cyc}</div></section>`}
  <section class="card">${rows}</section>
  ${muscleMap(off ? addDays(mon, 6) : t)}
  <section class="card"><p class="lbl">Series efectivas por músculo ${off ? 'esa' : 'esta'} semana, hechas frente a planificadas</p><div class="bars">${bars}</div>${vadv}</section>
  ${hist ? `<h2 class="sec">${off ? 'Sesiones de esa semana' : 'Historial'}</h2><section class="card">${hist}</section>` : ''}`;
}

/* ================= Progreso ================= */
function vProgreso() {
  if (S.ex) return vEjercicio(S.ex);
  const resumen = statsCard();
  const groups = [], seen = new Set(), t = today(), ago = addDays(t, -28);
  Object.values(R.sessions).forEach(ses => { const g = { name: ses.name, items: [] }; ses.ex.forEach(e => [e.n, e.alt].forEach(n => { if (n && !seen.has(n)) { seen.add(n); g.items.push(n); } })); groups.push(g); });
  const extra = { name: 'Otros', items: [...new Set(all('sets').map(x => x.ex))].filter(n => !seen.has(n)) }; if (extra.items.length) groups.push(extra);
  let recs = 0;
  const row = n => { const h = history(n, '9999'); if (!h.length) return '';
    const pts = h.map(x => ({ d: x.date, y: bestE1(x.sets) })).filter(p => p.y), last = h[h.length - 1];
    let best = 0; pts.forEach(p => { if (p.y > best + .01) { if (best && p.d >= ago) recs++; best = p.y; } });
    const cur = pts.length ? pts[pts.length - 1].y : 0, before = pts.filter(p => p.d < ago), base = before.length ? before[before.length - 1].y : null;
    const stuck = pts.length >= 4 && Math.max(...pts.slice(-3).map(p => p.y)) <= pts[pts.length - 4].y + .01;
    const dlt = cur && base != null ? cur - base : null;
    const trend = stuck ? '<small class="recc">Estancado</small>' : dlt != null && Math.abs(dlt) >= 1 ? `<small class="n ${dlt > 0 ? 'ok' : 'hurt'}">${dlt > 0 ? '+' : '−'}${nf(Math.abs(dlt), 0)} en 4 sem.</small>` : '';
    return `<button class="row" data-a="openex" data-n="${esc(n)}"><div class="g"><b>${esc(n)}</b><small class="n">${esc(fdate(last.date, { day: 'numeric', month: 'short' }))}: ${esc(setsTxt(last.sets))}</small></div>
    ${spark(pts.slice(-8).map(p => p.y))}<span class="v n">${cur ? nf(cur, 0) + '<small> kg</small>' : '–'}${trend}</span></button>`; };
  const body = groups.map(g => { const r = g.items.map(row).join(''); return r ? `<h2 class="sec">${esc(g.name)}</h2><section class="card">${r}</section>` : ''; }).join('');
  const trained = new Map(); all('sets').forEach(x => trained.set(x.date, (trained.get(x.date) || 0) + 1));
  const W0 = addDays(monday(t), -7 * 17), cells = Array.from({ length: 18 * 7 }, (_, k) => { const d = addDays(W0, Math.floor(k / 7) * 7 + k % 7), n = trained.get(d) || 0;
    return `<i class="${d > t ? 'fut' : n ? 'on' : ''}" style="${n ? `opacity:${Math.min(1, .45 + n / 30)}` : ''}"></i>`; }).join('');
  const nS = [...trained.keys()].filter(d => d >= W0).length;
  const heat = `<section class="card pad"><p class="lbl" style="margin-top:0">${nS} entrenos en las últimas 18 semanas</p><div class="heat" role="img" aria-label="${nS} días entrenados en las últimas 18 semanas">${cells}</div><div class="heatx"><span>${esc(fdate(W0, { day: 'numeric', month: 'short' }))}</span><span>Hoy</span></div></section>`;
  const W = all('sets').filter(isWork), days = [...new Set(W.map(x => x.date))], vol = W.reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0);
  const cnt = {}; W.forEach(x => { cnt[x.ex] = (cnt[x.ex] || 0) + 1; }); const fav = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  let mins = 0; for (const [, L] of idx().byDate) { const ts = L.map(x => Date.parse(x.ts)).filter(Boolean); if (ts.length > 1) mins += (Math.max(...ts) - Math.min(...ts)) / 60000; }
  const tot = days.length ? `<section class="card pad"><p class="lbl" style="margin-top:0">En total</p><div class="sumg tot${mins >= 60 ? '' : ' t3'}"><div><span>Entrenos</span><b class="n">${days.length}</b></div><div><span>Series</span><b class="n">${nf(W.length, 0)}</b></div><div><span>Volumen</span><b class="n">${nf(vol / 1000, 1)}<small> t</small></b></div>${mins >= 60 ? `<div><span>Horas</span><b class="n">${nf(mins / 60, 0)}</b></div>` : ''}</div>${fav ? `<p class="cmp">El que más haces: <span>${esc(fav[0])}</span>, ${fav[1]} series.</p>` : ''}</section>` : '';
  return `<div class="hd"><div><h1>Progreso</h1><p class="sub">${liftedTotal()}1RM estimado por ejercicio. ${recs ? recs + (recs === 1 ? ' récord' : ' récords') + ' en las últimas 4 semanas.' : ''}</p></div></div>${resumen}` + tot + heat + body;
}
function vEjercicio(n) {
  const M = S.metric || 'e1', h = history(n, '9999'), all1 = h.map(x => { let b = null; x.sets.forEach(s => { if (!b || e1(+s.kg, +s.reps) > e1(+b.kg, +b.reps)) b = s; }); return { d: x.date, y: bestE1(x.sets), set: b ? fmtSet(b, false) : '' }; }).filter(p => p.y);
  const pts = all1;
  const mpts = h.map(x => ({ d: x.date, y: M === 'max' ? Math.max(0, ...x.sets.map(s => +s.kg || 0)) : M === 'vol' ? x.sets.reduce((a, s) => a + (+s.kg || 0) * s.reps, 0) : bestE1(x.sets), set: M === 'vol' ? x.sets.length + ' series' : (all1.find(p => p.d === x.date) || {}).set })).filter(p => p.y);
  let best = 0, bestD = null; const recs = new Set(); pts.forEach(p => { if (p.y > best + .01) { if (best) recs.add(p.d); best = p.y; bestD = p.d; } });
  const last = pts[pts.length - 1];
  const list = h.slice().reverse().map(x => `<div class="row"><div class="g"><b>${esc(cap(fdate(x.date)))}${recs.has(x.date) ? ' <span class="tag recc">Récord</span>' : ''}</b><small class="n">${esc(setsTxt(x.sets))}</small></div><span class="v n">${bestE1(x.sets) ? nf(bestE1(x.sets), 0) + '<small> kg</small>' : ''}</span></div>`).join('');
  const ML = { e1: '1RM estimado', max: 'Peso máximo', vol: 'Volumen' };
  S.chart = mpts.length > 1 ? { pts: mpts, unit: 'kg', recs: M !== 'vol', label: ML[M] + ' por sesión' } : null;
  const stat = (l, v, s2) => `<div><span>${l}</span><b class="n">${v}</b><small>${s2}</small></div>`;
  return `<div class="hd"><div><button class="link back" data-a="closeex" aria-label="Volver a Progreso">Progreso</button><h1 style="font-size:var(--t3)">${esc(n)}</h1></div></div>
  ${pts.length ? `<section class="card stats">${stat('Mejor 1RM', nf(best, 0) + '<small> kg</small>', esc(fdate(bestD, { day: 'numeric', month: 'short' })))}${stat('Último', nf(last.y, 0) + '<small> kg</small>', esc(last.set))}${stat('Sesiones', h.length, recs.size + (recs.size === 1 ? ' récord' : ' récords'))}</section>` : ''}
  ${S.chart ? `<section class="card"><div class="seg c3" style="margin-top:14px">${Object.entries(ML).map(([k, l]) => `<button class="btn${M === k ? ' on' : ''}" data-a="metric" data-v="${k}" aria-pressed="${M === k}">${l}</button>`).join('')}</div><div class="chart" id="chart"></div></section>` : ''}${best ? (() => { let inc = 2.5; Object.values(R.sessions).forEach(ss => ss.ex.forEach(e => { if (e.n === n || e.alt === n) inc = e.inc || 2.5; }));
    return `<h2 class="sec">Pesos para cada rango</h2><section class="card pad"><p class="sub" style="margin:0 0 12px">Calculado con tu mejor 1RM estimado, ${nf(best, 0)} kg. Es una guía, no un máximo.</p><div class="pct">${[3, 5, 8, 10, 12, 15].map(r => `<div><span>${r} reps</span><b class="n">${nf(roundTo(best / (1 + r / 30), inc), 2)}<small> kg</small></b></div>`).join('')}</div></section>`; })() : ''}
  ${repRecords(h)}
  ${mkOf(n) ? `<h2 class="sec">Ficha del ejercicio</h2><section class="card">${mkHtml(n, true)}</section>` : ''}
  ${howOf(n) ? `<h2 class="sec">Cómo se hace</h2><section class="card pad">${howHtml(n)}</section>` : ''}<h2 class="sec">Sesiones</h2><section class="card">${list}</section>`;
}
function drawChart() {
  const el = $('#chart'), C = S.chart; if (!el || !C || C.pts.length < 2) return; const pts = C.pts, U = C.unit;
  const W = Math.max(280, el.clientWidth), H = 200, L = 36, Rr = 48, T = 14, B = 24;
  const t0 = dt(pts[0].d).getTime(), t1 = dt(pts[pts.length - 1].d).getTime() || t0 + 1, ys = pts.map(p => p.y);
  let lo = Math.min(...ys, C.goal ?? Infinity), hi = Math.max(...ys, C.goal ?? -Infinity); const pd = Math.max(1, (hi - lo) * .15); lo -= pd; hi += pd;
  const x = d => L + ((dt(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - L - Rr), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let best = 0; const recs = pts.map(p => { const r = C.recs && best && p.y > best + .01; best = Math.max(best, p.y); return r; });
  const ticks = [lo + pd, (lo + hi) / 2, hi - pd], last = pts[pts.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(C.label)}, de ${nf(pts[0].y, 1)} a ${nf(last.y, 1)} ${U}">
  ${C.goal != null ? `<line x1="${L}" x2="${W - Rr}" y1="${y(C.goal)}" y2="${y(C.goal)}" stroke="var(--done)" stroke-width="1.5" stroke-dasharray="4 4"/><text class="goal" x="${W - Rr + 6}" y="${y(C.goal) + 4}">Meta</text>` : ''}
  ${ticks.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--edge)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v, 0)}</text>`).join('')}
  <path d="${pts.map((p, i) => (i ? 'L' : 'M') + x(p.d).toFixed(1) + ' ' + y(p.y).toFixed(1)).join('')}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
  ${pts.map((p, i) => recs[i] ? `<circle cx="${x(p.d)}" cy="${y(p.y)}" r="4.5" fill="var(--rec)" stroke="var(--bg)" stroke-width="2"/>` : '').join('')}
  <circle cx="${x(last.d)}" cy="${y(last.y)}" r="4" fill="var(--acc)"/><text class="lab" x="${x(last.d) + 8}" y="${y(last.y) + 4}">${nf(last.y, U === 'kg' && !C.goal ? 0 : 1)}</text>
  <text x="${L}" y="${H - 4}">${esc(fdate(pts[0].d, { day: 'numeric', month: 'short' }))}</text><text x="${W - Rr}" y="${H - 4}" text-anchor="end">${esc(fdate(last.d, { day: 'numeric', month: 'short' }))}</text>
  <line id="cx" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--sec)" stroke-width="1" visibility="hidden"/><circle id="cd" r="5" fill="var(--acc)" stroke="var(--bg)" stroke-width="2" visibility="hidden"/>
  <rect id="hit" x="${L}" y="0" width="${W - L - Rr}" height="${H}" fill="transparent"/></svg><div class="tip" id="tip" hidden></div>`;
  const hit = $('#hit'), tip = $('#tip'), cx = $('#cx'), cd = $('#cd');
  const show = ev => {
    const r = hit.getBoundingClientRect(), mx = L + (ev.clientX - r.left) / r.width * (W - L - Rr);
    let p = pts[0]; for (const q of pts) if (Math.abs(x(q.d) - mx) < Math.abs(x(p.d) - mx)) p = q;
    const px = x(p.d), py = y(p.y);
    cx.setAttribute('x1', px); cx.setAttribute('x2', px); cx.setAttribute('visibility', 'visible');
    cd.setAttribute('cx', px); cd.setAttribute('cy', py); cd.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b class="n">${nf(p.y, 1)} ${U}</b><span>${esc(cap(fdate(p.d)))}</span>${p.set ? `<span class="n">Mejor serie ${esc(p.set)}</span>` : ''}`;
    tip.hidden = false; const k = el.clientWidth / W;
    tip.style.left = Math.min(el.clientWidth - tip.offsetWidth, Math.max(0, px * k - tip.offsetWidth / 2)) + 'px';
  };
  hit.addEventListener('pointerdown', show); hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cx.setAttribute('visibility', 'hidden'); cd.setAttribute('visibility', 'hidden'); });
}

/* ================= editor de rutina ================= */
const MUSC = ['pecho', 'espalda', 'hombro anterior', 'hombro lateral', 'hombro posterior', 'bíceps', 'tríceps', 'cuádriceps', 'femoral', 'glúteo', 'aductor', 'gemelo', 'abdomen'];
const DAYS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']];
function confirmDel(b) { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = 'Toca otra vez para borrar'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Borrar esta sesión'; } }, 3000); return false; }
async function saveProfile(msg) { R = cleanProfile(R); await put('meta', { id: 'profile', data: R }); syncPush(true); if (msg) toast(msg); render(); }
function vRutina() {
  const ed = S.edit;
  if (ed && ed.code && R.sessions[ed.code]) {
    const ses = R.sessions[ed.code];
    const rows = ses.ex.map((e, i) => `<button class="row" data-a="exedit" data-i="${i}"><div class="g"><b>${esc(e.n)}</b><small class="n">${e.sets} × ${e.unit === 's' ? e.hi + ' s' : e.hi ? (e.lo === e.hi ? e.hi : e.lo + '–' + e.hi) : 'al fallo'}, descanso ${Math.round(e.rest / 60 * 10) / 10} min${e.ss ? ', <span style="color:var(--acc)">superserie con el siguiente</span>' : ''}</small></div></button>`).join('');
    return `<div class="hd"><div><button class="link back" data-a="edback">Rutina</button><h1 style="font-size:var(--t3)">${esc(ses.name)}</h1></div></div>
    <section class="card pad"><label class="fld"><span>Nombre</span><input class="pw" data-f="sesname" maxlength="40" value="${esc(ses.name)}"></label><label class="fld"><span>Qué trabaja</span><input class="pw" data-f="sesfull" maxlength="80" value="${esc(ses.full)}"></label></section>
    <h2 class="sec">Ejercicios</h2><section class="card">${rows || '<p class="empty">Sin ejercicios todavía.</p>'}<button class="list-btn" data-a="exadd">Añadir ejercicio</button></section>
    <section class="card"><button class="list-btn" style="color:var(--hurt);text-align:center" data-a="sesdel">Borrar esta sesión</button></section>`;
  }
  const rows = Object.entries(R.sessions).map(([c, ses]) => `<button class="row" data-a="sesopen" data-c="${esc(c)}"><div class="g"><b>${esc(ses.name)}</b><small>${ses.ex.length} ejercicios, ${ses.ex.reduce((a, e) => a + e.sets, 0)} series${ses.full ? '. ' + esc(ses.full) : ''}</small></div></button>`).join('');
  const days = DAYS.map(([d, l]) => `<label class="row dayrow"><div class="g"><b>${l}</b></div><select data-f="dayses" data-d="${d}" aria-label="Sesión del ${l.toLowerCase()}"><option value="">Descanso</option>${Object.entries(R.sessions).map(([c, ses]) => `<option value="${esc(c)}"${R.byWeekday[d] === c ? ' selected' : ''}>${esc(ses.name)}</option>`).join('')}</select></label>`).join('');
  return `<div class="hd"><div><button class="link back" data-a="edclose">Cuerpo</button><h1>Rutina</h1><p class="sub">Los cambios se guardan al momento.</p></div></div>
  <h2 class="sec">Sesiones</h2><section class="card">${rows}<button class="list-btn" data-a="sesadd">Añadir sesión</button></section>
  <h2 class="sec">Semana</h2><section class="card">${days}</section>
  <h2 class="sec">Objetivo</h2><section class="card pad"><p class="lbl" style="margin-top:0">Entrenos por semana</p><div class="seg c6" style="grid-template-columns:repeat(7,minmax(0,1fr))">${[1, 2, 3, 4, 5, 6, 7].map(v => `<button class="btn${R.weeklyGoal === v ? ' on' : ''}" data-a="goal" data-v="${v}">${v}</button>`).join('')}</div>
  <p class="lbl">Ciclo de 4 semanas con descarga</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button class="btn${R.cycle ? ' on' : ''}" data-a="cycle" data-v="1">Sí</button><button class="btn${R.cycle ? '' : ' on'}" data-a="cycle" data-v="0">No, siempre mis series</button></div></section>`;
}
function exSheet() {
  const ed = S.edit, ses = R.sessions[ed.code], e = ed.ex, isNew = ed.i == null, last = !isNew && ed.i === ses.ex.length - 1;
  const step = (k, label, d, unit) => `<div class="mini"><span>${label}</span><div><button class="btn" data-a="exst" data-k="${k}" data-d="${-d}" aria-label="Menos ${label}">−</button><b class="n">${k === 'rest' ? Math.round(e.rest / 15) * 15 : e[k]}${unit}</b><button class="btn" data-a="exst" data-k="${k}" data-d="${d}" aria-label="Más ${label}">+</button></div></div>`;
  openSheet(`<p class="big">${isNew ? 'Nuevo ejercicio' : esc(e.n)}</p>
  <button type="button" class="btn wide catb" data-a="catopen">Buscar en el catálogo de MoveKit</button>
  <form id="exform" style="margin-top:10px"><label class="fld"><span>Nombre</span><input class="pw" name="n" maxlength="80" required value="${esc(e.n)}" list="exnames"></label><datalist id="exnames">${[...new Set(all('sets').map(x => x.ex))].sort().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  <div class="minis">${step('sets', 'Series', 1, '')}${e.unit === 's' ? step('hi', 'Segundos', 5, '') : step('lo', 'Reps mín.', 1, '') + step('hi', 'Reps máx.', 1, '')}${step('rest', 'Descanso', 15, ' s')}${step('inc', 'Subida', .5, ' kg')}</div>
  <p class="lbl">Se mide en</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button type="button" class="btn${e.unit !== 's' ? ' on' : ''}" data-a="exunit" data-v="reps">Repeticiones</button><button type="button" class="btn${e.unit === 's' ? ' on' : ''}" data-a="exunit" data-v="s">Segundos</button></div>
  <label class="fld"><span>Músculo principal</span><select name="m">${MUSC.map(m => `<option${e.m === m ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
  <label class="fld"><span>Alternativa, si la máquina está ocupada</span><input class="pw" name="alt" maxlength="80" value="${esc(e.alt || '')}" list="exnames"></label>
  <label class="fld"><span>Nota</span><input class="pw" name="note" maxlength="300" value="${esc(e.note || '')}"></label>
  ${last ? '' : `<p class="lbl">Superserie con el siguiente ejercicio</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button type="button" class="btn${e.ss ? ' on' : ''}" data-a="exss" data-v="1">Sí</button><button type="button" class="btn${e.ss ? '' : ' on'}" data-a="exss" data-v="0">No</button></div>`}
  <p class="lbl">Este ejercicio es el calentamiento de la sesión</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button type="button" class="btn${e.wu ? ' on' : ''}" data-a="exwu" data-v="1">Sí</button><button type="button" class="btn${e.wu ? '' : ' on'}" data-a="exwu" data-v="0">No</button></div>
  ${e.wu ? '<p class="sub" style="margin:-4px 2px 12px;font-size:var(--t1)">Va el primero, y los demás ejercicios no llevan series de calentamiento salvo que se lo pongas.</p>' : `<p class="lbl">Series de calentamiento antes</p><div class="seg c5">${[['auto', 'Auto'], [0, '0'], [1, '1'], [2, '2'], [3, '3']].map(([v, l]) => `<button type="button" class="btn${(e.warmN ?? 'auto') === v ? ' on' : ''}" data-a="exwarm" data-v="${v}" aria-label="${v === 'auto' ? 'Automático' : v + ' series de calentamiento'}">${l}</button>`).join('')}</div>
  <p class="sub" style="margin:-4px 2px 12px;font-size:var(--t1)">${e.warmN == null ? 'Automático: 3 series ligeras si es el primer ejercicio pesado y la sesión no tiene ejercicio de calentamiento.' : e.warmN === 0 ? 'Sin series de calentamiento.' : e.warmN === 1 ? 'Una serie al 60 % del peso, de 8 repeticiones.' : e.warmN === 2 ? 'Al 50 % y al 75 % del peso.' : 'Al 50, 70 y 85 % del peso.'}</p>`}
  ${isNew ? '' : `<div class="seg c3" style="margin-top:6px"><button type="button" class="btn" data-a="exmove" data-d="-1"${ed.i === 0 ? ' disabled' : ''}>Subir</button><button type="button" class="btn" data-a="exmove" data-d="1"${last ? ' disabled' : ''}>Bajar</button><button type="button" class="btn hurt" data-a="exdel">Quitar</button></div>`}
  <div style="display:flex;gap:8px;margin-top:8px"><button class="btn main" style="flex:1" type="submit">${isNew ? 'Añadir' : 'Guardar'}</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
}
function readExForm() { const f = $('#exform'); if (!f) return; const d = new FormData(f), e = S.edit.ex; e.n = String(d.get('n') || '').trim().slice(0, 80); e.m = String(d.get('m') || ''); e.alt = String(d.get('alt') || '').trim() || null; e.note = String(d.get('note') || '').trim(); }

function avisosCard() {
  const P = pushState(), pr = pushPrefs(), yn = (k, on) => `<div class="seg c3 sm" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button class="btn${on ? ' on' : ''}" data-a="pp" data-k="${k}" data-v="1">Sí</button><button class="btn${on ? '' : ' on'}" data-a="pp" data-k="${k}" data-v="0">No</button></div>`;
  if (!P || !P.token) return `<h2 class="sec">Avisos</h2><section class="card pad"><p class="sub" style="margin:0 0 12px">Fin del descanso con el móvil bloqueado, recordatorio los días de entreno y de movilidad, y resumen el domingo.</p>
    <button class="btn main wide" data-a="pushon">Activar avisos</button>
    <p class="sub" style="margin:12px 0 0;font-size:var(--t1)">${standalone() ? '' : 'Funciona con la app abierta desde el icono de tu pantalla de inicio. '}El servidor solo guarda la dirección de avisos de este iPhone y a qué hora avisar. El texto de cada aviso se escribe en tu iPhone: tus series no salen de aquí. <a href="https://github.com/7nachooo/entreno/blob/main/PRIVACIDAD.md" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.</p></section>`;
  const hours = Array.from({ length: 33 }, (_, k) => { const m = 6 * 60 + k * 30; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); });
  return `<h2 class="sec">Avisos</h2><section class="card">
    <div class="row prow"><div class="g"><b>Fin del descanso</b><small>Con la siguiente serie</small></div>${yn('rest', pr.rest)}</div>
    <div class="row prow"><div class="g"><b>Días de entreno</b><small>Qué toca y con qué peso empiezas</small></div>${yn('train', pr.train)}</div>
    <div class="row prow"><div class="g"><b>Días de movilidad</b></div>${yn('mob', pr.mob)}</div>
    <label class="row prow"><div class="g"><b>Hora del recordatorio</b></div><select data-f="ptime" aria-label="Hora del recordatorio">${hours.map(h => `<option${h === pr.time ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
    <div class="row prow"><div class="g"><b>Resumen del domingo</b><small>A las 20:00</small></div>${yn('week', pr.week)}</div>
    <button class="list-btn" data-a="pushtest">Enviar un aviso de prueba</button><button class="list-btn" style="color:var(--hurt)" data-a="pushoff">Desactivar avisos</button><a class="list-btn" href="https://github.com/7nachooo/entreno/blob/main/PRIVACIDAD.md" target="_blank" rel="noopener noreferrer">Política de privacidad</a></section>`;
}

/* ================= molestias ================= */
const ACTS = [['', 'Igual'], ['lighter', 'Más ligero'], ['skip', 'Quitar'], ['swap', 'Cambiar por la alternativa']];
function routineEx() { const m = new Map(); Object.values(R.sessions).forEach(s => s.ex.forEach(e => { if (!m.has(e.n)) m.set(e.n, e); })); return [...m.values()]; }
function zoneAct(z, e) { if ((z.skip || []).includes(e.n)) return 'skip'; if ((z.lighter || []).includes(e.n)) return 'lighter'; if (e.alt && Object.hasOwn(z.swap || {}, e.n)) return 'swap'; return ''; }
function readZoneForm() {
  const el = $('#zform'); if (!el) return; const f = new FormData(el), z = S.zed.z; z.name = String(f.get('name') || '').slice(0, 40); z.skip = []; z.lighter = []; z.swap = {};
  for (const ex of routineEx()) { const a = f.get('ex:' + ex.n); if (a === 'skip') z.skip.push(ex.n); else if (a === 'lighter') z.lighter.push(ex.n); else if (a === 'swap' && ex.alt) z.swap[ex.n] = ex.alt; }
}
function zoneSheet() {
  const ed = S.zed, z = ed.z, isNew = ed.k == null;
  openSheet(`<p class="big">${isNew ? 'Nueva zona' : esc(cap(z.name))}</p><p class="sub" style="margin:2px 0 12px">Qué hacer cada día que la marques con ${z.threshold} o más.</p>
  <form id="zform"><label class="fld"><span>Zona</span><input class="pw" name="name" maxlength="40" required placeholder="Por ejemplo, rodilla izquierda" value="${esc(z.name)}"></label>
  <div class="mini" style="margin-bottom:12px"><span>Se adapta a partir de</span><div><button type="button" class="btn" data-a="zth" data-d="-1" aria-label="Bajar umbral">−</button><b class="n">${z.threshold} de 10</b><button type="button" class="btn" data-a="zth" data-d="1" aria-label="Subir umbral">+</button></div></div>
  <p class="lbl">Con molestia, cada ejercicio</p><div class="card zex">${routineEx().map(e => `<label class="row"><div class="g"><b>${esc(e.n)}</b>${e.alt ? `<small>Alternativa: ${esc(e.alt)}</small>` : ''}</div><select name="ex:${esc(e.n)}" aria-label="Qué hacer con ${esc(e.n)}">${ACTS.filter(([k]) => k !== 'swap' || e.alt).map(([k, l]) => `<option value="${k}"${zoneAct(z, e) === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}</div>
  <div style="display:flex;gap:8px;margin-top:6px"><button class="btn main" style="flex:1" type="submit">${isNew ? 'Añadir zona' : 'Guardar'}</button>${isNew ? '' : '<button class="btn hurt" type="button" data-a="zdel">Quitar zona</button>'}<button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
}

/* ================= Cuerpo y datos ================= */
function vCuerpo() {
  const bsAll = all('body').sort((a, b) => a.date < b.date ? -1 : 1), bs = bsAll.filter(b => b.kg != null), last = bs[bs.length - 1];
  const val = S.kg ?? (last ? last.kg : 70), goal = R.goalKg;
  S.chart = bs.length > 1 ? { pts: bs.map(b => ({ d: b.date, y: b.kg })), unit: 'kg', goal: goal || null, label: 'Peso corporal' } : null;
  const left = goal ? val - goal : null;
  const hist = bs.slice().reverse().slice(0, 6).map((b, i, arr) => { const prev = bs[bs.length - 2 - i], d = prev ? b.kg - prev.kg : null;
    return `<div class="row"><div class="g"><b>${esc(cap(fdate(b.date)))}</b></div>${d != null && Math.abs(d) >= .05 ? `<small class="n mut">${d > 0 ? '+' : '−'}${nf(Math.abs(d), 1)}</small>` : ''}<span class="v n">${nf(b.kg, 1)}<small> kg</small></span></div>`; }).join('');
  const pains = ZN().map((z, k) => { const p = lastPain(z);
    return `<button class="row" data-a="zedit" data-k="${k}"><div class="g"><b>${esc(cap(z))}</b><small>${p ? 'Última, el ' + esc(fdate(p.date, { day: 'numeric', month: 'short' })) : 'Sin registros'}</small></div>${p ? `<span class="v n${p.v >= ((zones()[k] || {}).threshold || 3) ? ' hurt' : ''}">${p.v}<small> de 10</small></span>` : ''}</button>`; });
  const theme = (() => { try { return localStorage.getItem('theme') || 'dark'; } catch { return 'dark'; } })();
  return `<div class="hd"><div><h1>Cuerpo</h1><p class="sub">${goal ? (left > 0.05 ? 'Te faltan ' + nf(left, 1) + ' kg para llegar a ' + nf(goal, 1) + ' kg.' : 'Has llegado a tu objetivo de ' + nf(goal, 1) + ' kg.') : 'Peso, molestias y tus datos.'}</p></div></div>
  <section class="card pad"><p class="lbl" style="margin-top:0">Peso de hoy${last ? ', el último fue el ' + esc(fdate(last.date, { day: 'numeric', month: 'short' })) : ''}</p>
    <div class="step"><button class="btn" data-a="kgd" data-d="-0.1" aria-label="Menos 100 gramos">−</button><div><b>${nf(val, 1)}</b><small>kg</small></div><button class="btn" data-a="kgd" data-d="0.1" aria-label="Más 100 gramos">+</button></div>
    <button class="btn main wide" data-a="savekg">Guardar peso</button></section>
  ${S.chart ? `<section class="card"><p class="lbl">Evolución${goal ? '. La línea discontinua es tu objetivo.' : ''}</p><div class="chart" id="chart"></div>${weightPace(bs, goal)}</section>` : ''}
  ${compCard(bsAll, val)}
  ${hist ? `<h2 class="sec">Historial</h2><section class="card">${hist}</section>` : ''}
  ${photosCard()}
  ${!shown('measures') ? '' : (() => { const F = [['waist', 'Cintura'], ['chest', 'Pecho'], ['arm', 'Brazo'], ['thigh', 'Muslo']];
    const rows = F.map(([k, l]) => { const v = bsAll.filter(b => b[k] != null); if (!v.length) return ''; const a = v[0][k], z = v[v.length - 1][k], d = z - a;
      return `<div class="row"><div class="g"><b>${l}</b><small>${esc(cap(fdate(v[v.length - 1].date, { day: 'numeric', month: 'short' })))}${v.length > 1 && Math.abs(d) >= .1 ? `, ${d > 0 ? '+' : '−'}${nf(Math.abs(d), 1)} desde el ${esc(fdate(v[0].date, { day: 'numeric', month: 'short' }))}` : ''}</small></div><span class="v n">${nf(z, 1)}<small> cm</small></span></div>`; }).join('');
    return `<h2 class="sec">Medidas</h2><section class="card">${rows || '<p class="empty">Cintura, pecho, brazo y muslo. Con una vez al mes basta para ver la tendencia.</p>'}<button class="list-btn" data-a="measure">Anotar medidas de hoy</button></section>`; })()}
  <h2 class="sec">Molestias</h2><section class="card">${pains.join('') || '<p class="empty">Añade las zonas que suelen darte guerra y elige qué hacer con cada ejercicio cuando molesten.</p>'}<button class="list-btn" data-a="zadd">Añadir zona</button>${pains.length ? '<button class="list-btn" data-a="painsheet">Anotar molestias de hoy</button>' : ''}</section>
  <h2 class="sec">Ajustes</h2>
  <section class="card"><button class="row" data-a="mods"><div class="g"><b>Qué mostrar</b><small>${(R.hide || []).length ? (R.hide.length === 1 ? '1 parte oculta' : R.hide.length + ' partes ocultas') : 'Todo visible. Oculta lo que no uses.'}</small></div></button></section>
  <section class="card"><button class="row" data-a="habedit"><div class="g"><b>Hábitos diarios</b><small>${(R.habits || []).length ? esc(R.habits.join(', ')) : 'Creatina, agua, proteína… Los marcas cada día en Hoy.'}</small></div></button></section>
  <section class="card"><button class="row" data-a="routine"><div class="g"><b>Rutina</b><small>${Object.keys(R.sessions).length} sesiones. Cambia ejercicios, series, días y superseries.</small></div></button></section>
  ${avisosCard()}
  <section class="card"><p class="lbl">Pantalla encendida mientras entrenas</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))">${(() => { let on = true; try { on = localStorage.getItem('awake') !== '0'; } catch {} return [['1', 'Sí'], ['0', 'No']].map(([v, l]) => `<button class="btn${(on ? '1' : '0') === v ? ' on' : ''}" data-a="awake" data-v="${v}">${l}</button>`).join(''); })()}</div></section>
  <section class="card"><p class="lbl">Apariencia</p><div class="seg c3">${[['dark', 'Oscuro'], ['light', 'Claro'], ['auto', 'Sistema']].map(([k, l]) => `<button class="btn${theme === k ? ' on' : ''}" data-a="theme" data-v="${k}" aria-pressed="${theme === k}">${l}</button>`).join('')}</div></section>
  <h2 class="sec">Tus datos</h2>${dupCard()}${cloudCard()}<section class="card"><button class="list-btn" data-a="expenc">Exportar copia cifrada</button><button class="list-btn" data-a="expjson">Exportar copia sin cifrar</button><button class="list-btn" data-a="expcsv">Exportar para Hevy</button><label class="list-btn">Importar copia, o entrenos de Strong o Hevy (CSV)<input type="file" id="imp" hidden></label></section>
    <p class="sub foot"><span class="n">${mem.sets.size}</span> series guardadas solo en este dispositivo. ${lastBackup() ? 'Última copia: ' + (dayDiff(lastBackup(), today()) === 0 ? 'hoy' : 'hace ' + dayDiff(lastBackup(), today()) + ' días') + '. ' : 'Aún no has hecho ninguna copia. '}Tus entrenos no salen de aquí salvo en las copias que exportes tú y, si la activas, en la copia en la nube, cifrada en este iPhone antes de enviarla. Si activas los avisos, el servidor solo guarda la dirección de avisos de este iPhone y a qué hora avisar. La copia cifrada usa AES-256 con una contraseña que no se guarda en ningún sitio. Exporta cada pocas semanas, porque iOS puede borrar los datos de una web que no abres.</p>
  <section class="card" style="margin-top:24px"><button class="list-btn" style="color:var(--hurt);text-align:center" data-a="wipe">Borrar mis datos</button></section>
  ${R.mk && Object.keys(R.mk).length ? `<p class="credit" style="margin:4px 16px 8px">${MK_CREDIT}</p>` : ''}`;
}
// La luz de la escena sigue la hora del día
function applyLight() { const H = new Date().getHours(); document.documentElement.dataset.amb = H < 6 || H >= 21 ? 'noche' : H < 10 ? 'amanecer' : H < 17 ? 'dia' : 'tarde'; }
function applyTheme() {
  let t = 'dark'; try { t = localStorage.getItem('theme') || 'dark'; } catch {}
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; applyLight();
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#F2F2F7' : '#0D0E12';
}
async function share(name, text, type) {
  const file = new File([text], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; } } catch (e) { if (e.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return true;
}
const lastBackup = () => ((mem.meta.get('backup') || {}).data || {}).at || null;
async function markBackup() { await put('meta', { id: 'backup', data: { at: today() } }); render(); }
function backupNag() {
  if (mem.sets.size < 20) return ''; const lb = lastBackup(), days = lb ? dayDiff(lb, today()) : null;
  if (days != null && days < 21) return ''; let snooze = ''; try { snooze = localStorage.getItem('nag') || ''; } catch {} if (snooze === today()) return '';
  if (CLOUD()) return '';
  return `<section class="card alert"><div class="g"><b>${lb ? 'Hace ' + days + ' días de tu última copia' : 'Tus datos no tienen copia'}</b><small>iOS puede borrar los datos de las apps web.</small></div><div class="acts"><button class="btn main sm" data-a="cloudon">Copia en la nube</button><button class="btn sm" data-a="nagoff">Mañana</button></div></section>`;
}
function strongCSV() {
  const q = v => { let t = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const rows = [['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order', 'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout Notes', 'RPE']];
  const sets = all('sets').sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ex < b.ex ? -1 : a.order - b.order);
  for (const x of sets) {
    const s = session(x.date) || {}, code = s.code || codeFor(x.date), name = code && R.sessions[code] ? R.sessions[code].name : 'Entreno';
    const plank = /plancha/i.test(x.ex), start = new Date(x.date + 'T11:00:00'); // hora aproximada, en UTC
    rows.push([start.toISOString().slice(0, 19).replace('T', ' '), name, '1h', x.ex, x.order, x.kg || 0, plank ? 0 : x.reps, 0, plank ? x.reps : 0, '', s.nota || '', x.rir == null ? '' : 10 - x.rir]);
  }
  return rows.map(r => r.map(q).join(',')).join('\n');
}

/* ================= primer uso ================= */
function vStart() {
  return `<div class="hd"><div><h1>Entreno</h1><p class="sub">Registro de gimnasio que funciona sin conexión</p></div></div>
  <section class="card pad"><p class="big" style="margin-bottom:6px">Tus datos son solo tuyos</p><p class="sub" style="margin:0">Rutina, series, peso y molestias se guardan solo en este dispositivo. No hay cuentas ni analítica. Los avisos son opcionales: si los activas, un servidor guarda la dirección de avisos de este iPhone y a qué hora avisar, nada de tus entrenos.</p></section>
  <section style="display:grid;gap:8px"><label class="btn main wide" style="display:grid;place-items:center">Importar copia de seguridad<input type="file" id="imp" hidden></label>
  <button class="btn wide" data-a="cloudget">Recuperar mi copia de la nube</button>
  <button class="btn wide" data-a="template">Empezar con la plantilla PPL de 5 días</button></section>`;
}

/* ================= constancia: objetivo semanal y racha ================= */
const monday = d => addDays(d, -((dt(d).getDay() + 6) % 7));
function weekInfo(date = today()) {
  const trained = new Set(idx().byDate.keys()), mon = monday(date), goal = R.weeklyGoal || 5;
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), count = days.filter(d => trained.has(d)).length;
  let streak = count >= goal ? 1 : 0, w = addDays(mon, -7);
  const paused = new Set(((mem.meta.get('status') || {}).data || {}).weeks || []);
  for (let k = 0; k < 260; k++, w = addDays(w, -7)) { if (paused.has(w)) continue; const c = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter(d => trained.has(d)).length; if (c >= goal) streak++; else break; }
  return { days, count, goal, streak, trained, paused: paused.has(mon) };
}
// Nivel: 10 XP por serie efectiva, 50 por sesión, 25 por récord y 100 por semana cumplida. Se calcula siempre desde tu historial.
function xpStats() {
  const I = idx(), key = 'xp|' + (R.weeklyGoal || 5); if (I.hist.has(key)) return I.hist.get(key);
  const best = new Map(), weeks = new Map(), byDay = new Map(); let xp = 0, prs = 0;
  for (const d of [...I.byDate.keys()].sort()) {
    const ws = I.byDate.get(d).filter(isWork); if (!ws.length) continue;
    let g = 50 + ws.length * 10; const top = new Map();
    for (const x of ws) { const v = e1(+x.kg || 0, +x.reps || 0); if (v > (top.get(x.ex) || 0)) top.set(x.ex, v); }
    for (const [ex, v] of top) { const b = best.get(ex) || 0; if (b && v > b + .01) { g += 25; prs++; } if (v > b) best.set(ex, v); }
    const m = monday(d), c = (weeks.get(m) || 0) + 1; weeks.set(m, c); if (c === (R.weeklyGoal || 5)) g += 100;
    xp += g; byDay.set(d, g);
  }
  const r = { xp, prs, byDay }; I.hist.set(key, r); return r;
}
const levelOf = xp => { const L = Math.floor(Math.sqrt(xp / 100)) + 1; return { L, from: 100 * (L - 1) ** 2, to: 100 * L ** 2 }; };
function weekRow(date = today()) {
  const W = weekInfo(date), t = today(), L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const cells = W.days.map((d, i) => { const did = W.trained.has(d), plan = !!codeFor(d);
    return `<span class="wd${did ? ' did' : ''}${d === t ? ' now' : ''}${!did && plan && d >= t ? ' plan' : ''}" aria-label="${esc(fdate(d, { weekday: 'long' }))}: ${did ? 'entrenado' : plan ? 'toca entrenar' : 'descanso'}"><small>${L[i]}</small><i></i></span>`; }).join('');
  const left = Math.max(0, W.goal - W.count);
  const msg = !left ? (W.streak > 1 ? `Semana cumplida: ${W.streak} seguidas.` : 'Objetivo de la semana cumplido.') : W.streak && date === today() ? `${left === 1 ? 'Un entreno más' : left + ' entrenos más'} y la racha sube a ${W.streak + 1} semanas.` : `${W.count} de ${W.goal} entrenos esta semana.`;
  const X = xpStats(), lv = levelOf(X.xp), pct = Math.round((X.xp - lv.from) / (lv.to - lv.from) * 100);
  const xpRow = X.xp ? `<div class="xp" role="img" aria-label="Nivel ${lv.L}, ${pct} % hacia el ${lv.L + 1}"><b class="n">Nivel ${lv.L}</b><span class="bar"><i style="width:${pct}%"></i></span><small class="n">${nf(lv.to - X.xp, 0)} XP para el ${lv.L + 1}</small></div>` : '';
  return `<section class="card week"><div class="wtop"><div><b class="n">${W.count}<small> de ${W.goal}</small></b><span>${msg}</span></div>${W.streak ? `<div class="st"><b class="n">${W.streak}</b><span>${W.streak === 1 ? 'semana' : 'semanas'} de racha</span></div>` : ''}</div><div class="wds">${cells}</div>${xpRow}</section>`;
}
function summary(date) {
  const I = idx(); if (I.sum.has(date)) return I.sum.get(date); const r = summary0(date); I.sum.set(date, r); return r;
}
function summary0(date) {
  const sets = (idx().byDate.get(date) || []).filter(isWork); if (!sets.length) return null;
  const vol = sets.reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0), ts = sets.map(x => Date.parse(x.ts)).filter(Boolean).sort((a, b) => a - b);
  let mins = ts.length > 1 ? Math.round((ts[ts.length - 1] - ts[0]) / 60000) : null;
  const se = session(date); if (se && se.start) { const a = Date.parse(se.start), z = se.end ? Date.parse(se.end) : ts[ts.length - 1]; if (z > a && z - a < 10 * 3600e3) mins = Math.round((z - a - (se.paused || 0)) / 60000); }
  const recs = []; for (const name of new Set(sets.map(x => x.ex))) { const prev = Math.max(0, ...history(name, date).map(h => bestE1(h.sets))); const mine = sets.filter(x => x.ex === name); let b = null; mine.forEach(x => { if (!b || e1(+x.kg, +x.reps) > e1(+b.kg, +b.reps)) b = x; }); if (prev && b && e1(+b.kg, +b.reps) > prev + .01) recs.push({ name, set: b }); }
  const code = codeFor(date); let prevVol = null, prevDate = null;
  if (code) { const past = [...idx().byDate.keys()].filter(d => d < date && codeFor(d) === code).sort(); prevDate = past[past.length - 1]; if (prevDate) prevVol = (idx().byDate.get(prevDate) || []).filter(isWork).reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0); }
  let kcal = null; const bw = [...mem.body.values()].filter(b => b.kg && b.date <= date).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const mets = sets.map(x => (mkOf(x.ex) || {}).met).filter(Boolean);
  if (mins && bw && mets.length >= sets.length / 2) kcal = Math.round(mets.reduce((a, b) => a + b, 0) / mets.length * bw.kg * mins / 60);
  return { sets: sets.length, vol, mins, recs, prevVol, prevDate, kcal };
}

/* ================= pantalla encendida mientras entrenas ================= */
let wakeL = null;
async function keepAwake() {
  let on = true; try { on = localStorage.getItem('awake') !== '0'; } catch {}
  const s = R && session(today()), active = on && R && S.tab === 'hoy' && S.date === today() && !document.hidden && s && !s.fin && all('sets').some(x => x.date === today());
  try { if (active && !wakeL && navigator.wakeLock) { wakeL = await navigator.wakeLock.request('screen'); wakeL.addEventListener('release', () => { wakeL = null; }); } else if (!active && wakeL) { await wakeL.release(); wakeL = null; } } catch { wakeL = null; }
}

/* ================= avisos ================= */
// Servidor de avisos (Supabase). Solo recibe la dirección de avisos de este iPhone y a qué hora avisar.
const PUSH_URL = 'https://gnejmppajefzdhrpqled.supabase.co/functions/v1/avisos';
const PDEF = { rest: true, train: true, time: '17:00', mob: true, week: true };
const pushState = () => (mem.meta.get('push') || {}).data || null;
const pushPrefs = () => ({ ...PDEF, ...((pushState() || {}).prefs || {}) });
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function api(body) {
  const r = await fetch(PUSH_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), referrerPolicy: 'no-referrer', credentials: 'omit' });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'servidor'); return d;
}
const b64ToU8 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function enablePush() {
  if (!pushSupported()) return toast(standalone() ? 'Este iPhone no admite avisos. Actualiza iOS.' : 'Abre Entreno desde el icono de tu pantalla de inicio para activar los avisos.');
  const perm = await Notification.requestPermission(); if (perm !== 'granted') return toast('Sin permiso: actívalo en Ajustes, Notificaciones, Entreno.');
  try {
    const reg = await navigator.serviceWorker.ready, { key } = await (await fetch(PUSH_URL, { credentials: 'omit', referrerPolicy: 'no-referrer' })).json();
    let sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    const { token } = await api({ op: 'subscribe', sub: sub.toJSON() });
    await put('meta', { id: 'push', data: { token, prefs: PDEF } });
    await syncPush(true); await api({ op: 'schedule', token, jobs: [{ kind: 'test', at: new Date(Date.now() + 5000).toISOString() }] });
    toast('Avisos activados. En unos segundos te llega uno de prueba.'); render();
  } catch (e) { toast('No se pudieron activar los avisos. Prueba otra vez con cobertura.'); }
}
async function disablePush(quiet) {
  const P = pushState(); if (P && P.token) { try { await api({ op: 'unsubscribe', token: P.token }); } catch {} }
  try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch {}
  await del('meta', 'push'); if (!quiet) { toast('Avisos desactivados y borrados del servidor.'); render(); }
}
// Textos de los avisos: se calculan aquí y se guardan en este iPhone para que el aviso los lea.
function nextDow(dow) { for (let k = 0; k < 8; k++) { const d = addDays(today(), k); if (dt(d).getDay() === dow) return d; } return today(); }
async function writeNotif(restText) {
  if (!R) return; const N = { ...(((mem.meta.get('notif') || {}).data) || {}) };
  if (restText) N.rest = restText;
  N.train = {};
  for (const [dow, code] of Object.entries(R.byWeekday)) { const ses = R.sessions[code]; if (!ses) continue;
    const P = plan(nextDow(+dow)), first = P && P.items.find(x => !x.skip), sets = ses.ex.reduce((a, e) => a + e.sets, 0);
    N.train[dow] = { title: 'Hoy toca ' + ses.name, body: `${ses.ex.length} ejercicios, ${sets} series.${first ? ' Empiezas con ' + first.name + (first.p.kg ? ', ' + nf(first.p.kg, 2) + ' kg' : '') + '.' : ''}` }; }
  const MB = R.mobility || [], mins = MB.reduce((a, b) => a + b.mins, 0);
  N.mob = { title: 'Hoy toca movilidad', body: MB.length ? `${mins} minutos: ${MB.map(b => b.name.toLowerCase()).join(', ')}.` : 'Unos minutos de movilidad para llegar suelto.' };
  const W = weekInfo(), recs = W.days.filter(d => W.trained.has(d)).reduce((a, d) => a + ((summary(d) || {}).recs || []).length, 0);
  N.week = { title: W.count >= W.goal ? 'Semana cumplida' : 'Tu semana', body: `${W.count} de ${W.goal} entrenos${W.streak ? ', ' + W.streak + (W.streak === 1 ? ' semana' : ' semanas') + ' de racha' : ''}${recs ? ', ' + recs + (recs === 1 ? ' récord' : ' récords') : ''}. ${W.count >= W.goal ? 'Buen trabajo.' : 'La semana que viene, a por ' + W.goal + '.'}` };
  await put('meta', { id: 'notif', data: N });
}
// Recordatorios de los próximos 14 días y resumen del domingo
async function syncPush(force) {
  const P = pushState(); if (!P || !P.token || !R) return;
  if (!force && Date.now() - (syncPush.t || 0) < 30 * 60000) return; syncPush.t = Date.now();
  const pr = pushPrefs(), [hh, mm] = pr.time.split(':').map(Number), jobs = [], trained = new Set(all('sets').map(x => x.date));
  const at = (d, h, m) => { const x = dt(d); x.setHours(h, m, 0, 0); return x; };
  for (let k = 0; k < 28; k++) { const d = addDays(today(), k), dow = dt(d).getDay(), when = at(d, hh, mm); if (when <= new Date() || trained.has(d)) continue;
    if (pr.train && codeFor(d)) jobs.push({ kind: 'train', at: when.toISOString() });
    else if (pr.mob && (R.mobilityDays || []).includes(dow) && !codeFor(d)) jobs.push({ kind: 'mob', at: when.toISOString() }); }
  if (pr.week) { let sun = nextDow(0), w = at(sun, 20, 0); if (w <= new Date()) w = at(addDays(sun, 7), 20, 0); jobs.push({ kind: 'week', at: w.toISOString() }); }
  try { await writeNotif(); await api({ op: 'schedule', token: P.token, replace: ['train', 'mob', 'week'], jobs }); } catch { syncPush.t = 0; }
}
let restT = 0;
function pushRest() {
  const P = pushState(); if (!P || !P.token || !pushPrefs().rest) return;
  clearTimeout(restT); restT = setTimeout(async () => {
    try { if (!S.rest) return api({ op: 'cancel', token: P.token, kinds: ['rest'] });
      const D = plan(S.date), x = D && current(D), j = x ? freeSlot(x) : -1, reps = x ? (x.p.reps[j] ?? x.p.reps[x.p.reps.length - 1]) : 0;
      await writeNotif({ title: 'Descanso terminado', body: x ? `${x.name}, serie ${j + 1} de ${x.n}${x.p.kg ? ': ' + nf(x.p.kg, 2) + ' kg × ' + reps : ''}.` : 'A por la siguiente serie.' });
      await api({ op: 'schedule', token: P.token, replace: ['rest'], jobs: [{ kind: 'rest', at: new Date(S.rest.end).toISOString() }] }); S.pushOff = false; } catch { S.pushOff = !!S.rest; renderDock(); }
  }, 500);
}

/* ================= navegación ================= */
let tabAnim = null, tabX = null;
function moveTab() {
  const ind = $('#tab-ind'), b = document.querySelector('#tabs button[aria-current=page]'); if (!b || $('#tabs').hidden) return;
  const to = b.offsetLeft - 4; ind.style.width = b.offsetWidth + 'px';
  if (tabX == null) { tabX = to; ind.style.transform = `translateX(${to}px)`; return; }
  if (tabAnim) tabAnim.stop();
  tabAnim = spring({ from: tabX, to, response: .35, damping: 1, onUpdate: x => { tabX = x; ind.style.transform = `translateX(${x}px)`; } });
}
function updateBar() {
  const bar = $('#bar'), h = $('#view h1'); if (!h) { bar.style.opacity = 0; bar.inert = true; bar.setAttribute('aria-hidden', 'true'); return; }
  const top = (parseFloat(getComputedStyle(bar).height) || 44), r = h.getBoundingClientRect();
  const p = Math.max(0, Math.min(1, (top - r.bottom + 12) / 16));
  bar.style.opacity = p; bar.style.pointerEvents = p > .5 ? 'auto' : 'none'; bar.setAttribute('aria-hidden', p > .5 ? 'false' : 'true'); bar.inert = p <= .5;
}
addEventListener('scroll', updateBar, { passive: true });
let pillF = 0;
function updatePill() { pillF = 0; let p = $('#backpill'); const c = S.tab === 'hoy' && !$('#sheet:not([hidden])') && $('.ex.cur');
  const away = c && (() => { const r = c.getBoundingClientRect(); return r.bottom < 70; })();
  if (!p) { if (!away) return; p = document.createElement('button'); p.id = 'backpill'; p.dataset.a = 'gocur'; document.body.append(p); }
  if (away) p.textContent = 'Volver a ' + c.querySelector('h2').textContent;
  p.classList.toggle('on', !!away); p.tabIndex = away ? 0 : -1; p.setAttribute('aria-hidden', String(!away)); }
addEventListener('scroll', () => { if (!pillF) pillF = requestAnimationFrame(updatePill); }, { passive: true });
let viewAnim = null;
function setViewX(x) { const v = $('#view'), W = innerWidth; v.style.transform = x ? `translate3d(${x}px,0,0)` : ''; v.style.opacity = x > 0 ? 1 - Math.min(.6, x / W) : 1; }
function slideView(f, v = 0) { if (viewAnim) viewAnim.stop(); viewAnim = spring({ from: innerWidth * f, to: 0, v, response: .38, damping: 1, onUpdate: setViewX }); }
// Volver deslizando desde el borde izquierdo en la ficha de un ejercicio
(() => { let d = null; const view = $('#view');
  view.addEventListener('pointerdown', e => { if (!(S.tab === 'progreso' && S.ex) || e.clientX > 28) return; d = { x0: e.clientX, y0: e.clientY, hist: [[e.timeStamp, e.clientX]], on: false, id: e.pointerId }; });
  view.addEventListener('pointermove', e => { if (!d) return; const dx = e.clientX - d.x0;
    if (!d.on) { if (Math.abs(e.clientY - d.y0) > 12 && Math.abs(dx) < 10) { d = null; return; } if (dx < 10) return; d.on = true; view.setPointerCapture(d.id); if (viewAnim) viewAnim.stop(); }
    setViewX(Math.max(0, dx)); d.hist.push([e.timeStamp, e.clientX]); if (d.hist.length > 6) d.hist.shift(); });
  const end = () => { if (!d) return; const g = d; d = null; if (!g.on) return; SH.moved = true; setTimeout(() => { SH.moved = false; }, 60);
    const x = g.hist[g.hist.length - 1][1] - g.x0, v = velocity(g.hist), W = innerWidth;
    if (x + project(v) > W / 2) viewAnim = spring({ from: x, to: W, v, response: .3, damping: 1, onUpdate: setViewX, onDone: () => { S.ex = ''; render(); slideView(-.3); } });
    else viewAnim = spring({ from: x, to: 0, v, response: .3, damping: .85, onUpdate: setViewX }); };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
})();
document.addEventListener('touchstart', () => {}, { passive: true }); // activa :active en Safari para la respuesta al toque

/* ================= movimiento =================
   Cada render reescribe la pantalla, así que el movimiento sale de comparar el antes y el después.
   Es solo adorno: los datos ya están guardados y la pantalla final ya está puesta, por lo que se puede tocar en cualquier momento.
   Con «Reducir movimiento» no se anima nada. */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPRING = 'cubic-bezier(.2,.9,.3,1.25)', EASE = 'cubic-bezier(.2,.8,.2,1)', TABS = ['hoy', 'semana', 'progreso', 'cuerpo'];
let shownView = null;
function motionBefore() {
  if (calm() || !shownView || document.hidden) return null;
  const v = $('#view'), box = new Map(), q = s => { const e = v.querySelector(s); return e ? e.getAttribute('style') : ''; };
  v.querySelectorAll('.ex[data-k]').forEach(e => { const r = e.getBoundingClientRect(); box.set(e.dataset.k, { y: r.top, h: r.height }); });
  return { ...shownView, box, done: new Set([...v.querySelectorAll('.sr.done .chk[data-id]')].map(e => e.dataset.id)), nums: [...v.querySelectorAll('.hoyh.live .h3 b')].map(e => e.firstChild ? e.firstChild.nodeValue : ''),
    bar: parseFloat((/width:([\d.]+)/.exec(q('.trk i')) || [])[1]), pin: parseFloat((/left:([\d.]+)/.exec(q('.trk em')) || [])[1]) };
}
function motionAfter(b) {
  const v = $('#view'), fin = !!v.querySelector('.sumc'), key = S.tab + '|' + (S.tab === 'hoy' ? S.date : ''); shownView = { tab: S.tab, key, fin };
  const still = S.still; S.still = false; if (!b) return;
  if (b.tab !== S.tab) { const dir = Math.sign(TABS.indexOf(S.tab) - TABS.indexOf(b.tab)); v.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: EASE }); return; }
  if (S.tab !== 'hoy' || b.key !== key) return;
  // serie recién hecha: la fila se enciende y la marca entra con muelle
  v.querySelectorAll('.sr.done .chk[data-id]').forEach(c => { if (b.done.has(c.dataset.id)) return;
    c.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.18)', offset: .55 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    c.closest('.sr').animate([{ boxShadow: 'inset 0 0 0 40px var(--done)' }, { boxShadow: 'inset 0 0 0 40px transparent' }], { duration: 520, easing: 'ease-out' }); });
  // barra de la sesión y cifras que ruedan
  const bar = v.querySelector('.trk i'), pin = v.querySelector('.trk em');
  if (bar && b.bar >= 0 && bar.style.width !== b.bar + '%') { bar.animate([{ width: b.bar + '%' }, { width: bar.style.width }], { duration: 620, easing: EASE }); pin.animate([{ left: b.pin + '%' }, { left: pin.style.left }], { duration: 620, easing: EASE }); }
  v.querySelectorAll('.hoyh.live .h3 b').forEach((e, i) => { const t = e.firstChild; if (t && t.nodeType === 3 && b.nums[i] && b.nums[i] !== t.nodeValue) roll(t, b.nums[i]); });
  // tarjetas que cambian de sitio: se deslizan desde donde estaban
  if (!still) v.querySelectorAll('.ex[data-k]').forEach(e => { const o = b.box.get(e.dataset.k); if (!o) return; const r = e.getBoundingClientRect(), dy = o.y - r.top;
    if (Math.abs(dy) > 2 && (r.top < innerHeight && r.bottom > 0 || o.y < innerHeight && o.y + o.h > 0)) e.animate([{ transform: `translateY(${Math.max(-innerHeight, Math.min(innerHeight, dy))}px)` }, { transform: 'none' }], { duration: 420, easing: EASE }); });
  if (fin && !b.fin) finale(v);
}
// Rodillo: solo se mueven las cifras que cambian
function roll(t, old) {
  const now = t.nodeValue, o = old.padStart(now.length).slice(-now.length), w = document.createElement('span'); w.setAttribute('aria-hidden', 'true');
  [...now].forEach((c, i) => { if (c === o[i]) { w.append(c); return; }
    const d = document.createElement('span'); d.className = 'dg'; const n = document.createElement('i'), p = document.createElement('i'); n.textContent = c; p.textContent = o[i]; d.append(n, p); w.append(d);
    const at = { duration: 420, delay: (now.length - 1 - i) * 35, easing: SPRING, fill: 'both' };
    n.animate([{ transform: 'translateY(90%)', opacity: 0, filter: 'blur(3px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], at); p.animate([{ transform: 'none', opacity: 1, filter: 'blur(0)' }, { transform: 'translateY(-90%)', opacity: 0, filter: 'blur(3px)' }], at); });
  t.replaceWith(w); setTimeout(() => { if (w.isConnected) w.replaceWith(now); }, 460 + now.length * 35);
}
// Final de sesión: las cifras suben desenfocadas y se asientan; el resto entra escalonado
function finale(v) {
  const c = v.querySelector('.sumc'); c.animate([{ opacity: 0, transform: 'translateY(24px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  const ck = c.querySelector('.ck'); if (ck) ck.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.18)', offset: .6 }, { transform: 'none' }], { duration: 520, delay: 160, easing: 'ease-out', fill: 'backwards' });
  c.querySelectorAll('.sumg4 b').forEach((e, i) => { const t = e.firstChild, m = t && t.nodeType === 3 && /^(\+?)([\d.]+)$/.exec(t.nodeValue); if (!m) return;
    const end = +m[2].replace(/\./g, ''), txt = t.nodeValue; if (!(end > 1)) return; const t0 = performance.now() + 120 + i * 90, D = 900;
    e.animate([{ filter: 'blur(5px)', opacity: .3 }, { filter: 'blur(0)', opacity: 1 }], { duration: D, delay: 120 + i * 90, easing: 'ease-out', fill: 'backwards' });
    const step = n => { if (!t.isConnected) return; const k = Math.max(0, Math.min(1, (n - t0) / D)); t.nodeValue = k < 1 ? m[1] + nf(Math.round(end * (1 - Math.pow(1 - k, 3))), 0) : txt; if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
    setTimeout(() => { if (t.isConnected) t.nodeValue = txt; }, D + 400 + i * 90); });
  [...c.querySelectorAll('.chips .chip,.recs .row,.nph,.sharebtn')].slice(0, 10).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 520 + i * 70, easing: EASE, fill: 'backwards' }));
}
// 3, 2, 1: la sesión ya ha empezado debajo; un toque la quita
function countIn() {
  if (calm() || !shown('count')) return;
  const o = document.createElement('div'), T = 620; o.className = 'cd'; o.setAttribute('aria-hidden', 'true');
  o.innerHTML = [3, 2, 1].map(n => `<div class="cd${n}"><b>${n}</b></div>`).join(''); document.body.append(o);
  [...o.children].forEach((d, i) => { const delay = i * T, opt = { delay, duration: 380, easing: EASE, fill: 'both' };
    d.animate([{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(100% at 50% 50%)' }], i ? opt : { ...opt, duration: 1 });
    d.firstChild.animate([{ transform: 'scale(.4)', opacity: 0, filter: 'blur(8px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)', offset: .4 }, { transform: 'none', opacity: 1, filter: 'blur(0)', offset: .72 }, { transform: 'scale(3.4)', opacity: 0, filter: 'blur(14px)' }], { delay, duration: T + 160, easing: 'ease-out', fill: 'both' }); });
  let gone = false; const end = () => { if (gone) return; gone = true; o.style.pointerEvents = 'none'; o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }); setTimeout(() => o.remove(), 280); };
  o.addEventListener('click', end); setTimeout(end, T * 3);
}
// Terminar: mantener pulsado. También vale tocar dos veces, o el teclado.
const HOLD = 700; let hold = null, tapped = 0;
function endHold(ok) { if (!hold) return; const { b, t, f } = hold; hold = null; clearTimeout(t); if (ok) b.click(); else if (f) { f.playbackRate = -2.5; } }
document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('[data-a=finish]'); if (!b || e.button) return; endHold(false);
  const i = b.querySelector('.hf'), f = i ? i.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: HOLD, easing: 'linear' }) : null;
  hold = { b, f, x: e.clientX, y: e.clientY, t: setTimeout(() => endHold(true), HOLD) }; });
document.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 14) endHold(false); }, { passive: true });
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => endHold(false));
document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-a=finish]')) e.preventDefault(); });

/* ================= render y eventos ================= */
function render() {
  requestAnimationFrame(updatePill);
  $('#tabs').hidden = !R;
  if (!R) { $('#view').innerHTML = vStart(); $('#scene').hidden = true; updateBar(); return; }
  applyLight();
  const v = S.tab === 'semana' ? vSemana : S.tab === 'progreso' ? vProgreso : S.tab === 'cuerpo' ? (S.edit ? vRutina : vCuerpo) : vHoy;
  S.chart = null; const snap = motionBefore(); $('#view').innerHTML = v();
  { const hr = $('#view .hoyh'); $('#scene').hidden = !hr; $('#scene').classList.toggle('low', !!hr && !hr.classList.contains('pre')); }
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (S.tab === 'progreso' || S.tab === 'cuerpo') drawChart();
  const h1 = $('#view h1'); $('#bar').innerHTML = (S.tab === 'progreso' && S.ex ? '<button class="link" data-a="closeex">Progreso</button>' : '') + `<b>${h1 ? esc(h1.textContent) : ''}</b>`;
  renderDock(); moveTab(); updateBar(); keepAwake(); motionAfter(snap);
}
function refresh() { const a = document.activeElement; if (a && a.id === 'nota') return; render(); }
function logSet(i, j, ask) {
  const P = plan(S.date), x = P.items.find(it => it.i === i), ex = x.ex;
  const reps = x.p.reps[j] ?? x.p.reps[x.p.reps.length - 1] ?? (ex.lo || 10);
  const st = { id: null, name: x.name, order: j + 1, kg: x.p.kg ?? 0, reps, rir: P.dl ? 3 : rirFor(ex, P.w), inc: ex.inc || 2.5, unit: ex.unit, rest: ex.rest, bw: ex.inc === 0 && !(x.p.kg > 0) };
  if (x.p.kg == null || ask) { if (x.p.kg == null) st.kg = 20; S.sheet = { kind: 'edit', ...st }; return editSheet(); }
  saveSet(st);
}
async function saveSet(st) {
  const s = ensureSession(S.date, codeFor(S.date)); if (!s.start && S.date === today() && !all('sets').some(x => x.date === S.date)) s.start = new Date().toISOString(); await put('sessions', s);
  const prev = Math.max(0, ...history(st.name, S.date).map(h => bestE1(h.sets)));
  const obj = st.id ? { ...mem.sets.get(st.id), kg: st.kg, reps: st.reps, rir: st.rir, t: st.t } : { id: uid(), date: S.date, ex: st.name, order: st.order, kg: st.kg, reps: st.reps, rir: st.rir, t: st.t, ts: new Date().toISOString() };
  if (!obj.t) delete obj.t;
  await put('sets', obj);
  if (!st.id && st.t !== 'w') { S.open = null;
    { const P1 = plan(S.date), it = P1 && P1.items.find(x => x.name === st.name); S.justDone = it && freeSlot(it) < 0 ? { d: S.date, i: it.i } : null; }
    const P2 = plan(S.date), me = P2 && P2.items.find(x => x.name === st.name), mates = me ? P2.items.filter(x => x.g === me.g && x !== me && !x.skip) : [];
    if (mates.some(m => freeSlot(m) >= 0 && m.done.length < me.done.length)) { stopRest(); toast('Superserie: ahora ' + mates.find(m => freeSlot(m) >= 0 && m.done.length < me.done.length).name); }
    else startRest(restFor(st.name, st.rest || 90), st.name); }
  if (st.t !== 'w' && prev && e1(obj.kg, obj.reps) > prev + .01) { toast('Récord en ' + st.name); burst(); }
  if (all('sets').filter(x => x.date === today()).length === 1) syncPush(true); else { clearTimeout(S.wT); S.wT = setTimeout(() => writeNotif(), 1500); }
  render();
}
// Celebración de récord: partículas que salen del último toque. Nada si el sistema pide reducir el movimiento.
let lastTap = null; document.addEventListener('pointerdown', e => { lastTap = [e.clientX, e.clientY]; }, true);
function burst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'), dpr = Math.min(3, devicePixelRatio || 1), W = innerWidth, H = innerHeight; c.className = 'burst'; c.width = W * dpr; c.height = H * dpr; c.setAttribute('aria-hidden', 'true'); document.body.append(c);
  const g = c.getContext('2d'); g.scale(dpr, dpr); const cs = getComputedStyle(document.documentElement), cols = ['--rec', '--acc', '--done'].map(v => cs.getPropertyValue(v).trim() || '#3D6BFF');
  const [x0, y0] = lastTap || [W / 2, H * .7];
  const ps = Array.from({ length: 70 }, () => { const a = -Math.PI / 2 + (Math.random() - .5) * 2.6, v = 260 + Math.random() * 520;
    return { x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 3.5, c: cols[Math.random() * cols.length | 0], rot: Math.random() * 6, vr: (Math.random() - .5) * 14, sq: Math.random() < .5 }; });
  let t0 = null, prevT = null;
  const step = t => { if (t0 == null) t0 = prevT = t; const dt = Math.min(.033, (t - prevT) / 1000), life = (t - t0) / 1100; prevT = t; g.clearRect(0, 0, W, H);
    for (const q of ps) { q.vy += 1300 * dt; q.vx *= .985; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      g.globalAlpha = Math.max(0, 1 - life * life); g.fillStyle = q.c; g.save(); g.translate(q.x, q.y); g.rotate(q.rot);
      if (q.sq) g.fillRect(-q.r, -q.r * .5, q.r * 2, q.r); else { g.beginPath(); g.arc(0, 0, q.r * .8, 0, 6.283); g.fill(); } g.restore(); }
    if (life < 1) requestAnimationFrame(step); else c.remove(); };
  requestAnimationFrame(step);
}
document.addEventListener('input', e => {
  if (e.target.id === 'catq') { S.catQ = e.target.value.slice(0, 60); const l = $('#catlist'); if (l) l.innerHTML = catList(); }
  if (e.target.id === 'cmpr') { const t = $('#cmptop'); if (t) t.style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`; const k = $('#cmpk'); if (k) k.style.left = e.target.value + '%'; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden && !SH.closing) { e.preventDefault(); closeSheet(); } });
document.addEventListener('click', async e => {
  const tb = e.target.closest('#tabs button'); if (tb) { if (tb.dataset.tab !== S.tab) S.wkOff = 0; S.tab = tb.dataset.tab; S.ex = ''; S.edit = null; render(); scrollTo(0, 0); return; }
  if (SH.moved) return;
  if (e.target.id === 'scrim') return closeSheet();
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, st = S.sheet;
  switch (a) {
    case 'log': logSet(+b.dataset.i, +b.dataset.j, !!b.dataset.new); break;
    case 'logedit': logSet(+b.dataset.i, +b.dataset.j, true); break;
    case 'open': S.open = +b.dataset.i; S.focus = +b.dataset.i; render(); break;
    case 'edit': { const x = mem.sets.get(b.dataset.id); const P = plan(S.date); const it = P && P.items.find(i => i.name === x.ex); const ex = it ? it.ex : { inc: 2.5, unit: 'reps', rest: 90 };
      S.sheet = { kind: 'edit', id: x.id, name: x.ex, order: x.order, kg: +x.kg, reps: x.reps, rir: x.rir, t: x.t, inc: ex.inc || 2.5, unit: ex.unit, rest: ex.rest, bw: ex.inc === 0 && !(x.kg > 0) }; editSheet(); break; }
    case 'sk': st.kg = Math.min(1000, Math.max(0, Math.round((st.kg + st.inc * +b.dataset.d) * 100) / 100)); editSheet(); break;
    case 'sr': st.reps = Math.min(st.unit === 's' ? 3600 : 200, Math.max(1, st.reps + (st.unit === 's' ? 5 : 1) * +b.dataset.d)); editSheet(); break;
    case 'srir': st.rir = +b.dataset.v; editSheet(); break;
    case 'ssave': { const copy = { ...st }; dismissSheet(); await saveSet(copy); break; }
    case 'sdel': { const old = { ...mem.sets.get(st.id) }; await del('sets', st.id); closeSheet(); toast('Serie borrada.', 'Deshacer', async () => { await put('sets', old); render(); }); break; }
    case 'toastact': { const f = S.toastFn; $('#toast').textContent = ''; S.toastFn = null; if (f) await f(); break; }
    case 'sclose': closeSheet(); break;
    case 'alt': { const s = ensureSession(S.date, codeFor(S.date)); s.alt = s.alt || {}; s.alt[b.dataset.i] = !s.alt[b.dataset.i]; await put('sessions', s); render(); break; }
    case 'nopain': { const s = ensureSession(S.date, codeFor(S.date)); s.checked = true; await put('sessions', s); render(); break; }
    case 'painsheet': S.sheet = { kind: 'pain', vals: Object.fromEntries(ZN().map(z => [z, (painToday(S.date, z) || {}).v || 0])) }; painSheet(); break;
    case 'pv': st.vals[b.dataset.z] = +b.dataset.v; painSheet(); break;
    case 'psave': { const vals = st.vals; for (const z of ZN()) { if (vals[z] > 0) await put('pain', { id: S.date + '-' + z, date: S.date, zone: z, v: vals[z] }); else if (painToday(S.date, z)) await del('pain', S.date + '-' + z); }
      const s = ensureSession(S.date, codeFor(S.date)); s.checked = true; await put('sessions', s);
      const hard = zones().filter(Z => vals[Z.name] >= (Z.threshold || 3)).map(Z => Z.name); const days = [...new Set(all('sets').map(x => x.date).concat(S.date))].filter(d => d <= S.date).sort().slice(-3); const streak = hard.filter(z => days.length === 3 && days.every(d => (painToday(d, z) || {}).v >= ((zones().find(Z => Z.name === z) || {}).threshold || 3)));
      closeSheet(); if (streak.length) toast('Tercera sesión seguida con molestia en ' + streak.join(' y ') + ': que lo vea un fisio.'); else if (hard.length) toast('Sesión recalculada por la molestia en ' + hard.join(' y ') + '.'); else toast('Molestias guardadas.'); break; }
    case 'pick': S.sheet = { kind: 'pick' }; pickSheet(); break;
    case 'setcode': { const s = ensureSession(S.date, null); s.code = b.dataset.c || null; s.alt = {}; S.open = S.focus = null; await put('sessions', s); closeSheet(); break; }
    case 'setdate': S.date = b.dataset.d; S.open = S.focus = null; closeSheet(); break;
    case 'cinta': { const s = ensureSession(S.date, codeFor(S.date)); s.cinta = +b.dataset.v; s.cintaSet = true; await put('sessions', s); render(); break; }
    case 'showst': S.showSt = true; render(); break;
    case 'status': { S.showSt = false; const st = (mem.meta.get('status') || {}).data || {}, wk = new Set(st.weeks || []), m = monday(today()), v = b.dataset.v;
      if (v === 'normal') wk.delete(m); else wk.add(m);
      await put('meta', { id: 'status', data: { v, since: today(), weeks: [...wk].sort().slice(-60) } }); toast(v === 'normal' ? 'De vuelta: la racha sigue contando.' : 'Semana en pausa: tu racha no se rompe.'); render(); break; }
    case 'habit': { const H = (mem.meta.get('hab') || {}).data || {}, d = today(), on = new Set(H[d] || []), n = b.dataset.n; on.has(n) ? on.delete(n) : on.add(n);
      const keep = Object.fromEntries(Object.entries({ ...H, [d]: [...on] }).filter(([k]) => k >= addDays(d, -400))); await put('meta', { id: 'hab', data: keep }); render(); break; }
    case 'habedit': S.sheet = { kind: 'habits' }; habitSheet(); break;
    case 'sens': { const s = ensureSession(S.date, codeFor(S.date)); s[b.dataset.k] = s[b.dataset.k] === +b.dataset.v ? null : +b.dataset.v; await put('sessions', s); render(); break; }
    case 'rest-m': if (S.rest) { S.rest.end -= 15000; renderDock(); pushRest(); rememberRest(-15); } break;
    case 'rest-p': if (S.rest) { S.rest.end = Math.max(S.rest.end, Date.now()) + 15000; S.rest.total = Math.max(S.rest.total, S.rest.end - Date.now()); pushRest(); S.rest.beeped = false; renderDock(); rememberRest(15); } break;
    case 'rest-x': stopRest(); break;
    case 'openex': S.ex = b.dataset.n; S.metric = 'e1'; render(); scrollTo(0, 0); slideView(1); break;
    case 'closeex': S.ex = ''; render(); slideView(-.3); break;
    case 'metric': S.metric = b.dataset.v; render(); break;
    case 'playvid': { const id = b.dataset.id; if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) break; const box = document.getElementById('vid-' + id); if (!box) break;
      const f = document.createElement('iframe'); f.src = 'https://drive.google.com/file/d/' + id + '/preview'; f.title = 'Vídeo de la técnica'; f.allow = 'autoplay; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'no-referrer'; f.loading = 'eager';
      f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
      b.replaceWith(f); break; }
    case 'zadd': S.zed = { k: null, z: { name: '', threshold: 3, skip: [], lighter: [], notes: {}, swap: {} } }; S.sheet = { kind: 'zone' }; zoneSheet(); break;
    case 'zedit': { const z = zones()[+b.dataset.k]; S.zed = { k: +b.dataset.k, z: JSON.parse(JSON.stringify(z)) }; S.sheet = { kind: 'zone' }; zoneSheet(); break; }
    case 'zth': { readZoneForm(); S.zed.z.threshold = Math.min(10, Math.max(1, S.zed.z.threshold + +b.dataset.d)); zoneSheet(); break; }
    case 'zdel': R.zones.splice(S.zed.k, 1); S.zed = null; dismissSheet(); await saveProfile('Zona quitada. Su historial se conserva.'); break;
    case 'pushon': b.disabled = true; b.textContent = 'Activando…'; await enablePush(); break;
    case 'pushoff': await disablePush(); break;
    case 'pushtest': { const P = pushState(); if (P && P.token) { try { await api({ op: 'schedule', token: P.token, jobs: [{ kind: 'test', at: new Date(Date.now() + 5000).toISOString() }] }); toast('Aviso de prueba en camino. Bloquea el móvil para verlo.'); } catch { toast('Sin conexión con el servidor de avisos.'); } } break; }
    case 'pp': { const P = pushState(); if (!P) break; P.prefs = { ...pushPrefs(), [b.dataset.k]: b.dataset.v === '1' }; await put('meta', { id: 'push', data: P }); if (b.dataset.k === 'rest' && b.dataset.v === '0') { try { await api({ op: 'cancel', token: P.token, kinds: ['rest'] }); } catch {} } await syncPush(true); render(); break; }
    case 'routine': S.edit = { code: null }; render(); scrollTo(0, 0); slideView(1); break;
    case 'edclose': S.edit = null; render(); slideView(-.3); break;
    case 'edback': S.edit = { code: null }; render(); slideView(-.3); break;
    case 'sesopen': S.edit = { code: b.dataset.c }; render(); scrollTo(0, 0); slideView(1); break;
    case 'sesadd': { let k = 1; while (R.sessions['S' + k]) k++; R.sessions['S' + k] = { name: 'Sesión ' + k, full: '', ex: [{ n: 'Ejercicio nuevo', sets: 3, lo: 8, hi: 12, rest: 120, m: 'pecho', m2: null, inc: 2.5, alt: null, note: '', unit: 'reps', ss: false }] };
      await saveProfile(); S.edit = { code: 'S' + k }; render(); slideView(1); break; }
    case 'sesdel': if (Object.keys(R.sessions).length < 2) { toast('Deja al menos una sesión.'); break; } if (!confirmDel(b)) break;
      delete R.sessions[S.edit.code]; for (const d of Object.keys(R.byWeekday)) if (R.byWeekday[d] === S.edit.code) delete R.byWeekday[d]; S.edit = { code: null }; await saveProfile('Sesión borrada.'); break;
    case 'exedit': S.edit.i = +b.dataset.i; S.edit.ex = { ...R.sessions[S.edit.code].ex[+b.dataset.i] }; S.sheet = { kind: 'ex' }; exSheet(); break;
    case 'exadd': S.edit.i = null; S.edit.ex = { n: '', sets: 3, lo: 8, hi: 12, rest: 120, m: 'pecho', m2: null, inc: 2.5, alt: null, note: '', unit: 'reps', ss: false }; S.sheet = { kind: 'ex' }; exSheet(); break;
    case 'exst': { readExForm(); const e2 = S.edit.ex, k = b.dataset.k, d = +b.dataset.d, lim = { sets: [1, 20], lo: [0, 100], hi: [0, 3600], rest: [0, 900], inc: [0, 50] }[k];
      e2[k] = Math.min(lim[1], Math.max(lim[0], Math.round((e2[k] + d) * 100) / 100)); if (k === 'lo' && e2.hi < e2.lo) e2.hi = e2.lo; if (k === 'hi' && e2.unit !== 's' && e2.lo > e2.hi) e2.lo = e2.hi; exSheet(); break; }
    case 'exunit': readExForm(); S.edit.ex.unit = b.dataset.v; if (b.dataset.v === 's') { S.edit.ex.lo = S.edit.ex.hi = 60; S.edit.ex.inc = 0; } exSheet(); break;
    case 'exwarm': readExForm(); S.edit.ex.warmN = b.dataset.v === 'auto' ? null : +b.dataset.v; exSheet(); break;
    case 'exwu': readExForm(); S.edit.ex.wu = b.dataset.v === '1'; if (S.edit.ex.wu) S.edit.ex.rest = Math.min(S.edit.ex.rest || 60, 60); exSheet(); break;
    case 'exss': readExForm(); S.edit.ex.ss = b.dataset.v === '1'; exSheet(); break;
    case 'exmove': { const L = R.sessions[S.edit.code].ex, i = S.edit.i, j = i + +b.dataset.d; if (j < 0 || j >= L.length) break; [L[i], L[j]] = [L[j], L[i]]; dismissSheet(); await saveProfile(); break; }
    case 'exdel': { if (R.sessions[S.edit.code].ex.length < 2) { toast('Una sesión necesita al menos un ejercicio.'); break; } const code = S.edit.code, i = S.edit.i, [gone] = R.sessions[code].ex.splice(i, 1); dismissSheet(); await saveProfile();
      toast('Ejercicio quitado.', 'Deshacer', async () => { if (R.sessions[code]) { R.sessions[code].ex.splice(i, 0, gone); await saveProfile(); } }); break; }
    case 'goal': R.weeklyGoal = +b.dataset.v; await saveProfile(); break;
    case 'cycle': R.cycle = b.dataset.v === '1'; await saveProfile(); break;
    case 'stype': st.t = b.dataset.v || undefined; editSheet(); break;
    case 'bar': try { localStorage.setItem('bar', b.dataset.v); } catch {} editSheet(); break;
    case 'logwarm': { const P = plan(S.date), x = P.items.find(it => it.i === +b.dataset.i); await saveSet({ id: null, name: x.name, order: 101 + +b.dataset.k, kg: +b.dataset.kg, reps: +b.dataset.r, rir: null, t: 'w', inc: x.ex.inc || 2.5, unit: x.ex.unit }); break; }
    case 'note': S.sheet = { kind: 'note' }; noteSheet(b.dataset.n); break;
    case 'swap': S.sheet = { kind: 'swap' }; await mkAlt(); swapSheet(+b.dataset.i); break;
    case 'swapto': { const s = ensureSession(S.date, codeFor(S.date)), P = plan(S.date), x = P.items.find(it => it.i === +b.dataset.i); s.swap = { ...(s.swap || {}) };
      if (b.dataset.n === x.ex.n) delete s.swap[b.dataset.i]; else s.swap[b.dataset.i] = b.dataset.n; await put('sessions', s); S.open = +b.dataset.i; closeSheet(); break; }
    case 'compv': S.comp = b.dataset.v; render(); break;
    case 'goals': S.sheet = { kind: 'goals' }; goalSheet(); break;
    case 'measure': S.sheet = { kind: 'measure' }; measureSheet(); break;
    case 'sharesum': { const M = summary(S.date), c = codeFor(S.date); if (!M) break;
      const txt = `${c && R.sessions[c] ? R.sessions[c].name : 'Entreno'}, ${fdate(S.date)}\n${M.mins != null ? M.mins + ' min, ' : ''}${nf(M.vol, 0)} kg de volumen, ${M.sets} series${M.recs.length ? '\nRécords: ' + M.recs.map(r => r.name + ' ' + fmtSet(r.set, false)).join(', ') : ''}`;
      try { if (navigator.share) { await navigator.share({ text: txt }); break; } } catch (e2) { if (e2.name === 'AbortError') break; }
      try { await navigator.clipboard.writeText(txt); toast('Resumen copiado.'); } catch { toast('No se pudo compartir.'); } break; }
    case 'awake': try { localStorage.setItem('awake', b.dataset.v); } catch {} keepAwake(); render(); break;
    case 'how': S.sheet = { kind: 'how' }; howSheet(b.dataset.n); break;
    case 'nextopen': S.nextOpen = !S.nextOpen; render(); break;
    case 'nextp': { const s = ensureSession(S.date, codeFor(S.date)); s.next = { ...(s.next || {}), [b.dataset.n]: b.dataset.v }; await put('sessions', s); render(); break; }
    case 'gocur': { const c = $('.ex.cur'); if (c) c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); break; }
    case 'spause': { const s = ensureSession(S.date, codeFor(S.date));
      if (s.pauseAt) { s.paused = (s.paused || 0) + Math.max(0, Date.now() - Date.parse(s.pauseAt)); s.pauseAt = null; toast('Seguimos.'); } else { s.pauseAt = new Date().toISOString(); stopRest(); toast('Sesión en pausa.'); }
      await put('sessions', s); render(); break; }
    case 'per': S.per = b.dataset.v; render(); break;
    case 'hpaste': { let tx = ''; try { tx = await navigator.clipboard.readText(); } catch { }
      const h = parseHealth(tx); if (h) { await saveHealth(h); toast(`Salud: ${nf(h.steps, 0)} pasos y ${nf(h.kcal, 0)} kcal.`); render(); } else { S.sheet = { kind: 'health' }; healthSheet(tx ? 'Lo que hay copiado no viene del atajo.' : ''); } break; }
    case 'hhelp': S.sheet = { kind: 'health' }; healthSheet(); break;
    case 'wk': { const d = +b.dataset.d; S.wkOff = d === 0 ? 0 : Math.max(0, (S.wkOff || 0) + d); render(); scrollTo(0, 0); break; }
    case 'mods': S.sheet = { kind: 'mods' }; modsSheet(); break;
    case 'mod': { const k = b.dataset.k, H = new Set(R.hide || []); H.has(k) ? H.delete(k) : H.add(k); R.hide = [...H]; await saveProfile(); modsSheet(); break; }
    case 'catopen': readExForm(); S.sheet = { kind: 'cat' }; S.catQ = S.catQ || ''; await mkAlt(); catSheet(); break;
    case 'catm': S.catM = S.catM === b.dataset.v ? '' : b.dataset.v; catSheet(); break;
    case 'catpick': { const c = (MKA || []).find(x => x.slug === b.dataset.s); if (!c) break; Object.assign(S.edit.ex, fromCatalog(c)); S.edit.mk = c; S.sheet = { kind: 'ex' }; exSheet(); break; }
    case 'catback': S.sheet = { kind: 'ex' }; exSheet(); break;
    case 'phview': S.sheet = { kind: 'photo' }; photoSheet(b.dataset.id); break;
    case 'phdel': if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toca otra vez para borrarla'; break; } { const u = PURL.get(b.dataset.id); if (u) { URL.revokeObjectURL(u); PURL.delete(b.dataset.id); } await del('photos', b.dataset.id); dismissSheet(); render(); } break;
    case 'phcmp': S.sheet = { kind: 'cmp' }; cmpSheet(); break;
    case 'dedupe': { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toca otra vez para quitarlas'; break; } const d = dupSets(); for (const id of d) await del('sets', id); toast(`Quitadas ${d.length} series repetidas. Queda una de cada.`); render(); break; }
    case 'mmode': S.mmode = b.dataset.v; render(); break;
    case 'grp': S.grp = S.grp || new Set(); b.dataset.v === '1' ? S.grp.add(+b.dataset.i) : S.grp.delete(+b.dataset.i); render(); break;
    case 'gadj': { const P = plan(S.date), x = P.items.find(it => it.i === +b.dataset.i); if (!x) break;
      const s = ensureSession(S.date, codeFor(S.date)), d = +b.dataset.d, f = b.dataset.f, isS = x.ex.unit === 's', dn = x.done.length;
      const cur = { n: Math.max(x.n, dn), kg: x.p.kg == null ? null : x.p.kg, reps: x.p.reps[dn] ?? x.p.reps[x.p.reps.length - 1] ?? x.ex.lo ?? 8 };
      if (f === 'n') cur.n = Math.min(12, Math.max(1, dn, cur.n + d));
      if (f === 'kg') cur.kg = Math.max(0, Math.round(((cur.kg ?? 0) + d * (x.ex.inc || 2.5)) * 100) / 100);
      if (f === 'reps') cur.reps = Math.min(isS ? 600 : 100, Math.max(1, cur.reps + d * (isS ? 5 : 1)));
      s.adj = { ...(s.adj || {}), [x.i]: cur }; await put('sessions', s); render(); break; }
    case 'greset': { const s = ensureSession(S.date, codeFor(S.date)); s.adj = { ...(s.adj || {}) }; delete s.adj[b.dataset.i]; await put('sessions', s); render(); break; }
    case 'sstart': { const s = ensureSession(S.date, codeFor(S.date)); s.start = new Date().toISOString(); s.end = null; await put('sessions', s); S.still = true; render(); if (S.date === today()) countIn(); const c = $('.ex.cur') || $('.hoyh'); if (c) c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); break; }
    case 'gotab': { const t = $(`#tabs [data-tab=${b.dataset.t}]`); if (t) t.click(); break; }
    case 'deload': { const nx = b.dataset.v === 'next', from = nx ? addDays(monday(today()), 7) : today(); await put('meta', { id: 'deload', data: { from, past: deloadClose() } }); toast(nx ? 'Descarga programada para la semana que viene.' : 'Semana de descarga: la mitad de las series y un 10 % menos de peso.'); render(); break; }
    case 'deloadno': case 'deloadoff': await put('meta', { id: 'deload', data: { snooze: today(), past: deloadClose() } }); render(); break;
    case 'cloudon': S.sheet = { kind: 'cloud', mode: 'on', code: newCode() }; cloudSheet(); break;
    case 'cloudget': S.sheet = { kind: 'cloud', mode: 'get' }; cloudSheet(); break;
    case 'cloudcode': S.sheet = { kind: 'cloud', mode: 'code' }; cloudSheet(); break;
    case 'cloudcopy': try { await navigator.clipboard.writeText(CLOUD().code); toast('Código copiado.'); } catch { toast('No se pudo copiar.'); } break;
    case 'cloudnow': { const r = await cloudPut(true); toast(r === true ? 'Copia guardada en la nube.' : r || 'No se pudo hacer la copia.'); render(); break; }
    case 'cloudoff': if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Toca otra vez para borrar la copia de la nube'; break; }
      try { await cloudDel(); toast('Copia en la nube borrada.'); } catch { toast('Sin conexión: no se pudo borrar.'); } render(); break;
    case 'finish': { if (e.detail && Date.now() - tapped > 4000) { tapped = Date.now(); toast('Mantén pulsado para terminar, o toca otra vez.'); break; } tapped = 0; const s = ensureSession(S.date, codeFor(S.date)); s.fin = true; if (s.pauseAt) { s.paused = (s.paused || 0) + Math.max(0, Date.now() - Date.parse(s.pauseAt)); s.pauseAt = null; } { const X = xpStats(), g = X.byDay.get(S.date) || 0; if (g && levelOf(X.xp - g).L < levelOf(X.xp).L && S.date === today()) setTimeout(burst, 350); } if (s.start && !s.end && S.date === today()) s.end = new Date().toISOString(); idx().sum.delete(S.date); await put('sessions', s); cloudPut(); stopRest(); render(); scrollTo({ top: 0, behavior: RM() ? 'auto' : 'smooth' }); break; }
    case 'unfinish': { const s = ensureSession(S.date, codeFor(S.date)); s.fin = false; s.end = null; idx().sum.delete(S.date); await put('sessions', s); render(); break; }
    case 'mob': { const s = ensureSession(S.date, codeFor(S.date)), k = +b.dataset.k; s.mob = (s.mob || []).includes(k) ? s.mob.filter(v => v !== k) : [...(s.mob || []), k]; await put('sessions', s); render(); break; }
    case 'logprev': { const P = plan(S.date), x = P.items.find(it => it.i === +b.dataset.i), pv = x.p.last && x.p.last.sets[+b.dataset.j]; if (!pv) break;
      await saveSet({ id: null, name: x.name, order: +b.dataset.j + 1, kg: +pv.kg || 0, reps: +pv.reps, rir: rirFor(x.ex, P.w), inc: x.ex.inc || 2.5, unit: x.ex.unit, rest: x.ex.rest }); break; }
    case 'goday': S.tab = 'hoy'; S.date = b.dataset.d; S.open = S.focus = null; render(); scrollTo(0, 0); break;
    case 'kgd': { const bs = all('body').filter(x => x.kg != null).sort((x, y) => x.date < y.date ? -1 : 1); S.kg = Math.min(400, Math.max(20, Math.round(((S.kg ?? (bs.length ? bs[bs.length - 1].kg : 70)) + +b.dataset.d) * 10) / 10)); render(); break; }
    case 'savekg': { const bs = all('body').filter(x => x.kg != null).sort((x, y) => x.date < y.date ? -1 : 1); const kg = S.kg ?? (bs.length ? bs[bs.length - 1].kg : null); if (kg) { await put('body', { ...(mem.body.get(today()) || {}), id: today(), date: today(), kg }); S.kg = null; toast('Peso guardado.'); render(); } break; }
    case 'theme': try { localStorage.setItem('theme', b.dataset.v); } catch {} applyTheme(); render(); break;
    case 'expjson': if (await share('entreno-' + today() + '.json', JSON.stringify(backup()), 'application/json')) await markBackup(); break;
    case 'nagoff': try { localStorage.setItem('nag', today()); } catch {} render(); break;
    case 'expenc': S.sheet = { kind: 'pass', mode: 'export' }; passSheet(); break;
    case 'wipe': S.sheet = { kind: 'wipe' }; wipeSheet(); break;
    case 'wipeok': { await disablePush(true); if (CLOUD() && b.dataset.cloud) { try { await cloudDel(); } catch {} } try { idb && idb.close(); } catch {} await new Promise(r => { const q = indexedDB.deleteDatabase('entreno'); q.onsuccess = q.onerror = q.onblocked = r; });
      try { localStorage.clear(); } catch {} try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
      location.reload(); break; }
    case 'template': try { const t = cleanProfile(await (await fetch('routine.example.json')).json()); const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); t.cycleStart = ymd(d); R = t; await put('meta', { id: 'profile', data: R }); render(); } catch { toast('No se pudo cargar la plantilla.'); } break;
    case 'expcsv': share('entreno-hevy-' + today() + '.csv', strongCSV(), 'text/csv'); break;
  }
});
document.addEventListener('change', async e => {
  const f = e.target.dataset && e.target.dataset.f; if (!f || !R) return;
  if (f === 'ptime') { const P = pushState(); if (P) { P.prefs = { ...pushPrefs(), time: e.target.value }; await put('meta', { id: 'push', data: P }); await syncPush(true); toast('Recordatorio a las ' + e.target.value + '.'); } return; }
  if (f === 'dayses') { const d = e.target.dataset.d, v = e.target.value; if (v && Object.hasOwn(R.sessions, v)) R.byWeekday[d] = v; else delete R.byWeekday[d]; await saveProfile(); }
  if ((f === 'sesname' || f === 'sesfull') && S.edit && R.sessions[S.edit.code]) { const v = e.target.value.trim(); if (f === 'sesname' && v) R.sessions[S.edit.code].name = v.slice(0, 40); if (f === 'sesfull') R.sessions[S.edit.code].full = v.slice(0, 80); await saveProfile(); }
});
document.addEventListener('input', e => {
  if (e.target.dataset.f === 'pain' && S.sheet && S.sheet.kind === 'pain') { S.sheet.vals[e.target.dataset.z] = +e.target.value; const c = e.target.closest('.pz'), Z = zones().find(z => z.name === e.target.dataset.z), v = +e.target.value, on = v >= ((Z || {}).threshold || 3);
    c.querySelector('.pzt span').textContent = v + ' de 10'; c.querySelector('.pzt span').className = 'n' + (on ? ' hurt' : ''); const sm = c.querySelector('small'); sm.className = on ? 'hurt' : 'mut'; sm.textContent = on ? 'La sesión se adapta: ' + zoneSummary(Z) : 'Desde ' + ((Z || {}).threshold || 3) + ' la sesión se adapta.'; return; }
  if (e.target.dataset.f === 'exnota') { const s = ensureSession(S.date, codeFor(S.date)); s.notes = { ...(s.notes || {}) }; const v = e.target.value.slice(0, 200); if (v.trim()) s.notes[e.target.dataset.n] = v; else delete s.notes[e.target.dataset.n]; clearTimeout(S.nT2); S.nT2 = setTimeout(() => put('sessions', s), 500); return; }
  if (e.target.dataset.f === 'nota') { const s = ensureSession(S.date, codeFor(S.date)); s.nota = e.target.value; clearTimeout(S.nT); S.nT = setTimeout(() => put('sessions', s), 600); }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'anyday' && isDate(e.target.value) && e.target.value <= addDays(today(), 7)) { S.date = e.target.value; S.open = S.focus = null; closeSheet(); return; }
  if (e.target.id === 'phin' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; try { await addPhoto(f); toast('Foto guardada en este dispositivo.'); render(); } catch { toast('No se pudo leer esa foto.'); } return; }
  if (e.target.id === 'cmpa' || e.target.id === 'cmpb') { S.cmp = { a: $('#cmpa').value, b: $('#cmpb').value }; cmpSheet(); return; }
  if (e.target.id !== 'imp' || !e.target.files[0]) return;
  const f = e.target.files[0]; e.target.value = '';
  if (f.size > MAX_IMPORT) return toast('El archivo es demasiado grande.');
  try { const tx = await f.text(); if (/\.csv$/i.test(f.name) || /^\uFEFF?"?(date|title)"?[,;]/i.test(tx)) await importCSV(tx); else await importText(tx); } catch (err) { toast(err && err.message && /^(Archivo|CSV)/.test(err.message) ? err.message : 'Ese archivo no es una copia válida.'); }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'zform') { e.preventDefault(); const f = new FormData(e.target), z = S.zed.z, name = String(f.get('name') || '').trim().toLowerCase().slice(0, 40); if (!name) return;
    if (zones().some((x, k) => x.name === name && k !== S.zed.k)) return toast('Ya tienes esa zona.');
    const old = z.name; z.name = name; z.skip = []; z.lighter = []; const keep = {}; z.notes = z.notes || {};
    for (const ex of routineEx()) { const a = f.get('ex:' + ex.n); if (a === 'skip') z.skip.push(ex.n); else if (a === 'lighter') z.lighter.push(ex.n); else if (a === 'swap' && ex.alt) keep[ex.n] = ex.alt; }
    z.swap = keep; R.zones = R.zones || [];
    if (S.zed.k == null) R.zones.push(z); else R.zones[S.zed.k] = z;
    if (old && old !== name) for (const p of all('pain').filter(p => p.zone === old)) { await del('pain', p.id); await put('pain', { ...p, id: p.date + '-' + name, zone: name }); }
    S.zed = null; dismissSheet(); await saveProfile('Molestias guardadas. La sesión se ha recalculado.'); return; }
  if (e.target.id === 'exform') { e.preventDefault(); readExForm(); const ex = S.edit.ex; if (!ex.n) return; const L = R.sessions[S.edit.code].ex;
    const c = S.edit.mk; if (c && c.name === ex.n && !(R.mk || {})[ex.n]) R.mk = { ...(R.mk || {}), [ex.n]: { slug: c.slug, name: c.name, desc: '', prim: c.prim, sec: [], equip: c.equip, pattern: [], diff: '', mech: c.comp ? 'Compuesto' : 'Aislamiento', met: null, uni: false } };
    if (S.edit.i == null) { if (ex.wu) L.unshift(ex); else L.push(ex); } else L[S.edit.i] = ex; dismissSheet();
    try { await saveProfile(S.edit.i == null ? 'Ejercicio añadido.' : 'Guardado.'); } catch (err) { toast(err.message || 'No se pudo guardar.'); } return; }
  if (e.target.id === 'swapform') { e.preventDefault(); const n = $('#swapname').value.trim().slice(0, 60); if (!n) return; const i = e.target.dataset.i, s = ensureSession(S.date, codeFor(S.date)); s.swap = { ...(s.swap || {}), [i]: n }; await put('sessions', s); S.open = +i; closeSheet(); return; }
  if (e.target.id === 'habform') { e.preventDefault(); R.habits = [...new FormData(e.target).getAll('h')].map(x => String(x).trim().slice(0, 30)).filter(Boolean).slice(0, 6); dismissSheet(); await saveProfile('Hábitos guardados.'); return; }
  if (e.target.id === 'healthform') { e.preventDefault(); const f = new FormData(e.target), st = parseFloat(String(f.get('steps') || '').replace(/\./g, '').replace(',', '.')), kc = parseFloat(String(f.get('kcal') || '').replace(/\./g, '').replace(',', '.'));
    if (!(isNum(st, 0, 200000) || isNum(kc, 0, 20000))) return healthSheet('Escribe los pasos o las kcal.'); await saveHealth({ date: today(), steps: isNum(st, 0, 200000) ? Math.round(st) : null, kcal: isNum(kc, 0, 20000) ? Math.round(kc) : null }); dismissSheet(); render(); return; }
  if (e.target.id === 'goalform') { e.preventDefault(); const f = new FormData(e.target), num = (k, lo, hi) => { const v = parseFloat(String(f.get(k) || '').replace(',', '.')); return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null; };
    R.goalKg = num('goalKg', 30, 300); R.goalFat = num('goalFat', 3, 60); dismissSheet(); await saveProfile('Objetivos guardados.'); return; }
  if (e.target.id === 'measform') { e.preventDefault(); const f = new FormData(e.target), prev = mem.body.get(today()) || { id: today(), date: today(), kg: null };
    const obj = { ...prev }; for (const [k, lo, hi] of [['waist', 30, 250], ['chest', 40, 250], ['arm', 10, 80], ['thigh', 20, 120], ['fat', 3, 60], ['muscle', 10, 150]]) { const v = parseFloat(String(f.get(k) || '').replace(',', '.')); obj[k] = Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null; }
    await put('body', obj); closeSheet(); toast('Medidas guardadas.'); return; }
  if (e.target.id === 'cloudform') { e.preventDefault(); return cloudSubmit(); }
  if (e.target.id !== 'passform') return; e.preventDefault();
  const p1 = $('#pw1').value, p2 = $('#pw2') ? $('#pw2').value : p1, st = S.sheet;
  if (st.mode === 'export') {
    if (p1.length < 12) return passSheet('Usa al menos 12 caracteres.');
    if (p1 !== p2) return passSheet('Las contraseñas no coinciden.');
    const text = await encryptJSON(backup(), p1); closeSheet(); if (await share('entreno-cifrado-' + today() + '.json', text, 'application/json')) { await markBackup(); toast('Copia cifrada guardada.'); }
  } else {
    try { await importText(S.pendingImport, p1); } catch (err) { passSheet(err.message || 'No se pudo abrir.'); }
  }
});
let wasW = innerWidth; new ResizeObserver(() => { if (innerWidth !== wasW) { wasW = innerWidth; drawChart(); tabX = null; moveTab(); } }).observe(document.body);
addEventListener('online', () => { syncPush(true); if (S.rest) pushRest(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) cloudPut(); if (!document.hidden) { syncPush(); if (S.date !== today() && !S.sheet) S.date = today(); tick(); refresh(); } });

/* ================= entrenador: descarga cuando varios ejercicios se estancan ================= */
const fmtMins = m => m >= 60 ? Math.floor(m / 60) + ' h ' + pad(m % 60) : m + ' min';
const deloadState = () => (mem.meta.get('deload') || {}).data || {};
const deloadEnd = d => addDays(monday(d.from), 6);   // siempre acaba en domingo
const deloadOn = date => { const d = deloadState(); return !!(d.from && date >= d.from && date <= deloadEnd(d)); };
const deloadPast = () => { const d = deloadState(); return (Array.isArray(d.past) ? d.past : []).filter(r => Array.isArray(r) && r.length === 2); };
// días entrenados en descarga, también los de descargas anteriores: no cuentan para proponer pesos ni para detectar estancamiento
const deloadDay = date => deloadOn(date) || deloadPast().some(([a, z]) => date >= a && date <= z);
const setsDay = (ex, date) => { const n = setsFor(ex, cycleWeek(date)); return deloadDay(date) ? Math.ceil(n / 2) : n; };
function deloadClose() {   // guarda en el historial lo ya hecho de la descarga actual
  const d = deloadState(), t = today(), past = deloadPast(); if (!d.from || d.from > t) return past;
  const end = deloadEnd(d) < t ? deloadEnd(d) : (idx().byDate.get(t) || []).some(isWork) ? t : addDays(t, -1);
  return end >= d.from ? [...past, [d.from, end]].slice(-30) : past;
}
// Para ponerla a mano desde Semana, sin esperar a que haya ejercicios estancados
function deloadPick() {
  if (R.cycle !== false) return '';
  const D = deloadState(), t = today(), f = d => esc(fdate(d, { day: 'numeric', month: 'short' }));
  if (deloadOn(t)) return shown('coach') ? '' : deloadCard();
  if (D.from && D.from > t) return `<section class="card pad"><p class="big">Descarga programada</p><p class="sub" style="margin:4px 0 0">Del ${f(D.from)} al ${f(deloadEnd(D))}: la mitad de las series y un 10 % menos de peso.</p><button class="list-btn" style="padding-bottom:0" data-a="deloadoff">Quitar la descarga</button></section>`;
  return `<section class="card pad"><p class="big">Semana de descarga</p><p class="sub" style="margin:4px 0 12px">La mitad de las series y un 10 % menos de peso. Al terminar vuelves a tus cargas.</p><div class="seg c3" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button class="btn" data-a="deload">Esta semana</button><button class="btn" data-a="deload" data-v="next">La que viene</button></div></section>`;
}
const deloadCard = () => `<section class="card pad"><p class="big">Semana de descarga</p><p class="sub" style="margin:4px 0 0">La mitad de las series y un 10 % menos de peso hasta el domingo. La semana que viene vuelves a tus cargas.</p><button class="list-btn" style="padding-bottom:0" data-a="deloadoff">Quitar la descarga</button></section>`;
function stalled() {
  const I = idx(), key = 'stall|' + today(); if (I.hist.has(key)) return I.hist.get(key);
  const out = [], seen = new Set();
  Object.values(R.sessions).forEach(s => s.ex.forEach(e => { if (seen.has(e.n) || e.unit === 's' || !e.inc) return; seen.add(e.n);
    const h = history(e.n, today()).filter(x => bestE1(x.sets) && !deloadDay(x.date)); if (h.length < 5 || dayDiff(h[h.length - 1].date, today()) > 21) return;
    const before = Math.max(...h.slice(0, -3).map(x => bestE1(x.sets))), now = Math.max(...h.slice(-3).map(x => bestE1(x.sets)));
    if (now <= before + .01) out.push(e.n); }));
  I.hist.set(key, out); return out;
}
function coachCard() {
  if (!shown('coach')) return '';
  if (R.cycle !== false) return '';   // el ciclo de 4 semanas ya lleva su semana de descarga
  const D = deloadState(), t = today();
  if (deloadOn(t)) return deloadCard();
  if ((D.from && dayDiff(D.from, t) < 35) || (D.snooze && dayDiff(D.snooze, t) < 14)) return '';
  const st = stalled(); if (st.length < 3) return '';
  const names = st.length > 4 ? st.slice(0, 3).join(', ') + ' y ' + (st.length - 3) + ' más' : st.slice(0, -1).join(', ') + ' y ' + st[st.length - 1];
  return `<section class="card alert"><div class="g"><b>${st.length} ejercicios estancados</b><small>${esc(names)} llevan 3 sesiones sin mejorar. Una semana de descarga ayuda a volver a progresar.</small></div><div class="acts"><button class="btn main sm" data-a="deload">Descargar esta semana</button><button class="btn sm" data-a="deloadno">Ahora no</button></div></section>`;
}
// Mejor peso movido con al menos N repeticiones
function repRecords(h) {
  const work = h.flatMap(x => x.sets.filter(s => +s.kg > 0).map(s => ({ kg: +s.kg, reps: +s.reps, date: x.date }))); if (!work.length) return '';
  const cells = [1, 3, 5, 8, 10, 12].map(r => { let b = null; for (const s of work) if (s.reps >= r && (!b || s.kg > b.kg || (s.kg === b.kg && s.date < b.date))) b = s;
    return b ? `<div><span>${r === 1 ? '1 rep' : r + ' reps'}</span><b class="n">${nf(b.kg, 2)}<small> kg</small></b><small>${b.reps > r ? 'con ' + b.reps + ', ' : ''}${esc(fdate(b.date, { day: 'numeric', month: 'short', year: '2-digit' }))}</small></div>` : ''; }).join('');
  return `<h2 class="sec">Récords por repeticiones</h2><section class="card pad"><p class="sub" style="margin:0 0 12px">Lo más pesado que has movido haciendo al menos esas repeticiones.</p><div class="pct rr">${cells}</div></section>`;
}

/* ================= alternativas de MoveKit cuando la máquina está ocupada ================= */
let MKA = null; const LOAD = new Set(['Máquina', 'Polea', 'Mancuerna', 'Barra', 'Disco', 'Kettlebell', 'Landmine', 'Barras paralelas', 'Barra de dominadas']);
async function mkAlt() {
  if (MKA) return MKA;
  try { const d = await (await fetch('movekit-alt.json')).json(); const L = a => Array.isArray(a) ? a.filter(v => isStr(v, 40)).slice(0, 8) : [];
    MKA = (Array.isArray(d.exercises) ? d.exercises : []).slice(0, 2000).filter(e => Array.isArray(e) && typeof e[0] === 'string' && /^[a-z0-9-]{1,80}$/.test(e[0]) && isStr(e[1], 80))
      .map(e => ({ slug: e[0], name: e[1], prim: L(e[2]), equip: L(e[3]), comp: e[4] === 1 })); } catch { MKA = null; return []; }
  return MKA;
}
function altsFor(name) {
  const c = mkOf(name); if (!c || !MKA || !c.prim.length) return [];
  const mine = new Set(c.prim), comp = c.mech === 'Compuesto';
  return MKA.filter(e => e.slug !== c.slug && e.prim.some(m => mine.has(m)) && e.equip.some(q => LOAD.has(q)))
    .map(e => ({ e, k: (e.prim.length === mine.size && e.prim.every(m => mine.has(m)) ? 2 : 0) + (e.comp === comp ? 1 : 0) }))
    .sort((a, b) => b.k - a.k || a.e.name.localeCompare(b.e.name, 'es')).slice(0, 8).map(x => x.e);
}

/* ================= copia en la nube, cifrada de extremo a extremo =================
   Con tu contraseña y un código de recuperación aleatorio, PBKDF2-SHA256 (600.000 iteraciones) saca 512 bits:
   los primeros 256 son la clave AES-256-GCM, que no sale de este dispositivo; los otros 256 son un permiso de escritura
   del que el servidor solo guarda el hash. El servidor recibe texto cifrado y nunca ve la contraseña ni la clave. */
const CLOUD = () => (mem.meta.get('cloud') || {}).data || null;
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){4}$/;
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hexOf = buf => Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2, '0')).join('');
function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(20)); let o = ''; r.forEach((v, k) => { o += A[v & 31]; if (k % 4 === 3 && k < 19) o += '-'; }); return o; }
async function cloudKeys(code, pass) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode('entreno-nube/v1|' + code), iterations: KDF_ITER, hash: 'SHA-256' }, base, 512));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const vault = hexOf(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vault|' + code)));
  return { key, wt: b64url(bits.slice(32)), vault };
}
const gzip = async (u8, inflate) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(inflate ? new DecompressionStream('gzip') : new CompressionStream('gzip'))).arrayBuffer());
async function sealCloud(C, obj) {
  let plain = new TextEncoder().encode(JSON.stringify(obj)), flag = 0;
  if (typeof CompressionStream === 'function') { plain = await gzip(plain); flag = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('entreno-nube/v1|' + C.vault) }, C.key, plain));
  const out = new Uint8Array(14 + ct.length); out[0] = 1; out[1] = flag; out.set(iv, 2); out.set(ct, 14); return b64url(out);
}
async function openCloud(K, data) {
  const u = b64ToU8(data); if (u[0] !== 1 || u.length < 30) throw new Error('Copia de la nube no reconocida.');
  let plain; try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(2, 14), additionalData: new TextEncoder().encode('entreno-nube/v1|' + K.vault) }, K.key, u.slice(14))); }
  catch { throw new Error('Código o contraseña incorrectos.'); }
  if (u[1] === 1) { if (typeof DecompressionStream !== 'function') throw new Error('Actualiza iOS para abrir esta copia.'); plain = await gzip(plain, true); }
  return JSON.parse(new TextDecoder().decode(plain));
}
let cloudBusy = false;
async function cloudPut(force) {
  const C = CLOUD(); if (!C || cloudBusy || (!force && !navigator.onLine)) return false;
  const obj = { ...backup(), exported: undefined }, hash = hexOf(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(obj))));
  if (!force && (hash === C.hash || (C.at && Date.now() - Date.parse(C.at) < 10 * 60e3 && !(session(today()) || {}).fin))) return false;
  cloudBusy = true;
  try { const data = await sealCloud(C, obj); if (data.length > 8e6) return 'Tus datos superan el tamaño de la copia en la nube.';
    const r = await api({ op: 'vput', vault: C.vault, wt: C.wt, data });
    await put('meta', { id: 'cloud', data: { ...C, hash, at: r.at || new Date().toISOString(), err: null } }); await put('meta', { id: 'backup', data: { at: today() } }); return true; }
  catch (e) { await put('meta', { id: 'cloud', data: { ...C, err: new Date().toISOString() } }); return navigator.onLine ? 'El servidor no ha aceptado la copia.' : 'Sin conexión: se copiará al volver.'; }
  finally { cloudBusy = false; }
}
async function cloudDel() { const C = CLOUD(); if (!C) return; await api({ op: 'vdel', vault: C.vault, wt: C.wt }); await del('meta', 'cloud'); }
function cloudCard() {
  const C = CLOUD();
  if (!C) return `<section class="card"><button class="row" data-a="cloudon"><div class="g"><b>Copia automática en la nube</b><small>Cifrada en este iPhone con tu contraseña. Si lo pierdes, recuperas todo en otro.</small></div></button><button class="list-btn" data-a="cloudget">Recuperar una copia de la nube</button></section>`;
  const when = C.at ? (dayDiff(C.at.slice(0, 10), today()) === 0 ? 'hoy a las ' + new Date(C.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : esc(fdate(ymd(new Date(C.at)), { day: 'numeric', month: 'short' }))) : 'pendiente';
  return `<section class="card"><div class="row"><div class="g"><b>Copia automática en la nube</b><small>Última copia: ${when}${C.err && (!C.at || C.err > C.at) ? '. La última vez no se pudo, se reintenta sola.' : '. Se hace al terminar la sesión y al salir de la app.'}</small></div><span class="v ok">Activa</span></div>
  <button class="list-btn" data-a="cloudnow">Copiar ahora</button><button class="list-btn" data-a="cloudcode">Ver código de recuperación</button><button class="list-btn" data-a="cloudget">Recuperar otra copia de la nube</button><button class="list-btn" style="color:var(--hurt)" data-a="cloudoff">Desactivar y borrar la copia de la nube</button></section>`;
}
function cloudSheet(msg) {
  const st = S.sheet, err = msg ? `<p class="hurt" style="margin:8px 0 0;font-size:var(--t1)">${esc(msg)}</p>` : '';
  if (st.mode === 'code') { const C = CLOUD();
    return openSheet(`<p class="big" style="margin-bottom:4px">Código de recuperación</p><p class="sub" style="margin-bottom:12px">Para recuperar tus datos en otro iPhone necesitas este código y tu contraseña. Guárdalos juntos en tu gestor de contraseñas.</p>
    <p class="code n">${esc(C.code)}</p><div style="display:flex;gap:8px;margin-top:14px"><button class="btn main" style="flex:1" data-a="cloudcopy">Copiar código</button><button class="btn" data-a="sclose">Listo</button></div>`); }
  const on = st.mode === 'on';
  openSheet(`<p class="big" style="margin-bottom:4px">${on ? 'Copia automática en la nube' : 'Recuperar de la nube'}</p>
  <p class="sub" style="margin-bottom:12px">${on ? 'Tus datos se cifran en este iPhone con tu contraseña antes de subir. El servidor solo guarda texto cifrado: ni él ni nadie puede leerlo. Si pierdes la contraseña y el código, la copia no se puede abrir.' : 'Escribe tu código de recuperación y la contraseña de tu copia. Lo que recuperes se suma a lo que ya tienes en este iPhone.'}</p>
  <form id="cloudform" autocomplete="on"><label class="fld"><span>Código de recuperación</span><input class="pw n" id="ccode" name="username" autocomplete="username" autocapitalize="characters" spellcheck="false" maxlength="24" required ${on ? `readonly value="${esc(st.code)}"` : `placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" value="${esc(st.code || '')}"`}></label>
  <input class="pw" id="cpw1" type="password" autocomplete="${on ? 'new-password' : 'current-password'}" maxlength="256" required placeholder="Contraseña" aria-label="Contraseña">
  ${on ? '<input class="pw" id="cpw2" type="password" autocomplete="new-password" maxlength="256" required placeholder="Repite la contraseña" aria-label="Repite la contraseña">' : ''}${err}
  <div style="display:flex;gap:8px;margin-top:16px"><button class="btn main" style="flex:1" type="submit" id="csub">${on ? 'Activar y subir la primera copia' : 'Recuperar'}</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
}
async function cloudSubmit() {
  const st = S.sheet, code = $('#ccode').value.trim().toUpperCase().replace(/\s+/g, ''), p1 = $('#cpw1').value, p2 = $('#cpw2') ? $('#cpw2').value : p1;
  if (st.mode === 'get') st.code = code.slice(0, 24);
  if (!CODE_RE.test(code)) return cloudSheet('El código tiene 5 grupos de 4 letras y números.');
  if (st.mode === 'on' && p1.length < 12) return cloudSheet('Usa al menos 12 caracteres.');
  if (p1 !== p2) return cloudSheet('Las contraseñas no coinciden.');
  const btn = $('#csub'); btn.disabled = true; btn.textContent = st.mode === 'on' ? 'Cifrando…' : 'Descargando…';
  try {
    const K = await cloudKeys(code, p1);
    if (st.mode === 'get') {
      let d; try { d = await api({ op: 'vget', vault: K.vault }); } catch (e) { return cloudSheet(e.message === 'no existe' ? 'No hay ninguna copia con ese código.' : e.message === 'demasiados intentos' ? 'Demasiados intentos. Prueba dentro de una hora.' : 'Sin conexión con el servidor.'); }
      const obj = await openCloud(K, d.data);
      await put('meta', { id: 'cloud', data: { code, key: K.key, wt: K.wt, vault: K.vault, at: d.updated_at } });
      return importText(JSON.stringify(obj));
    }
    const C = { code, key: K.key, wt: K.wt, vault: K.vault }; await put('meta', { id: 'cloud', data: C });
    const r = await cloudPut(true);
    if (r !== true) { await del('meta', 'cloud'); return cloudSheet(r || 'No se pudo subir la copia.'); }
    S.sheet = { kind: 'cloud', mode: 'code' }; cloudSheet(); render();
  } catch (e) { cloudSheet(e.message || 'No se pudo.'); }
}
setInterval(() => { const e = $('#dur'); if (e && e.dataset.t0 && !document.hidden) e.textContent = hms(Date.now() - +e.dataset.t0); }, 1000);

/* ================= composición corporal: ahora y objetivo ================= */
function compCard(bs, kgNow) {
  if (!shown('comp')) return '';
  const F = bs.filter(b => b.fat != null), M = bs.filter(b => b.muscle != null), lf = F[F.length - 1], lm = M[M.length - 1];
  const goal = S.comp === 'goal', gk = R.goalKg, gf = R.goalFat;
  const ch = (arr, k) => arr.length > 1 ? arr[arr.length - 1][k] - arr[0][k] : null, chs = (d, u) => d != null && Math.abs(d) >= .1 ? `<small class="n mut">${d > 0 ? '+' : '−'}${nf(Math.abs(d), 1)}${u} desde el ${esc(fdate((u === ' %' ? F : M)[0].date, { day: 'numeric', month: 'short' }))}</small>` : '';
  if (!lf && !lm && !gk && !gf) return `<h2 class="sec">Composición</h2><section class="card"><p class="empty">Anota tu grasa corporal y masa muscular de la báscula o del escáner para ver si ganas músculo y no solo peso.</p><button class="list-btn" data-a="measure">Anotar composición</button><button class="list-btn" data-a="goals">Poner objetivos</button></section>`;
  const cell = (v, u, l, sub) => `<div><b class="n">${v == null ? '–' : nf(v, 1)}<small>${u}</small></b><span>${l}</span>${sub || ''}</div>`;
  const body = goal
    ? `<div class="comp">${cell(gk, ' kg', 'Peso objetivo', gk && kgNow ? `<small class="n mut">${Math.abs(kgNow - gk) < .05 ? 'Conseguido' : (kgNow > gk ? 'Faltan ' : 'Sobran ') + nf(Math.abs(kgNow - gk), 1) + ' kg'}</small>` : '')}${cell(gf, ' %', 'Grasa objetivo', gf && lf ? `<small class="n mut">${Math.abs(lf.fat - gf) < .05 ? 'Conseguido' : (lf.fat > gf ? 'Faltan ' : 'Sobran ') + nf(Math.abs(lf.fat - gf), 1) + ' puntos'}</small>` : '')}</div>`
    : `<div class="comp">${cell(lf && lf.fat, ' %', 'Grasa corporal', chs(ch(F, 'fat'), ' %'))}${cell(lm && lm.muscle, ' kg', 'Masa muscular', chs(ch(M, 'muscle'), ' kg'))}</div>`;
  return `<h2 class="sec">Composición</h2><section class="card pad"><div class="seg c2" role="group" aria-label="Qué ver"><button class="btn${goal ? '' : ' on'}" data-a="compv" data-v="now" aria-pressed="${!goal}">Ahora</button><button class="btn${goal ? ' on' : ''}" data-a="compv" data-v="goal" aria-pressed="${goal}">Objetivo</button></div>${body}
  <button class="list-btn" style="padding-bottom:0" data-a="${goal ? 'goals' : 'measure'}">${goal ? 'Cambiar objetivos' : 'Anotar composición de hoy'}</button></section>`;
}
function goalSheet() {
  openSheet(`<p class="big">Objetivos</p><p class="sub" style="margin:2px 0 10px">Deja vacío lo que no quieras marcar.</p>
  <form id="goalform"><div class="meas"><label><span>Peso, kg</span><input class="pw" name="goalKg" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${R.goalKg ?? ''}"></label><label><span>Grasa corporal, %</span><input class="pw" name="goalFat" type="number" inputmode="decimal" step="0.1" min="3" max="60" value="${R.goalFat ?? ''}"></label></div>
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn main" style="flex:1" type="submit">Guardar</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
}

/* ================= panel: tira de días y medidores ================= */
const PLAY = '<svg viewBox="0 0 12 14" width="13" height="15" aria-hidden="true"><path d="M1.5 1.2v11.6c0 .8.9 1.3 1.6.9l9-5.8c.6-.4.6-1.3 0-1.7l-9-5.8c-.7-.4-1.6.1-1.6.8z" fill="currentColor"/></svg>';
const DUMB = '<svg viewBox="0 0 20 12" width="17" height="11" aria-hidden="true"><g fill="currentColor"><rect x="0" y="4" width="2.2" height="4" rx="1"/><rect x="2.6" y="1" width="3" height="10" rx="1.2"/><rect x="5.8" y="5" width="8.4" height="2" rx="1"/><rect x="14.4" y="1" width="3" height="10" rx="1.2"/><rect x="17.8" y="4" width="2.2" height="4" rx="1"/></g></svg>';
const ARROW = '<svg class="ar" viewBox="0 0 14 12" width="14" height="12" aria-hidden="true"><path d="M1 6h11M7.5 1.5 12 6l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function dayTiles(sel, hl = sel) {
  const W = weekInfo(sel), t = today(), L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  return `<nav class="tiles" aria-label="Días de la semana">${W.days.map((d, i) => { const did = W.trained.has(d), plan = !!codeFor(d), fut = d > t;
    const st = did ? 'entrenado' : plan ? (fut || d === t ? 'toca entrenar' : 'sin entrenar') : 'descanso';
    return `<button class="dt${d === hl ? ' on' : ''}${d === t ? ' now' : ''}${fut ? ' fut' : ''}" data-a="goday" data-d="${d}"${d === hl ? ' aria-current="date"' : ''}>
      <small aria-hidden="true">${L[i]}</small><b class="n">${+d.slice(8)}</b><span class="vh">${esc(fdate(d, { weekday: 'long' }))}, ${st}</span><span class="bd ${did ? 'did' : plan ? 'plan' : 'rest'}">${did || plan ? DUMB : '<span class="zz">z<sup>z</sup></span>'}</span></button>`; }).join('')}</nav>`;
}
function gauge(frac, center, color) {
  const N = 33, on = Math.round(Math.max(0, Math.min(1, frac)) * N), mix = (a, b, k) => a.map((v, j) => Math.round(v + (b[j] - v) * k));
  const ramp = k => { const G = [52, 199, 89], Y = [255, 214, 10], O = [255, 159, 10]; const c = k < .5 ? mix(G, Y, k * 2) : mix(Y, O, (k - .5) * 2); return `rgb(${c.join(',')})`; };
  const ticks = Array.from({ length: N }, (_, i) => { const a = (135 + 270 * i / (N - 1)) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    return `<line x1="${(60 + 41 * c).toFixed(1)}" y1="${(60 + 41 * sn).toFixed(1)}" x2="${(60 + 52 * c).toFixed(1)}" y2="${(60 + 52 * sn).toFixed(1)}" stroke="${i < on ? (color === 'ramp' ? ramp(i / (N - 1)) : color) : 'var(--tick)'}"/>`; }).join('');
  return `<div class="gauge"><svg viewBox="0 0 120 120" aria-hidden="true"><g stroke-width="3.2" stroke-linecap="round">${ticks}</g></svg><b class="n"><span>${center}</span></b></div>`;
}
function dash(date, withMsg, noTitle) {
  const W = weekInfo(date), mon = W.days[0], t = today();
  let planned = 0, doneN = 0, mins = 0, timed = 0, lastD = null;
  for (const d of W.days) { const c = codeFor(d); if (c && R.sessions[c]) planned += R.sessions[c].ex.reduce((a, e) => a + setsDay(e, d), 0);
    const ws = (idx().byDate.get(d) || []).filter(isWork); doneN += ws.length; if (ws.length) { const M = summary(d); if (M && M.mins) { mins += M.mins; timed++; } } }
  for (const d of [...idx().byDate.keys()].sort().reverse()) if (d <= t) { lastD = d; break; }
  const load = planned ? doneN / planned : 0, pct = Math.round(load * 100), lw = load >= 1 ? 'Completa' : load >= .67 ? 'Alta' : load >= .34 ? 'Media' : load > 0 ? 'Suave' : 'Sin empezar';
  const left = Math.max(0, W.goal - W.count);
  const X = xpStats(), lv = levelOf(X.xp), lp = Math.round((X.xp - lv.from) / (lv.to - lv.from) * 100), ago = lastD ? dayDiff(lastD, t) : null;
  const msg = !left ? (W.streak > 1 ? `Semana cumplida: llevas ${W.streak} seguidas.` : 'Semana cumplida.') : W.streak && date === t ? `${left === 1 ? 'Un entreno más' : left + ' entrenos más'} y la racha sube a ${W.streak + 1} semanas.` : '';
  const isNow = mon === monday(t);
  return `${noTitle ? '' : `<h2 class="sec">${isNow ? 'Esta semana' : 'Semana del ' + esc(fdate(mon, { day: 'numeric', month: 'short' }))}</h2>`}<div class="g2">
  <button class="card gc" data-a="gotab" data-t="semana"><span class="gh"><b>Carga</b>${ARROW}</span><span class="gs">${lw}</span>${gauge(load, pct + '<small>%</small>', 'ramp')}<span class="gf n">${doneN} de ${planned} series</span></button>
  <button class="card gc" data-a="gotab" data-t="semana"><span class="gh"><b>Entrenos</b>${ARROW}</span><span class="gs">${W.paused && left ? 'Semana en pausa' : left ? 'Faltan ' + left : 'Objetivo cumplido'}</span>${gauge(W.count / W.goal, W.count + '<small>/' + W.goal + '</small>', 'var(--gauge)')}<span class="gf n">${W.streak ? W.streak + (W.streak === 1 ? ' semana' : ' semanas') + ' de racha' : 'Sin racha aún'}</span></button>
  </div>${withMsg && msg ? `<p class="dmsg">${msg}</p>` : ''}
  <div class="g2">${isNow && shown('level') ? `<button class="card sc" data-a="gotab" data-t="progreso"><span class="gh"><b>Nivel</b>${ARROW}</span><b class="big n">${lv.L}</b><span class="bar"><i style="width:${lp}%"></i></span><span class="gf n">${nf(lv.to - X.xp, 0)} XP para el ${lv.L + 1}</span></button>`
    : `<div class="card sc"><span class="gh"><b>Volumen</b></span><b class="big n">${nf(weekVol(mon, addDays(mon, 6)) / 1000, 1)}<small> t</small></b><span class="gf n">${W.count} ${W.count === 1 ? 'sesión' : 'sesiones'}</span></div>`}
  <div class="card sc"><span class="gh"><b>Tiempo</b></span><b class="big n">${timed ? mins + '<small> min</small>' : '–'}</b><span class="gf">${!isNow ? (timed ? 'En ' + timed + (timed === 1 ? ' sesión cronometrada' : ' sesiones cronometradas') : 'Sin cronometrar') : ago == null ? 'Aún sin entrenos' : ago === 0 ? 'Último: hoy' : ago === 1 ? 'Último: ayer' : 'Último: hace ' + ago + ' días'}</span></div></div>`;
}

/* ================= preparación, estado y hábitos ================= */
const ZC = { verde: 'var(--done)', amarilla: '#FFD60A', roja: 'var(--hurt)' };
const STATUS = [['normal', 'Normal'], ['viaje', 'De viaje'], ['enfermo', 'Enfermo'], ['lesion', 'Lesión']];
function readiness(date, hist) {
  const s = session(date) || {}, st = hist ? 'normal' : ((mem.meta.get('status') || {}).data || {}).v || 'normal', why = [];
  let r = 100;
  const pen = { 5: 0, 4: 5, 3: 15, 2: 30, 1: 45 };
  if (s.sueno) { r -= pen[s.sueno]; if (s.sueno <= 2) why.push('has dormido mal'); }
  if (s.horas) { const hp = s.horas < 6 ? 20 : s.horas < 7 ? 10 : s.horas < 8 ? 4 : 0; r -= hp; if (hp >= 10) why.push('solo ' + s.horas + ' h de sueño'); }
  if (s.energia) { r -= pen[s.energia]; if (s.energia <= 2) why.push('poca energía'); }
  const pmax = Math.max(0, ...ZN().map(z => (painToday(date, z) || {}).v || 0)); if (pmax) { r -= pmax * 4; if (pmax >= 4) why.push('molestias de ' + pmax); }
  const wk = d => { let n = 0; for (let k = 0; k < 7; k++) n += ((idx().byDate.get(addDays(d, -k)) || []).filter(isWork)).length; return n; };
  const last7 = wk(addDays(date, -1)), avg = [1, 2, 3, 4].map(k => wk(addDays(date, -1 - 7 * k))).reduce((a, b) => a + b, 0) / 4;
  if (avg > 10 && last7 > avg * 1.3) { r -= 15; why.push('semana más cargada de lo normal'); }
  let streak = 0; for (let k = 1; k <= 7 && idx().byDate.has(addDays(date, -k)); k++) streak++; if (streak >= 3) { r -= 5 * (streak - 2); why.push(streak + ' días seguidos entrenando'); }
  if (st === 'enfermo') { r = Math.min(r, 30); why.unshift('estás enfermo'); } if (st === 'lesion') { r = Math.min(r, 45); why.unshift('estás lesionado'); }
  r = Math.max(5, Math.round(r));
  const zone = r >= 67 ? 'verde' : r >= 34 ? 'amarilla' : 'roja', verdict = st === 'enfermo' ? 'Descansa y recupérate' : st === 'lesion' ? 'Entrena alrededor de la lesión' : r >= 67 ? 'Listo para apretar' : r >= 34 ? 'Entrena normal' : 'Ve con calma hoy';
  const tip = st === 'enfermo' ? 'Hoy cuenta más dormir que entrenar. La racha está en pausa.' : st === 'lesion' ? 'Quita lo que moleste en Molestias y mantén el resto.' : r >= 67 ? 'Buen día para intentar subir peso.' : r >= 34 ? 'Sigue lo propuesto sin forzar las últimas series.' : 'Baja un escalón de peso o quita una serie por ejercicio.';
  return { r, zone, verdict, tip, why, st, asked: !!(s.sueno && s.energia && s.horas), has: !!(s.sueno && s.energia) };
}
function readyCard(date, check) {
  if (!shown('ready')) return check ? `<section class="card alert"><div class="g"><b>¿Alguna molestia hoy?</b></div><div class="acts"><button class="btn sm" data-a="nopain">Ninguna</button><button class="btn sm" data-a="painsheet">Anotar</button></div></section>` : '';
  const X = readiness(date), s = session(date) || {};
  const ask = (k, l) => `<div class="rq"><span>${l}</span><div class="seg c5">${[1, 2, 3, 4, 5].map(v => `<button class="btn${s[k] === v ? ' on' : ''}" data-a="sens" data-k="${k}" data-v="${v}" aria-pressed="${s[k] === v}" aria-label="${l} ${v} de 5">${v}</button>`).join('')}</div></div>`;
  const hrs = `<div class="rq"><span>Horas</span><div class="seg c5">${[[5, '5 o menos'], [6, '6'], [7, '7'], [8, '8'], [9, '9 o más']].map(([v, l]) => `<button class="btn${s.horas === v ? ' on' : ''}" data-a="sens" data-k="horas" data-v="${v}" aria-pressed="${s.horas === v}" aria-label="${l} horas de sueño">${v === 5 ? '≤5' : v === 9 ? '9+' : v}</button>`).join('')}</div></div>`;
  return `<section class="card rc"><div class="rtop">${X.has || X.st !== 'normal' ? gauge(X.r / 100, String(X.r), ZC[X.zone]) : gauge(0, '–', 'var(--gauge)')}<div><span class="gs">Preparación</span>${X.has || X.st !== 'normal' ? `<b class="rv">${esc(X.verdict)}</b><p>${esc(X.tip)}${X.why.length ? ' Influye: ' + esc(X.why.join(', ')) + '.' : ''}</p>` : '<b class="rv">¿Cómo llegas hoy?</b><p>Contesta sueño y energía y te digo cómo entrenar.</p>'}</div></div>
  ${X.asked ? '' : (s.horas ? '' : hrs) + (s.sueno ? '' : ask('sueno', 'Sueño')) + (s.energia ? '' : ask('energia', 'Energía'))}
  ${check ? `<div class="rq"><span>Molestias</span><div class="seg c2"><button class="btn" data-a="nopain">Ninguna</button><button class="btn" data-a="painsheet">Anotar</button></div></div>` : ''}
  ${X.st !== 'normal' || S.showSt ? `<div class="seg c4 rst" role="group" aria-label="Cómo estás esta semana">${STATUS.map(([k, l]) => `<button class="btn${X.st === k ? ' on' : ''}" data-a="status" data-v="${k}" aria-pressed="${X.st === k}">${l}</button>`).join('')}</div>` : '<button class="link rsl" data-a="showst">¿De viaje, enfermo o lesionado?</button>'}</section>`;
}
function habitsCard(date) {
  const L = R.habits || []; if (!L.length || !shown('habits')) return '';
  const on = new Set((((mem.meta.get('hab') || {}).data || {})[date]) || []), left = L.filter(h => !on.has(h)).length;
  return `<section class="card hab"><div class="gh" style="padding:14px 0 6px"><b>Hábitos de hoy</b><span class="gs">${left ? left + ' por hacer' : 'Todos hechos'}</span></div>
  ${L.map(h => `<button class="row" data-a="habit" data-n="${esc(h)}" aria-pressed="${on.has(h)}"><div class="g"><b>${esc(h)}</b></div><span class="hk${on.has(h) ? ' on' : ''}" aria-hidden="true"></span></button>`).join('')}</section>`;
}
function habitSheet() {
  const L = [...(R.habits || []), '', '', '', '', '', ''].slice(0, 6);
  openSheet(`<p class="big">Hábitos diarios</p><p class="sub" style="margin:2px 0 10px">Hasta 6. Aparecen en Hoy para marcarlos cada día. Deja vacío para quitar.</p>
  <form id="habform">${L.map((h, i) => `<input class="pw" name="h" maxlength="30" placeholder="${['Creatina', 'Agua, 2 litros', 'Proteína', 'Estirar 10 minutos', 'Dormir 8 horas', 'Pasos'][i]}" value="${esc(h)}" aria-label="Hábito ${i + 1}" style="margin-bottom:8px">`).join('')}
  <div style="display:flex;gap:8px;margin-top:8px"><button class="btn main" style="flex:1" type="submit">Guardar</button><button class="btn" type="button" data-a="sclose">Cancelar</button></div></form>`);
}
// Carga de las últimas 8 semanas con la banda de lo normal para ti (±20 % de tu media)
function loadTrend() {
  const t = today(), m0 = monday(t), W = Array.from({ length: 8 }, (_, k) => addDays(m0, -7 * (7 - k)));
  const v = W.map(m => { let n = 0; for (let k = 0; k < 7; k++) n += ((idx().byDate.get(addDays(m, k)) || []).filter(isWork)).length; return n; });
  const past = v.slice(0, 7).filter(x => x > 0); if (past.length < 3) return '';
  const avg = past.reduce((a, b) => a + b, 0) / past.length, lo = avg * .8, hi = avg * 1.2, max = Math.max(hi * 1.15, ...v), H = 96;
  const y = x => H - x / max * H, bw = 100 / 8;
  const bars = v.map((x, k) => { const c = x > hi ? 'var(--rec)' : x >= lo ? 'var(--gauge)' : 'var(--thumb)', h = Math.max(2, x / max * H);
    return `<rect x="${(k * bw + bw * .22).toFixed(2)}" y="${(H - h).toFixed(1)}" width="${(bw * .56).toFixed(2)}" height="${h.toFixed(1)}" rx="3" fill="${c}"${k === 7 ? ' opacity=".55"' : ''}><title>${esc(fdate(W[k], { day: 'numeric', month: 'short' }))}: ${x} series</title></rect>`; }).join('');
  const cur = v[7], word = cur > hi ? 'por encima de lo normal' : cur >= lo ? 'en tu rango normal' : 'por debajo de lo normal';
  return `<h2 class="sec">Carga, 8 semanas</h2><section class="card pad"><p class="sub" style="margin:0 0 10px">Series efectivas por semana. La franja es lo normal para ti: entre ${Math.round(lo)} y ${Math.round(hi)}. Esta semana vas ${word}${t !== addDays(m0, 6) ? ', y aún no ha terminado' : ''}.</p>
  <svg class="lt" viewBox="0 0 100 ${H}" preserveAspectRatio="none" width="100%" height="${H}" role="img" aria-label="Series por semana: ${v.join(', ')}"><rect x="0" y="${y(hi).toFixed(1)}" width="100" height="${(y(lo) - y(hi)).toFixed(1)}" fill="var(--fill)"/>${bars}</svg>
  <div class="ltx n"><span>${esc(fdate(W[0], { day: 'numeric', month: 'short' }))}</span><span>Esta semana</span></div></section>`;
}

/* ================= preparación en el tiempo y qué la mueve ================= */
function readyHist(n) {
  const t = today(), out = [];
  for (let k = n - 1; k >= 0; k--) { const d = addDays(t, -k), s = session(d); out.push(s && s.sueno && s.energia ? { d, r: readiness(d, true).r } : { d, r: null }); }
  return out;
}
function readyTrend() {
  const H = readyHist(30), pts = H.filter(x => x.r != null); if (pts.length < 3) return '';
  const h = 110, X = i => (i / 29 * 96 + 2).toFixed(2), Y = r => (h - 4 - r / 100 * (h - 8)).toFixed(1);
  const band = (a, b, c) => `<rect x="0" y="${Y(b)}" width="100" height="${(Y(a) - Y(b)).toFixed(1)}" fill="${c}" opacity=".12"/>`;
  let path = '', prev = false; H.forEach((x, i) => { if (x.r == null) { prev = false; return; } path += (prev ? 'L' : 'M') + X(i) + ' ' + Y(x.r); prev = true; });
  const dots = H.map((x, i) => x.r == null ? '' : `<line x1="${X(i)}" y1="${Y(x.r)}" x2="${X(i)}" y2="${Y(x.r)}" stroke="${ZC[x.r >= 67 ? 'verde' : x.r >= 34 ? 'amarilla' : 'roja']}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"><title>${esc(fdate(x.d, { day: 'numeric', month: 'short' }))}: ${x.r}</title></line>`).join('');
  const avg = Math.round(pts.reduce((a, b) => a + b.r, 0) / pts.length), z = c => pts.filter(x => (x.r >= 67 ? 'verde' : x.r >= 34 ? 'amarilla' : 'roja') === c).length;
  return `<h2 class="sec">Preparación, 30 días</h2><section class="card pad"><p class="sub" style="margin:0 0 10px">Media ${avg}. ${z('verde')} días en verde, ${z('amarilla')} en amarillo y ${z('roja')} en rojo. Solo cuentan los días que contestas sueño y energía.</p>
  <svg class="lt" viewBox="0 0 100 ${h}" preserveAspectRatio="none" width="100%" height="${h}" role="img" aria-label="Preparación de los últimos 30 días, media ${avg}">${band(67, 100, 'var(--done)')}${band(34, 67, '#FFD60A')}${band(0, 34, 'var(--hurt)')}<path d="${path}" fill="none" stroke="var(--ink)" stroke-opacity=".5" stroke-width="1" vector-effect="non-scaling-stroke"/>${dots}</svg>
  <div class="ltx n"><span>${esc(fdate(H[0].d, { day: 'numeric', month: 'short' }))}</span><span>Hoy</span></div></section>`;
}
// Qué hábitos van con mejor preparación al día siguiente. Es correlación, no prueba de causa.
function habitImpact() {
  const HB = (mem.meta.get('hab') || {}).data || {}, t = today(), rows = [];
  const next = []; for (let k = 1; k <= 120; k++) { const d = addDays(t, -k), n = addDays(d, 1), sn = session(n); if (sn && sn.sueno && sn.energia) next.push({ d, r: readiness(n, true).r }); }
  if (next.length < 6) return '';
  const cmp = (label, test) => { const a = next.filter(x => test(x.d) === true), b = next.filter(x => test(x.d) === false);
    if (a.length < 3 || b.length < 3) return; const m = v => v.reduce((s, x) => s + x.r, 0) / v.length, diff = Math.round(m(a) - m(b)); rows.push({ label, diff, na: a.length, nb: b.length }); };
  for (const h of R.habits || []) cmp(h, d => (HB[d] || []).includes(h));
  cmp('Entrenar ese día', d => idx().byDate.has(d));
  if (!rows.length) return '';
  rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return `<h2 class="sec">Qué mueve tu preparación</h2><section class="card">${rows.map(x => `<div class="row"><div class="g"><b>${esc(x.label)}</b><small class="n">${x.na} días sí, ${x.nb} no</small></div><span class="v n ${x.diff > 0 ? 'ok' : x.diff < 0 ? 'hurt' : 'mut'}">${x.diff > 0 ? '+' : x.diff < 0 ? '−' : ''}${Math.abs(x.diff)}</span></div>`).join('')}
  <p class="sub" style="margin:8px 0 12px;font-size:var(--t1)">Diferencia de preparación al día siguiente entre los días que sí y los que no. Va junto, pero no demuestra que sea la causa.</p></section>`;
}

/* ================= cronómetro y resumen por periodos ================= */
const hms = ms => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return pad(h) + ':' + pad(m) + ':' + pad(x); };
function liveKcal(sets, mins) {
  if (!mins) return null; const bw = [...mem.body.values()].filter(b => b.kg).sort((a, b) => a.date < b.date ? 1 : -1)[0]; if (!bw) return null;
  const mets = sets.map(x => (mkOf(x.ex) || {}).met).filter(Boolean); if (!mets.length || mets.length < sets.length / 2) return null;
  return Math.round(mets.reduce((a, b) => a + b, 0) / mets.length * bw.kg * mins / 60);
}
const DONUT = { dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'], light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'] };
const MGROUP = m => /pecho/.test(m) ? 'Pecho' : /espalda|dorsal|trapecio/.test(m) ? 'Espalda' : /hombro/.test(m) ? 'Hombro' : /bíceps|tríceps|antebrazo/.test(m) ? 'Brazos' : /cuádriceps|femoral|glúteo|gemelo|aductor/.test(m) ? 'Pierna' : /abdomen|core|lumbar/.test(m) ? 'Core' : null;
function statsCard() {
  const per = S.per || 'week', t = today(), I = idx();
  const lookup = {}; Object.values(R.sessions).forEach(ss => ss.ex.forEach(e => { lookup[e.n] = e; if (e.alt) lookup[e.alt] = e; }));
  const cnt = (a, b) => { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) n += ((I.byDate.get(d) || []).filter(isWork)).length; return n; };
  let buckets, from, prevFrom, prevTo, word, wa;
  if (per === 'week') { from = monday(t); buckets = Array.from({ length: 7 }, (_, k) => { const d = addDays(from, k); return { l: 'LMXJVSD'[k], a: d, b: d }; });
    prevFrom = addDays(from, -7); prevTo = addDays(t, -7); word = 'la semana pasada'; wa = 'a la semana pasada'; }
  else if (per === 'month') { from = t.slice(0, 8) + '01'; const last = addDays(ymd(new Date(+t.slice(0, 4), +t.slice(5, 7), 1)), -1);
    buckets = []; for (let a = from, k = 1; a <= last; a = addDays(a, 7), k++) { const b = addDays(a, 6) > last ? last : addDays(a, 6); buckets.push({ l: 'S' + k, a, b }); }
    const pf = ymd(new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1)); prevFrom = pf; prevTo = addDays(pf, +t.slice(8) - 1); word = 'el mes pasado'; wa = 'al mes pasado'; }
  else { from = t.slice(0, 4) + '-01-01'; buckets = Array.from({ length: 12 }, (_, k) => { const a = t.slice(0, 4) + '-' + pad(k + 1) + '-01', b = addDays(ymd(new Date(+t.slice(0, 4), k + 1, 1)), -1); return { l: 'EFMAMJJASOND'[k], a, b }; });
    prevFrom = (+t.slice(0, 4) - 1) + '-01-01'; prevTo = (+t.slice(0, 4) - 1) + t.slice(4); word = 'el año pasado'; wa = 'al año pasado'; }
  const vals = buckets.map(x => x.a > t ? null : cnt(x.a, x.b > t ? t : x.b)), total = vals.reduce((a, v) => a + (v || 0), 0), prev = cnt(prevFrom, prevTo);
  const dp = prev ? Math.round((total - prev) / prev * 100) : null;
  // gráfica de línea con el pico marcado
  const known = vals.map((v, k) => ({ v, k })).filter(x => x.v != null), max = Math.max(1, ...known.map(x => x.v)), H = 120, n = buckets.length;
  const X = k => (k / (n - 1) * 92 + 4), Y = v => H - 12 - v / max * (H - 30);
  const line = known.map((x, i) => (i ? 'L' : 'M') + X(x.k).toFixed(2) + ' ' + Y(x.v).toFixed(1)).join('');
  const area = known.length > 1 ? line + `L${X(known[known.length - 1].k).toFixed(2)} ${H - 12}L${X(known[0].k).toFixed(2)} ${H - 12}Z` : '';
  const peak = known.reduce((a, x) => !a || x.v > a.v ? x : a, null);
  const dots = known.map(x => `<line x1="${X(x.k).toFixed(2)}" y1="${Y(x.v).toFixed(1)}" x2="${X(x.k).toFixed(2)}" y2="${Y(x.v).toFixed(1)}" stroke="${x === peak ? 'var(--gauge)' : 'var(--card)'}" stroke-width="${x === peak ? 10 : 6}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${x === peak ? '' : `<line x1="${X(x.k).toFixed(2)}" y1="${Y(x.v).toFixed(1)}" x2="${X(x.k).toFixed(2)}" y2="${Y(x.v).toFixed(1)}" stroke="var(--gauge)" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`}`).join('');
  const chart = known.length > 1 ? `<div class="pchart"><svg viewBox="0 0 100 ${H}" preserveAspectRatio="none" width="100%" height="${H}" aria-hidden="true"><defs><linearGradient id="pg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--gauge)" stop-opacity=".28"/><stop offset="1" stop-color="var(--gauge)" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#pg)"/><path d="${line}" fill="none" stroke="var(--gauge)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${dots}</svg>${peak && peak.v ? `<span class="pk n" style="left:${X(peak.k).toFixed(1)}%;top:${(Y(peak.v) - 30).toFixed(0)}px">${peak.v}</span>` : ''}
    <div class="px">${buckets.map(x => `<span>${x.l}</span>`).join('')}</div></div>` : '';
  // reparto por grupo muscular
  const grp = {}; for (let d = from; d <= t; d = addDays(d, 1)) for (const x of (I.byDate.get(d) || []).filter(isWork)) { const e = lookup[x.ex], mk = mkOf(x.ex), m = e && e.m ? e.m : mk && mk.prim[0] ? mk.prim[0].toLowerCase() : ''; const g = MGROUP(m) || 'Otros'; grp[g] = (grp[g] || 0) + 1; }
  const G = Object.entries(grp).sort((a, b) => b[1] - a[1]), top = G.slice(0, 6), rest = G.slice(6).reduce((a, x) => a + x[1], 0), parts = rest ? [...top, ['Otros', rest]] : top, gsum = parts.reduce((a, x) => a + x[1], 0);
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', cols = [...DONUT[theme], 'var(--thumb)'];
  let acc = 0; const C = 2 * Math.PI * 38, arcs = parts.map(([, v], k) => { const len = v / gsum * C, gap = parts.length > 1 ? 2.5 : 0, a = `<circle cx="50" cy="50" r="38" fill="none" stroke="${cols[k]}" stroke-width="14" stroke-dasharray="${Math.max(0, len - gap).toFixed(2)} ${(C - Math.max(0, len - gap)).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" transform="rotate(-90 50 50)"/>`; acc += len; return a; }).join('');
  const donut = gsum ? `<h2 class="ps">Reparto por grupo</h2><div class="dn"><div class="dnc"><svg viewBox="0 0 100 100" aria-hidden="true">${arcs}</svg><b class="n"><span>${Math.round(parts[0][1] / gsum * 100)}<small>%</small></span></b></div>
    <ul>${parts.map(([g, v], k) => `<li><i style="background:${cols[k]}"></i><span>${esc(g)}</span><b class="n">${Math.round(v / gsum * 100)} %</b></li>`).join('')}</ul></div>` : '';
  // ideas clave
  const ins = [];
  if (dp != null && Math.abs(dp) >= 5) ins.push(dp > 0 ? { t: `Estás más activo ${per === 'week' ? 'esta semana' : per === 'month' ? 'este mes' : 'este año'}`, s: `+${dp} % series que ${word} a estas alturas.` } : { t: `Vas por debajo de ${word}`, s: `${-dp} % menos series a estas alturas. Aún puedes recuperarlo.` });
  let rc = 0; for (const name of new Set(all('sets').filter(x => x.date >= from && isWork(x)).map(x => x.ex))) { const hs = history(name, '9999'); let best = 0; hs.forEach(h => { const v = bestE1(h.sets); if (v > best + .01) { if (best && h.date >= from) rc++; best = v; } }); }
  if (rc) ins.push({ t: `${rc} ${rc === 1 ? 'récord' : 'récords'} ${per === 'week' ? 'esta semana' : per === 'month' ? 'este mes' : 'este año'}`, s: 'Mira cuáles en la ficha de cada ejercicio.' });
  if (G.length >= 3) { const low = G[G.length - 1]; if (low[0] !== 'Otros' && low[1] / gsum < .08) ins.push({ t: `Lo que menos trabajas: ${low[0].toLowerCase()}`, s: `${Math.round(low[1] / gsum * 100)} % de tus series.` }); }
  const insH = ins.length ? `<h2 class="ps">Claves</h2>${ins.slice(0, 3).map(x => `<div class="ins"><b>${esc(x.t)}</b><span>${esc(x.s)}</span></div>`).join('')}` : '';
  return `<section class="card pad pstats"><div class="seg c3" role="group" aria-label="Periodo">${[['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']].map(([k, l]) => `<button class="btn${per === k ? ' on' : ''}" data-a="per" data-v="${k}" aria-pressed="${per === k}">${l}</button>`).join('')}</div>
  <span class="gs">Series efectivas</span><b class="hero n">${nf(total, 0)}</b>${dp != null ? `<span class="dl n ${dp >= 0 ? 'ok' : 'mut'}">${dp >= 0 ? '↑ +' + dp : '↓ ' + -dp} % frente ${wa}</span>` : ''}
  ${chart}${insH}${donut}</section>`;
}

function weekMini(date) {
  if (!shown('week')) return '';
  const W = weekInfo(date); let planned = 0, doneN = 0;
  for (const d of W.days) { const c = codeFor(d); if (c && R.sessions[c]) planned += R.sessions[c].ex.reduce((a, e) => a + setsDay(e, d), 0); doneN += ((idx().byDate.get(d) || []).filter(isWork)).length; }
  const load = planned ? doneN / planned : 0, X = xpStats(), lv = levelOf(X.xp), left = Math.max(0, W.goal - W.count);
  const msg = W.paused && left ? 'Semana en pausa: tu racha no se rompe.' : !left ? 'Semana cumplida.' : W.streak ? `${left === 1 ? 'Un entreno más' : left + ' entrenos más'} y la racha sube a ${W.streak + 1}.` : `Te faltan ${left} para cumplir la semana.`;
  const cell = (g, l) => `<div>${g}<span>${l}</span></div>`;
  return `<button class="card wk" data-a="gotab" data-t="semana"><span class="gh"><b>Esta semana</b>${ARROW}</span><div class="wkg">
    ${cell(gauge(load, Math.round(load * 100) + '<small>%</small>', 'ramp'), 'Carga')}${cell(gauge(W.count / W.goal, W.count + '<small>/' + W.goal + '</small>', 'var(--gauge)'), 'Entrenos')}
    ${cell('<i class="wki n">' + W.streak + '</i>', W.streak === 1 ? 'Semana de racha' : 'Semanas de racha')}${shown('level') ? cell('<i class="wki n">' + lv.L + '</i>', 'Nivel, ' + nf(lv.to - X.xp, 0) + ' XP más') : cell('<i class="wki n">' + nf(doneN, 0) + '</i>', 'Series hechas')}</div>
    <span class="wkm">${msg}</span></button>`;
}

/* ================= Salud del iPhone mediante un atajo ================= */
// El atajo copia «entreno-salud;AAAA-MM-DD;pasos;kcal» y la app lo lee del portapapeles al tocar el botón. Nada pasa por ningún servidor.
function parseHealth(tx) {
  const m = /entreno-salud;(\d{4}-\d{2}-\d{2});([\d.,]+);([\d.,]+)/.exec(String(tx || '')); if (!m || !isDate(m[1])) return null;
  const n = v => Math.round(parseFloat(v.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')));
  const steps = n(m[2]), kcal = n(m[3]); if (!isNum(steps, 0, 200000) || !isNum(kcal, 0, 20000) || m[1] > today() || m[1] < addDays(today(), -14)) return null;
  return { date: m[1], steps, kcal };
}
async function saveHealth(h) { const H = { ...((mem.meta.get('health') || {}).data || {}) }; H[h.date] = { steps: h.steps, kcal: h.kcal };
  for (const k of Object.keys(H)) if (k < addDays(today(), -400)) delete H[k]; await put('meta', { id: 'health', data: H }); }
function healthCard(date) {
  if (!shown('health')) return '';
  const H = (mem.meta.get('health') || {}).data || {}, h = H[date], wk = Array.from({ length: 7 }, (_, k) => H[addDays(date, -1 - k)]).filter(x => x && x.steps != null);
  const avg = wk.length ? Math.round(wk.reduce((a, x) => a + x.steps, 0) / wk.length) : null, gym = summary(date);
  if (!h && !Object.keys(H).length) return `<section class="card alert hl"><div class="g"><b>Pasos y calorías de Salud</b><small>Con un atajo de iPhone los traes aquí en un toque.</small></div><div class="acts"><button class="btn main sm" data-a="hhelp">Configurar</button></div></section>`;
  return `<section class="card act"><div class="gh"><b>Actividad de hoy</b><button class="link" data-a="hhelp" aria-label="Cómo funciona">Ayuda</button></div>
  <div class="actg"><div><span>Pasos</span><b class="n">${h && h.steps != null ? nf(h.steps, 0) : '–'}</b><small class="n">${avg != null ? 'Media 7 días: ' + nf(avg, 0) : ''}</small></div><div><span>Energía activa</span><b class="n">${h && h.kcal != null ? nf(h.kcal, 0) + '<small> kcal</small>' : '–'}</b><small class="n">${gym && gym.kcal ? 'Gimnasio: unas ' + gym.kcal + ' kcal más' : ''}</small></div></div>
  <button class="btn wide" data-a="hpaste">Traer de Salud</button></section>`;
}
function healthSheet(msg) {
  const h = ((mem.meta.get('health') || {}).data || {})[today()] || {};
  openSheet(`<p class="big">Pasos y calorías de Salud</p>
  <p class="sub" style="margin:2px 0 12px">Una app web no puede leer Salud, pero un atajo sí. Lo creas una vez en la app Atajos y luego, al ejecutarlo, copia tus datos de hoy para que Entreno los lea. No pasa por ningún servidor.</p>
  <ol class="steps">
    <li>En Atajos, crea un atajo nuevo y llámalo <b>Salud a Entreno</b>.</li>
    <li>Añade <b>Buscar muestras de salud</b>: tipo <b>Pasos</b>, fecha de inicio <b>es hoy</b>. Luego <b>Calcular estadísticas</b> con <b>Suma</b>.</li>
    <li>Repite con tipo <b>Energía activa</b>, también con <b>Suma</b>.</li>
    <li>Añade <b>Texto</b> y escribe <code>entreno-salud;</code> seguido de la <b>Fecha actual</b> con formato personalizado <code>yyyy-MM-dd</code>, otro <code>;</code>, la suma de pasos, <code>;</code> y la suma de energía.</li>
    <li>Añade <b>Copiar al portapapeles</b>.</li>
    <li>Ejecútalo cuando quieras (o con una automatización a las 21:00), abre Entreno y toca <b>Traer de Salud</b>.</li>
  </ol>
  <p class="lbl" style="margin:14px 0 6px">O escríbelos a mano</p>
  <form id="healthform"><div class="meas"><label><span>Pasos</span><input class="pw" name="steps" inputmode="numeric" value="${h.steps ?? ''}"></label><label><span>Energía activa, kcal</span><input class="pw" name="kcal" inputmode="numeric" value="${h.kcal ?? ''}"></label></div>
  ${msg ? `<p class="hurt" style="margin:8px 0 0;font-size:var(--t1)">${esc(msg)}</p>` : ''}
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn main" style="flex:1" type="submit">Guardar</button><button class="btn" type="button" data-a="sclose">Cerrar</button></div></form>`);
}

/* ================= importar de Strong o Hevy (CSV) ================= */
function csvRows(tx) {
  tx = tx.replace(/^\uFEFF/, ''); const first = tx.split('\n', 1)[0], sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < tx.length; i++) { const c = tx[i];
    if (q) { if (c === '"') { if (tx[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && tx[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; if (rows.length > 60001) break; } else cell += c; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, ene: 1, abr: 4, ago: 8, dic: 12 };
function csvDate(v) {
  v = String(v || '').trim(); let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(v);
  if (m) return { d: `${m[1]}-${m[2]}-${m[3]}`, t: m[4] ? `${m[1]}-${m[2]}-${m[3]}T${pad(+m[4])}:${m[5]}:00` : '' };
  m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})(?:,? (\d{1,2}):(\d{2}))?/.exec(v); if (m && MON[m[2].toLowerCase()]) { const d = `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(+m[1])}`; return { d, t: m[4] ? `${d}T${pad(+m[4])}:${m[5]}:00` : '' }; }
  return null;
}
async function importCSV(tx) {
  const R0 = csvRows(tx); if (R0.length < 2) fail('CSV vacío.');
  const H = R0[0].map(h => h.trim().toLowerCase()), col = (...n) => H.findIndex(h => n.includes(h));
  const cD = col('date', 'start_time', 'fecha'), cE = col('exercise name', 'exercise_title', 'ejercicio'), cO = col('set order', 'set_index'), cR = col('reps', 'repeticiones'),
    cK = col('weight', 'weight_kg', 'weight (kg)', 'peso'), cL = col('weight_lbs', 'weight (lbs)'), cT = col('set_type'), cS = col('seconds', 'duration_seconds'), cX = col('distance', 'distance_km');
  if (cD < 0 || cE < 0 || cR < 0) throw new Error('CSV: no reconozco las columnas. Exporta desde Strong o Hevy.');
  const have = new Set(all('sets').map(x => x.date + '|' + x.ex)), out = [], counter = {}; let skipped = 0;
  for (const r of R0.slice(1)) {
    const dd = csvDate(r[cD]), ex = String(r[cE] || '').trim().slice(0, 80); if (!dd || !ex || dd.d > today()) { skipped++; continue; }
    const typ = cT >= 0 ? String(r[cT] || '').toLowerCase() : '', ordRaw = cO >= 0 ? String(r[cO] || '').trim() : '';
    const warm = /warm/.test(typ) || /^w$/i.test(ordRaw), key = dd.d + '|' + ex; counter[key] = (counter[key] || 0) + 1;
    const order = warm ? 100 + counter[key] : (parseInt(ordRaw) > 0 ? Math.min(99, parseInt(ordRaw) + (cT >= 0 && /^\d+$/.test(ordRaw) && +ordRaw === 0 ? 1 : 0)) : counter[key]);
    const num = v => { const x = parseFloat(String(v || '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
    let kg = cK >= 0 ? num(r[cK]) : 0; if (!kg && cL >= 0) kg = num(r[cL]) * .45359237; kg = Math.round(kg * 100) / 100;
    let reps = Math.round(num(r[cR])); const secs = cS >= 0 ? num(r[cS]) : 0;
    if (!reps && ((cX >= 0 && num(r[cX]) > 0) || secs >= 300)) { skipped++; continue; }   // cardio: no cuenta como series de fuerza
    if (!reps) reps = Math.round(secs);
    if (!(kg >= 0 && kg <= 1000 && reps > 0 && reps <= 3600)) { skipped++; continue; }
    if (have.has(dd.d + '|' + ex)) { skipped++; continue; }   // ese ejercicio ese día ya está: no se duplica
    out.push({ id: ('csv-' + dd.d + '-' + order + '-' + hashStr(ex)).slice(0, 80), date: dd.d, ex, order, t: warm ? 'w' : /drop/.test(typ) ? 'd' : /fail/.test(typ) ? 'f' : undefined, kg, reps, ts: dd.t });
    if (out.length > 50000) break;
  }
  out.forEach(x => have.add(x.date + '|' + x.ex));
  if (!out.length) throw new Error(skipped ? 'CSV: todo lo del archivo ya estaba o no es válido.' : 'CSV sin series.');
  const clean = cleanData({ sets: out }).sets; await putMany('sets', clean);
  const days = new Set(clean.map(x => x.date)); toast(`Importadas ${nf(clean.length, 0)} series de ${days.size} días.${skipped ? ' ' + skipped + ' ya estaban o no valían.' : ''}`); render();
}
const hashStr = t => { let h = 2166136261; for (const c of t) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

/* ================= mapa muscular ================= */
// Cuerpo esquemático propio, de frente y de espaldas. Cada forma es un músculo de la app.
const BODY_F = { 'hombro anterior': ['M27 35 Q31 31 37 33 L36 42 Q30 44 26 42 Z'], 'hombro lateral': ['M24 37 Q26 33 28 34 L27 44 Q23 44 23 41 Z'],
  pecho: ['M49 34 L38 34 Q35 38 35 45 Q38 52 49 52 Z'], 'bíceps': ['M26 45 L31 45 Q32 55 29 62 L24 62 Q22 54 26 45 Z'],
  abdomen: ['M43 54 L49 54 L49 82 L44 80 Q41 68 43 54 Z', 'M37 55 L42 55 Q40 68 42 80 L38 77 Q35 66 37 55 Z'], 'cuádriceps': ['M36 89 L48 92 Q48 112 45 127 L39 129 Q33 113 36 89 Z'],
  gemelo: ['M37 136 L44 136 Q44 152 42 166 L39 166 Q35 151 37 136 Z'] };
const BODY_B = { 'trapecio': ['M50 26 L41 33 L50 50 Z'], 'hombro posterior': ['M26 37 Q30 32 37 34 L36 43 Q29 45 25 42 Z'], espalda: ['M49 52 L40 36 L36 44 Q36 58 41 66 L49 72 Z'],
  'tríceps': ['M25 45 L31 45 Q32 55 29 62 L24 62 Q21 54 25 45 Z'], lumbar: ['M44 70 L49 74 L49 83 L43 82 Q42 76 44 70 Z'], 'glúteo': ['M49 86 L38 85 Q34 92 37 100 Q43 104 49 101 Z'],
  femoral: ['M37 104 L48 104 Q48 118 45 130 L39 131 Q34 118 37 104 Z'], gemelo: ['M36 136 L45 136 Q46 150 43 164 L39 165 Q34 150 36 136 Z'] };
const BODY_BASE = ['M41 4 Q50 -1 59 4 Q61 16 55 24 L55 29 L45 29 L45 24 Q39 16 41 4 Z', 'M23 63 L29 63 Q27 76 23 90 L18 89 Q19 76 23 63 Z', 'M17 91 L23 91 L22 99 L16 98 Z', 'M40 86 L60 86 L58 92 L42 92 Z', 'M37 168 L43 168 L44 176 L35 176 Z'];
const mirror = d => d.replace(/([MLQZ])([^MLQZ]*)/g, (all, c, nums) => c + nums.replace(/(-?[\d.]+) (-?[\d.]+)/g, (m, x, y) => (100 - x).toFixed(1).replace(/\.0$/, '') + ' ' + y));
// Miniatura del músculo que trabaja un ejercicio, para reconocerlo de un vistazo en la lista
function muscleThumb(ex) {
  const m = ex && ex.m; if (!m) return ''; const B = BODY_F[m] ? BODY_F : BODY_B[m] ? BODY_B : null; if (!B) return '';
  const low = ['cuádriceps', 'femoral', 'glúteo', 'gemelo'].includes(m), two = d => `<path d="${d}"/><path d="${mirror(d)}"/>`;
  const rest = Object.entries(B).filter(([k]) => k !== m).flatMap(([, ds]) => ds).map(two).join('') + BODY_BASE.map(two).join('');
  return `<span class="mth" aria-hidden="true"><svg viewBox="${low ? '14 82 72 72' : '14 18 72 72'}"><g>${rest}</g><g class="on">${B[m].map(two).join('')}${ex.m2 && B[ex.m2] ? `<g class="m2">${B[ex.m2].map(two).join('')}</g>` : ''}</g></svg></span>`;
}
function muscleMap(end) {
  if (!shown('map')) return '';
  const mode = S.mmode || 'vol', t = end || today(), I = idx(), lookup = {};
  Object.values(R.sessions).forEach(ss => ss.ex.forEach(e => { lookup[e.n] = e; if (e.alt) lookup[e.alt] = e; }));
  const vol = {}, last = {};
  for (const d of [...I.byDate.keys()].filter(d => d >= addDays(t, -30) && d <= t).sort()) for (const x of I.byDate.get(d).filter(isWork)) {
    const e = lookup[x.ex], mk = mkOf(x.ex); const ms = e ? [[e.m, 1], [e.m2, .5]] : mk ? mk.prim.map(m => [m.toLowerCase(), 1]) : [];
    for (const [m0, w] of ms) { if (!m0) continue; const m = m0 === 'trapecio' ? 'trapecio' : m0; if (d >= addDays(t, -6)) vol[m] = (vol[m] || 0) + w; if (w === 1) last[m] = d; }
  }
  const mine = new Set(Object.values(R.sessions).flatMap(ss => ss.ex.flatMap(e => [e.m, e.m2]).filter(Boolean)));
  const lvl = m => { if (mode === 'vol') { const v = vol[m] || 0; return v ? Math.min(1, .25 + v / 16) : 0; }
    const ago = last[m] ? dayDiff(last[m], t) : 99; if (mode === 'rec') return ago <= 0 ? 1 : ago === 1 ? .7 : ago === 2 ? .4 : 0; return ago >= 8 && mine.has(m) ? 1 : 0; };
  const col = mode === 'vol' ? 'var(--gauge)' : mode === 'rec' ? 'var(--rec)' : 'var(--thumb)';
  const fig = (B, label) => { const parts = Object.entries(B).map(([m, ds]) => { const l = lvl(m), f = l ? `fill="${col}" fill-opacity="${(.25 + l * .75).toFixed(2)}"` : 'fill="var(--fill)"';
      return ds.map(d => `<path d="${d}" ${f}/><path d="${mirror(d)}" ${f}/>`).join('').replace(/<path /, `<path data-m="${esc(m)}" `); }).join('');
    const base = BODY_BASE.map(d => `<path d="${d}" fill="var(--fill)"/>` + (d.startsWith('M41 4') || d.startsWith('M40 86') ? '' : `<path d="${mirror(d)}" fill="var(--fill)"/>`)).join('');
    return `<figure><svg viewBox="12 -2 76 182" aria-hidden="true">${base}${parts}</svg><figcaption>${label}</figcaption></figure>`; };
  const names = Object.keys({ ...BODY_F, ...BODY_B }).filter(m => mode !== 'off' || mine.has(m)), lit = names.filter(m => lvl(m) > 0);
  const desc = mode === 'vol' ? (lit.length ? 'Más intenso cuantas más series en los últimos 7 días.' : 'Sin series en los últimos 7 días.')
    : mode === 'rec' ? (lit.length ? (t === today() ? 'Entrenado en las últimas 48 horas: aún se está recuperando.' : 'Entrenado en los dos últimos días de esa semana.') : 'Nada en recuperación: todo listo.') : (lit.length ? 'Sin entrenar desde hace más de una semana.' : 'Has trabajado todo en la última semana.');
  return `<h2 class="sec">Mapa muscular</h2><section class="card pad mmap"><div class="seg c3" role="group" aria-label="Qué mostrar">${[['vol', 'Volumen'], ['rec', 'Recuperando'], ['off', 'Sin trabajar']].map(([k, l]) => `<button class="btn${mode === k ? ' on' : ''}" data-a="mmode" data-v="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>
  <div class="figs" role="img" aria-label="${esc(desc + (lit.length ? ' ' + lit.map(cap).join(', ') + '.' : ''))}">${fig(BODY_F, 'Frente')}${fig(BODY_B, 'Espalda')}</div>
  <p class="sub" style="margin:8px 0 0">${desc}${lit.length && mode !== 'vol' ? ' ' + esc(lit.map(cap).join(', ')) + '.' : ''}</p></section>`;
}

/* ================= total movido ================= */
function liftedTotal() {
  const I = idx(), key = 'tot'; let v = I.hist.get(key); if (v == null) { v = 0; for (const x of all('sets')) if (isWork(x)) v += (+x.kg || 0) * (+x.reps || 0); I.hist.set(key, v); }
  if (!v) return ''; const t = v / 1000; return `Has movido ${nf(t >= 100 ? Math.round(t) : t, t >= 100 ? 0 : 1)} toneladas en total. `;
}

/* ================= qué mostrar ================= */
function modsSheet() {
  openSheet(`<p class="big">Qué mostrar</p><p class="sub" style="margin:2px 0 10px">Oculta lo que no uses. Los datos no se borran: si lo vuelves a mostrar, sigue ahí.</p>
  <div class="card mods">${MODS.map(([k, l, d]) => `<button class="row" data-a="mod" data-k="${k}" role="switch" aria-checked="${shown(k)}"><div class="g"><b>${l}</b><small>${d}</small></div><span class="sw${shown(k) ? ' on' : ''}" aria-hidden="true"></span></button>`).join('')}</div>
  <button class="btn wide" data-a="sclose">Listo</button>`);
}

/* ================= catálogo de MoveKit para la rutina ================= */
const CATM = [['Pecho', 'pecho'], ['Espalda', 'espalda'], ['Hombros', 'hombro lateral'], ['Bíceps', 'bíceps'], ['Tríceps', 'tríceps'], ['Cuádriceps', 'cuádriceps'], ['Isquiotibiales', 'femoral'], ['Glúteos', 'glúteo'], ['Pantorrillas', 'gemelo'], ['Aductores', 'aductor'], ['Core', 'abdomen']];
function fromCatalog(c) {
  const m = (CATM.find(([k]) => c.prim.includes(k)) || [, 'pecho'])[1], q = c.equip;
  const inc = q.some(x => ['Barra', 'Máquina', 'Polea', 'Landmine', 'Disco'].includes(x)) ? 2.5 : q.includes('Mancuerna') || q.includes('Kettlebell') ? 2 : 1;
  return { n: c.name.slice(0, 80), m, sets: 3, lo: c.comp ? 6 : 10, hi: c.comp ? 10 : 15, rest: c.comp ? 150 : 90, inc, unit: 'reps' };
}
const fold = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function catList() {
  const q = fold(S.catQ || '').trim(), M = S.catM, L = (MKA || []).filter(c => (!M || c.prim.includes(M)) && (!q || fold(c.name + ' ' + c.equip.join(' ')).includes(q)));
  if (!L.length) return '<p class="empty">Nada con eso. Prueba con otra palabra o quita el filtro.</p>';
  return L.slice(0, 40).map(c => `<button class="row" data-a="catpick" data-s="${esc(c.slug)}"><div class="g"><b>${esc(c.name)}</b><small>${esc(c.prim.join(', '))}, ${esc(c.equip.join(', '))}</small></div><span class="v">${c.comp ? 'Compuesto' : 'Aislado'}</span></button>`).join('') + (L.length > 40 ? `<p class="sub" style="margin:8px 4px 4px">Y ${L.length - 40} más. Escribe para afinar.</p>` : '');
}
function catSheet() {
  openSheet(`<p class="big">Catálogo de ejercicios</p><p class="sub" style="margin:2px 0 10px">${(MKA || []).length} ejercicios de gimnasio. Al elegir uno se rellenan el músculo, las series y las repeticiones; luego puedes cambiarlos.</p>
  <input class="pw" id="catq" type="search" placeholder="Buscar: press, remo, polea…" value="${esc(S.catQ || '')}" aria-label="Buscar ejercicio" autocomplete="off">
  <div class="chipsel" role="group" aria-label="Filtrar por músculo">${CATM.map(([k]) => `<button class="chip${S.catM === k ? ' on' : ''}" data-a="catm" data-v="${k}" aria-pressed="${S.catM === k}">${k}</button>`).join('')}</div>
  <div class="card catl" id="catlist">${catList()}</div><p class="credit">${MK_CREDIT}</p>
  <button class="btn wide" data-a="catback">Volver</button>`);
}

/* ================= ritmo del peso ================= */
function weightPace(bs, goal) {
  const t = today(), endD = bs.length ? bs[bs.length - 1].date : t, pick = n => bs.filter(b => b.date >= addDays(endD, -n)), ok = v => v.length >= 3 && dayDiff(v[0].date, v[v.length - 1].date) >= 7, w = ok(pick(28)) ? pick(28) : pick(56), wl = ok(pick(28)) ? 4 : 8; if (w.length < 3 || dayDiff(w[0].date, w[w.length - 1].date) < 7) return '<p class="sub pace">Con 3 pesos en al menos una semana te digo a qué ritmo vas.</p>';
  const xs = w.map(b => dayDiff(w[0].date, b.date)), ys = w.map(b => b.kg), n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.max(1e-9, xs.reduce((a, x) => a + (x - mx) ** 2, 0)), wk = slope * 7, cur = ys[n - 1];
  const pct = Math.abs(wk) / cur * 100, rate = Math.abs(wk) < .05 ? 'Estable' : `${wk > 0 ? '+' : '−'}${nf(Math.abs(wk), 2)} kg por semana`;
  let eta = '';
  if (goal && Math.abs(cur - goal) > .2) { const need = goal - cur;
    if (Math.abs(wk) >= .05 && Math.sign(need) === Math.sign(wk)) { const weeks = need / wk; eta = weeks > 104 ? 'A este ritmo tardarías más de dos años en llegar.' : `A este ritmo llegas a ${nf(goal, 1)} kg hacia el ${esc(fdate(addDays(t, Math.round(weeks * 7)), { day: 'numeric', month: 'long' }))}.`; }
    else eta = Math.abs(wk) < .05 ? `Para llegar a ${nf(goal, 1)} kg tendrías que ${need < 0 ? 'bajar' : 'subir'}.` : `Vas en dirección contraria a tu objetivo de ${nf(goal, 1)} kg.`; }
  else if (goal) eta = 'Estás en tu objetivo.';
  return `<div class="pace"><div><span>Ritmo, ${endD >= addDays(t, -7) ? 'últimas ' + wl + ' semanas' : wl + ' semanas hasta el ' + esc(fdate(endD, { day: 'numeric', month: 'short' }))}</span><b class="n">${rate}</b>${Math.abs(wk) >= .05 ? `<small class="n">${nf(pct, 1)} % de tu peso por semana</small>` : ''}</div>${eta ? `<p>${eta}</p>` : ''}</div>`;
}

/* ================= fotos de progreso (solo en este dispositivo) ================= */
const PURL = new Map();
const purl = p => { let u = PURL.get(p.id); if (!u && p.blob instanceof Blob) { u = URL.createObjectURL(p.blob); PURL.set(p.id, u); } return u || ''; };
async function addPhoto(file) {
  if (!/^image\//.test(file.type) || file.size > 40e6) throw new Error('foto');
  const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); if (!blob) throw new Error('foto');
  const id = today() + '-' + Date.now().toString(36); await put('photos', { id, date: today(), blob, w: c.width, h: c.height });
}
const photos = () => all('photos').filter(p => p.blob instanceof Blob && isDate(p.date)).sort((a, b) => a.id < b.id ? -1 : 1);
function photosCard() {
  if (!shown('photos')) return ''; const P = photos();
  return `<h2 class="sec">Fotos de progreso</h2><section class="card pad"><p class="sub" style="margin:0 0 12px">Se quedan solo en este dispositivo: no van en las copias ni en la nube.</p>
  ${P.length ? `<div class="phg">${P.slice().reverse().slice(0, 9).map(p => `<button class="ph" data-a="phview" data-id="${esc(p.id)}" aria-label="Foto del ${esc(fdate(p.date))}"><img src="${purl(p)}" alt=""><small>${esc(fdate(p.date, { day: 'numeric', month: 'short' }))}</small></button>`).join('')}</div>` : ''}
  <div class="g2" style="margin-top:12px"><label class="btn main" style="display:grid;place-items:center">Añadir foto<input type="file" accept="image/*" id="phin" hidden></label><button class="btn" data-a="phcmp"${P.length < 2 ? ' disabled' : ''}>Comparar</button></div></section>`;
}
function photoSheet(id) {
  const p = photos().find(x => x.id === id); if (!p) return dismissSheet();
  openSheet(`<p class="big">${esc(cap(fdate(p.date)))}</p><img class="phbig" src="${purl(p)}" alt="Foto de progreso del ${esc(fdate(p.date))}">
  <div style="display:flex;gap:8px;margin-top:12px"><button class="btn hurt" data-a="phdel" data-id="${esc(p.id)}" style="flex:1">Borrar foto</button><button class="btn" data-a="sclose">Cerrar</button></div>`);
}
function cmpSheet() {
  const P = photos(); if (P.length < 2) return dismissSheet();
  const c = S.cmp && P.some(x => x.id === S.cmp.a) && P.some(x => x.id === S.cmp.b) ? S.cmp : { a: P[0].id, b: P[P.length - 1].id }, A = P.find(x => x.id === c.a), B = P.find(x => x.id === c.b);
  const opt = sel => P.map(p => `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(fdate(p.date, { day: 'numeric', month: 'short', year: 'numeric' }))}</option>`).join('');
  openSheet(`<p class="big">Antes y después</p><div class="g2" style="margin:10px 0"><label class="fld"><span>Antes</span><select id="cmpa">${opt(c.a)}</select></label><label class="fld"><span>Después</span><select id="cmpb">${opt(c.b)}</select></label></div>
  <div class="phc" style="aspect-ratio:${B.w}/${B.h}"><img src="${purl(B)}" alt="Después, ${esc(fdate(B.date))}"><img id="cmptop" src="${purl(A)}" alt="Antes, ${esc(fdate(A.date))}" style="clip-path:inset(0 50% 0 0)"><i id="cmpk" style="left:50%"></i></div>
  <input type="range" id="cmpr" min="0" max="100" value="50" aria-label="Deslizar entre antes y después" style="width:100%;margin-top:12px">
  <p class="sub" style="text-align:center;margin:4px 0 0">${dayDiff(A.date, B.date)} días entre las dos</p><button class="btn wide" data-a="sclose" style="margin-top:10px">Cerrar</button>`);
}

// Series repetidas (mismo día, ejercicio, orden, peso y repeticiones), por ejemplo al importar un CSV y luego la copia.
// Solo se cuentan; se quitan cuando tú lo confirmas.
function dupSets() {
  const seen = new Set(), drop = [];
  for (const x of all('sets').sort((a, b) => (a.id.startsWith('csv-') ? 1 : 0) - (b.id.startsWith('csv-') ? 1 : 0))) {
    const k = [x.date, x.ex, x.order, +x.kg || 0, +x.reps || 0, x.t || ''].join('|'); if (seen.has(k)) drop.push(x.id); else seen.add(k); }
  return drop;
}
function dupCard() { const d = dupSets(); return d.length ? `<section class="card alert"><div class="g"><b>${d.length} series repetidas</b><small>Están dos veces el mismo día, con el mismo peso y repeticiones, seguramente por importar dos archivos.</small></div><div class="acts"><button class="btn main sm" data-a="dedupe">Quitar las repetidas</button></div></section>` : ''; }

/* ================= arranque ================= */
(async () => {
  applyTheme();
  try { idb = await openDB(); for (const s of STORES) (await tx(s, 'readonly', st => st.getAll())).forEach(o => mem[s].set(o.id, o)); }
  catch { idb = null; toast('Este navegador no guarda datos: usa Safari y añade la app a la pantalla de inicio.'); }
  try { const p = (mem.meta.get('profile') || {}).data; R = p ? cleanProfile(p) : null; } catch { R = null; }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch {}
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').then(reg => {
    const had = !!navigator.serviceWorker.controller;
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'activated' && had) toast('Hay una versión nueva de Entreno.', 'Cargar', () => location.reload(), 15000); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  render(); syncPush();
})();
}
