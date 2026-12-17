const { test, expect } = require('@playwright/test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

test('PWA navigation responds before its cache write completes', async () => {
  const worker = readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
  expect(readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8')).toBe(worker);

  const listeners = new Map();
  const request = { method: 'GET', mode: 'navigate', url: 'https://example.test/BookIndex/aaz-index.html' };
  let releaseWrite;
  const writeGate = new Promise(resolve => { releaseWrite = resolve; });
  const copy = {};
  const onlineResponse = { status: 200, type: 'basic', clone: () => copy };
  let written;
  let fetchCount = 0;
  let offline = false;
  runInNewContext(worker, {
    URL,
    self: {
      location: new URL('https://example.test/BookIndex/sw.js?v=test'),
      addEventListener: (name, listener) => listeners.set(name, listener),
    },
    fetch: async () => {
      fetchCount++;
      if (offline) throw new Error('offline');
      return onlineResponse;
    },
    caches: {
      open: async () => ({
        match: async () => written?.response,
        put: async (requestToCache, response) => {
          await writeGate;
          written = { request: requestToCache, response };
        },
      }),
    },
  });

  const navigate = () => {
    let pageResponse;
    let lifetime;
    listeners.get('fetch')({
      request,
      respondWith: promise => { pageResponse = promise; },
      waitUntil: promise => { lifetime = promise; },
    });
    return { pageResponse, lifetime };
  };
  const online = navigate();
  const blocked = Symbol('cache write blocked the response');
  try {
    const response = await Promise.race([
      online.pageResponse,
      new Promise(resolve => setImmediate(() => resolve(blocked))),
    ]);
    expect(response).toBe(onlineResponse);
    expect(written).toBeUndefined();
    expect(online.lifetime).toBeDefined();
  } finally {
    releaseWrite();
  }
  await online.lifetime;
  expect(written).toEqual({ request, response: copy });
  expect(fetchCount).toBe(1);

  offline = true;
  const fallback = navigate();
  expect(await fallback.pageResponse).toBe(copy);
  await fallback.lifetime;
});
