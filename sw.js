/* Service worker do Launcher.
   Ao publicar uma versão nova do index.html, troque o número de VERSION para limpar caches antigos. */
const VERSION = 'v2';
const SHELL = 'launcher-shell-' + VERSION;
const FONTS = 'launcher-fonts-v1';
const ARQUIVOS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-48.png',
  './icons/icon.svg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('launcher-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// rede primeiro (pega a versão nova do GitHub na hora); se estiver offline ou lento, usa o cache
function redePrimeiro(req, ms) {
  return new Promise(resolve => {
    let feito = false;
    const doCache = () => caches.match(req, { ignoreSearch: true });
    const t = setTimeout(() => doCache().then(r => { if (r && !feito) { feito = true; resolve(r); } }), ms);
    fetch(req, { cache: 'no-cache' }).then(res => {
      clearTimeout(t);
      if (res && res.ok) {
        const copia = res.clone();
        caches.open(SHELL).then(c => c.put(req, copia));
      }
      if (!feito) { feito = true; resolve(res); }
    }).catch(() => {
      clearTimeout(t);
      doCache().then(r => { if (!feito) { feito = true; resolve(r || Response.error()); } });
    });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // sincronização com a planilha (POST) passa direto
  const url = new URL(req.url);

  // fontes do Google: guarda para funcionar offline
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(FONTS).then(c => c.match(req).then(hit => {
        const rede = fetch(req).then(res => { c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || rede;
      }))
    );
    return;
  }

  if (url.origin !== location.origin) return; // sites e apps de outros domínios: não mexe

  // só cuida dos arquivos do próprio Launcher; os outros apps do mesmo repositório passam direto
  const base = new URL('./', self.location).pathname;
  const caminho = url.pathname;
  const meu = req.mode === 'navigate' && (caminho === base || caminho.endsWith('/index.html') && caminho.startsWith(base))
    || ARQUIVOS.some(a => new URL(a, self.location).pathname === caminho);
  if (!meu) return;

  e.respondWith(redePrimeiro(req, 3500));
});
