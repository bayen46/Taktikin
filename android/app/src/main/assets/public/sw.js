/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "4b43aff050e8d135068563ec19586926"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a9dc00dcd259e5865a43bfc7b8da42a4"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a24c2c377530366155723960a503137e"
  }, {
    "url": "index.html",
    "revision": "6eec9721ac5b1a01526e93e8fd69b354"
  }, {
    "url": "icon.svg",
    "revision": "39e08f8ba437659290bc31d0523feda4"
  }, {
    "url": "favicon.ico",
    "revision": "a2e1e036e97eead40098ff582969c4f3"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "cbbf27513590b021028449234530ff43"
  }, {
    "url": "src/assets/images/podcast_studio_bg_1798650762740.jpg",
    "revision": "fe1b42c838a985ac0299723e96b9af4c"
  }, {
    "url": "assets/workbox-window.prod.es5-XocebZZQ.js",
    "revision": null
  }, {
    "url": "assets/vision_bundle-Cat4boOq.js",
    "revision": null
  }, {
    "url": "assets/podcast_studio_bg_1798650762740-BXPoqcwi.jpg",
    "revision": null
  }, {
    "url": "assets/index-DNirriXI.css",
    "revision": null
  }, {
    "url": "assets/index-02jOtwjX.js",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-02-12-29-53-133_com.android.chrome-edit_146ff7b9.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-02-04-15-53-029_com.android.chrome_eb60b212.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-02-03-27-33-131_com.android.chrome-edit_853bb7dd.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-22-24-10-703_com.android.chrome-edit_782d798e.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-20-28-14-085_app.taktikin.vtuber-edit_340bb580.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-11-00-30-022_app.taktikin.vtuber-edit_915cf46c.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-02-54-09-066_com.android.chrome-edit_eb37c8a4.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-02-24-55-087_com.android.chrome-edit_433d33f8.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-01-59-27-203_com.android.chrome-edit_69710e6f.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-01-16-46-085_app.taktikin.vtuber-edit_47be94c1.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_2027-01-01-01-02-20-353_app.taktikin.vtuber-edit_bd6aaefc.jpg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "cbbf27513590b021028449234530ff43"
  }, {
    "url": "icon.svg",
    "revision": "39e08f8ba437659290bc31d0523feda4"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a24c2c377530366155723960a503137e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a9dc00dcd259e5865a43bfc7b8da42a4"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "4b43aff050e8d135068563ec19586926"
  }, {
    "url": "manifest.webmanifest",
    "revision": "77e7d726d047dfa72a14326b2254e1fb"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/assets\//, /^\/version\.json$/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
