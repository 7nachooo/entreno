// Guarda la app completa para que abra sin cobertura en el gimnasio.
const CACHE = 'entreno-v36';
const FILES = [
  './', './index.html', './app.js', './manifest.webmanifest', './routine.example.json', './movekit-alt.json',
  './apple-touch-icon.png', './icon-192.png', './icon-512.png',
  './escena-amanecer.jpg', './escena-dia.jpg', './escena-tarde.jpg', './escena-noche.jpg', './escena-claro.jpg', './escena-claro-tarde.jpg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Abre al instante con la copia guardada (con mala cobertura la red puede tardar)
// y la actualiza en segundo plano para la próxima vez.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (await c.match('./index.html'));
  }));
});

// Avisos: el servidor solo dice de qué tipo es el aviso. El texto se lee de este iPhone.
const readNotif = () => new Promise(res => {
  try {
    const r = indexedDB.open('entreno');
    r.onerror = () => res({});
    r.onsuccess = () => { try { const q = r.result.transaction('meta').objectStore('meta').get('notif'); q.onsuccess = () => res((q.result && q.result.data) || {}); q.onerror = () => res({}); } catch { res({}); } };
  } catch { res({}); }
});
const GENERIC = { rest: ['Descanso terminado', 'A por la siguiente serie.'], train: ['Hoy toca entrenar', 'Abre Entreno para ver tu sesión.'], mob: ['Hoy toca movilidad', 'Unos minutos para llegar suelto al próximo entreno.'], week: ['Tu semana', 'Mira tu resumen en Entreno.'], test: ['Avisos activados', 'Así te llegarán los avisos de Entreno.'] };
self.addEventListener('push', e => {
  let k = 'test'; try { k = (e.data && e.data.json().k) || 'test'; } catch {}
  if (!GENERIC[k]) k = 'test';
  e.waitUntil(readNotif().then(N => {
    const day = String(new Date().getDay());
    const t = k === 'train' ? (N.train || {})[day] : N[k];
    const [title, body] = t && t.title ? [t.title, t.body || ''] : GENERIC[k];
    return self.registration.showNotification(title, { body, tag: k, renotify: true, icon: 'icon-192.png', data: { url: './' } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(x => 'focus' in x); return c ? c.focus() : self.clients.openWindow('./'); }));
});
