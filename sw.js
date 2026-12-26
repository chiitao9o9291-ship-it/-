/* ==========================================================================
   スライド脱出パズル Service Worker（完全オフライン対応）
   アップデート時は CACHE_NAME のバージョン番号（例: v1 -> v2）を上げてください。
   ========================================================================== */

// キャッシュのバージョン管理用キー
const CACHE_NAME = 'slide-escape-v1';

// オフライン動作に必要な静的ファイル一覧（すべて相対パス指定）
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icon.svg'
];

// インストール時：すべての静的ファイルを最新状態でキャッシュし、待機せず即座に有効化する
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' }))
        )
      )
    )
  );
  self.skipWaiting();
});

// 有効化時：古いバージョンのキャッシュを自動削除し、開いているタブを即時制御下に置く
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// リクエスト処理：キャッシュ優先（Cache-First）で返し、機内モードでも確実に起動させる
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // GET 以外の通信・別オリジン・Service Worker 本体への通信は対象外
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
      // キャッシュがあれば通信を一切行わず即座に返却する
      if (cachedResponse) {
        return cachedResponse;
      }

      // キャッシュにない場合のみネットワークから取得して保存する
      return fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const responseClone = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          // オフライン時の画面遷移リクエストはトップページを返す
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
