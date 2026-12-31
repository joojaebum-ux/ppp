// 인터넷이 되면 최신 파일, 안 되거나 2.5초 안에 답이 없으면(프린터 Wi-Fi 등) 저장해 둔 파일을 씁니다.
const C = 'pixel-draw', FILES = ['./', 'index.html', 'style.css', 'palette.js', 'card-assets.js', 'hangul.js', 'card.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
let slowAt = 0; // 방금 답이 없었다면 30초 동안은 기다리지 않습니다.
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.open(C).then(c => c.match(e.request, { ignoreSearch: true }));
  let done = false;
  // 브라우저가 전에 받아 둔 파일과 새 파일이 섞이지 않게 항상 서버에 새 파일이 있는지 묻습니다.
  const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { done = true; if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net, new Promise((_, no) => setTimeout(() => { if (!done) slowAt = Date.now(); no(); }, Date.now() - slowAt < 30000 ? 0 : 2500))]).catch(async () => (await saved()) || net));
});
