// Servidor de Entreno: avisos (dirección de avisos y horas) y copia cifrada de extremo a extremo (texto que no puede leer).
// El texto de cada aviso lo escribe el propio iPhone con sus datos locales: aquí solo viaja el tipo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { newVapid, sendPush } from './push.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ORIGINS = ['https://7nachooo.github.io', 'http://localhost:8768'];
const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const KINDS = ['rest', 'train', 'mob', 'week', 'test'];
const SUBJECT = 'https://7nachooo.github.io/entreno/';
const MAX_SUBS = 2000, MAX_JOBS = 60;

const cors = (req: Request) => { const o = req.headers.get('origin') || ''; return { 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', Vary: 'Origin' }; };
const json = (req: Request, data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(req) } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), b => b.toString(16).padStart(2, '0')).join('');
const isB64u = (s: unknown, min: number, max: number) => typeof s === 'string' && s.length >= min && s.length <= max && /^[A-Za-z0-9_-]+={0,2}$/.test(s);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function cfg(key: string) { const { data } = await db.from('push_config').select('value').eq('key', key).maybeSingle(); return data ? data.value : null; }
async function vapid() {
  let v = await cfg('vapid'); if (v) return JSON.parse(v);
  const k = await newVapid(); await db.from('push_config').upsert({ key: 'vapid', value: JSON.stringify(k) }, { onConflict: 'key', ignoreDuplicates: true });
  return JSON.parse((await cfg('vapid'))!);
}
async function subFor(token: unknown) {
  if (!isB64u(token, 40, 60)) return null;
  const { data } = await db.from('push_subs').select('*').eq('token_hash', await sha(token as string)).maybeSingle();
  return data;
}
async function deliver(kind: string, sub: { id: string, endpoint: string, p256dh: string, auth: string } | undefined, V: { jwk: string, pub: string }) {
  if (!sub) return;
  try {
    const r = await sendPush(sub, JSON.stringify({ k: kind }), V, SUBJECT, kind === 'rest' ? 120 : 3600);
    if (r.status === 404 || r.status === 410) await db.from('push_subs').delete().eq('id', sub.id);
  } catch (_) { /* si el servicio de avisos falla, se pierde ese aviso */ }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  try {
    if (req.method === 'GET') return json(req, { key: (await vapid()).pub });
    if (req.method !== 'POST') return json(req, { error: 'método' }, 405);
    const len = Number(req.headers.get('content-length') || 0); if (len > 8500000) return json(req, { error: 'demasiado grande' }, 413);
    const raw = await req.text(); if (raw.length > 8500000) return json(req, { error: 'demasiado grande' }, 413);
    let b: any = {}; try { b = JSON.parse(raw); } catch { b = {}; }
    if (b.op !== 'vput' && raw.length > 20000) return json(req, { error: 'demasiado grande' }, 413);
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'desconocida';
    const limited = async (kind: string, max: number) => {
      const h = await sha((await cfg('cron')) + '|' + kind + '|' + ip);
      const { count } = await db.from('push_rate').select('at', { count: 'exact', head: true }).eq('ip_hash', h).gt('at', new Date(Date.now() - 3600e3).toISOString());
      if ((count || 0) >= max) return true; await db.from('push_rate').insert({ ip_hash: h }); return false;
    };
    const isHex64 = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

    // Copia cifrada de extremo a extremo: el servidor guarda un texto que no puede descifrar
    if (b.op === 'vget') {
      if (!isHex64(b.vault)) return json(req, { error: 'código' }, 400);
      if (await limited('vget', 20)) return json(req, { error: 'demasiados intentos' }, 429);
      const { data } = await db.from('cloud_backups').select('data, updated_at').eq('vault_id', b.vault).maybeSingle();
      return data ? json(req, data) : json(req, { error: 'no existe' }, 404);
    }
    if (b.op === 'vput' || b.op === 'vdel') {
      if (!isHex64(b.vault) || !isB64u(b.wt, 40, 50)) return json(req, { error: 'código' }, 400);
      const { data: row } = await db.from('cloud_backups').select('wt_hash').eq('vault_id', b.vault).maybeSingle();
      const wh = await sha(b.wt);
      if (row && row.wt_hash !== wh) return json(req, { error: 'no autorizado' }, 403);
      if (b.op === 'vdel') { if (row) await db.from('cloud_backups').delete().eq('vault_id', b.vault); return json(req, { ok: true }); }
      if (typeof b.data !== 'string' || b.data.length < 50 || b.data.length > 8000000 || !/^[A-Za-z0-9_-]+$/.test(b.data)) return json(req, { error: 'datos' }, 400);
      if (await limited(row ? 'vupd' : 'vnew', row ? 120 : 5)) return json(req, { error: 'demasiados intentos' }, 429);
      const { error } = await db.from('cloud_backups').upsert({ vault_id: b.vault, wt_hash: wh, data: b.data, updated_at: new Date().toISOString() });
      if (error) return json(req, { error: 'no se pudo guardar' }, 500);
      return json(req, { ok: true, at: new Date().toISOString() });
    }

    if (b.op === 'tick') {
      const secret = await cfg('cron'); if (!secret || req.headers.get('x-cron') !== secret) return json(req, { error: 'no' }, 403);
      const V = await vapid(), until = new Date(Date.now() + 10500).toISOString();
      // Borrar y devolver en un solo paso: cada aviso lo reclama una sola ejecución
      const { data: jobs } = await db.from('push_jobs').delete().lte('send_at', until).select('kind, send_at, sub_id');
      const ids = [...new Set((jobs || []).map((j: any) => j.sub_id))];
      const { data: subs } = ids.length ? await db.from('push_subs').select('id, endpoint, p256dh, auth').in('id', ids) : { data: [] };
      const byId = new Map((subs || []).map((x: any) => [x.id, x]));
      await Promise.all((jobs || []).map(async (j: any) => { const wait = Date.parse(j.send_at) - Date.now(); if (wait > 0) await sleep(wait); await deliver(j.kind, byId.get(j.sub_id), V); }));
      await db.from('push_subs').delete().lt('last_seen', new Date(Date.now() - 60 * 864e5).toISOString());
      await db.from('push_rate').delete().lt('at', new Date(Date.now() - 864e5).toISOString());
      return json(req, { sent: (jobs || []).length });
    }

    if (b.op === 'subscribe') {
      const s = b.sub || {}, keys = s.keys || {};
      let host = ''; try { const u = new URL(s.endpoint); if (u.protocol !== 'https:') throw 0; host = u.hostname; } catch { return json(req, { error: 'suscripción' }, 400); }
      if (!PUSH_HOSTS.test(host) || String(s.endpoint).length > 1000 || !isB64u(keys.p256dh, 80, 100) || !isB64u(keys.auth, 16, 30)) return json(req, { error: 'suscripción' }, 400);
      // Límite: 5 altas por hora y por IP. Solo se guarda el hash de la IP con una sal propia del servidor.
      if (await limited('sub', 5)) return json(req, { error: 'demasiados intentos' }, 429);
      const { count } = await db.from('push_subs').select('id', { count: 'exact', head: true }); if ((count || 0) >= MAX_SUBS) return json(req, { error: 'lleno' }, 503);
      const bytes = crypto.getRandomValues(new Uint8Array(32)), token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      await db.from('push_subs').delete().eq('endpoint', s.endpoint);
      const { error } = await db.from('push_subs').insert({ token_hash: await sha(token), endpoint: s.endpoint, p256dh: keys.p256dh, auth: keys.auth });
      if (error) return json(req, { error: 'no se pudo guardar' }, 500);
      return json(req, { token });
    }

    const sub = await subFor(b.token); if (!sub) return json(req, { error: 'token' }, 401);

    if (b.op === 'schedule') {
      const kinds = (Array.isArray(b.replace) ? b.replace : []).filter((k: string) => KINDS.includes(k));
      if (kinds.length) await db.from('push_jobs').delete().eq('sub_id', sub.id).in('kind', kinds);
      const now = Date.now(), jobs = (Array.isArray(b.jobs) ? b.jobs : []).slice(0, MAX_JOBS)
        .filter((j: any) => j && KINDS.includes(j.kind) && typeof j.at === 'string' && Date.parse(j.at) > now - 60000 && Date.parse(j.at) < now + 31 * 864e5)
        .map((j: any) => ({ sub_id: sub.id, kind: j.kind, send_at: new Date(Date.parse(j.at)).toISOString() }));
      const { count } = await db.from('push_jobs').select('id', { count: 'exact', head: true }).eq('sub_id', sub.id);
      if ((count || 0) + jobs.length > MAX_JOBS) return json(req, { error: 'demasiados avisos' }, 429);
      if (jobs.length) await db.from('push_jobs').insert(jobs);
      await db.from('push_subs').update({ last_seen: new Date().toISOString() }).eq('id', sub.id);
      return json(req, { ok: true, n: jobs.length });
    }
    if (b.op === 'cancel') {
      const kinds = (Array.isArray(b.kinds) ? b.kinds : []).filter((k: string) => KINDS.includes(k));
      if (kinds.length) await db.from('push_jobs').delete().eq('sub_id', sub.id).in('kind', kinds);
      return json(req, { ok: true });
    }
    if (b.op === 'unsubscribe') { await db.from('push_subs').delete().eq('id', sub.id); return json(req, { ok: true }); }
    return json(req, { error: 'operación' }, 400);
  } catch (_) { return json(req, { error: 'error interno' }, 500); }
});
