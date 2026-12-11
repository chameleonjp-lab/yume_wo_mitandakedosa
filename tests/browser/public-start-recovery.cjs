const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const origin = 'https://chameleonjp-lab.github.io';
const staged = resolve(process.env.PUBLIC_RUNTIME || resolve(__dirname, '..', '..'));
const startTime = Date.parse('2026-12-10T14:59:59Z');
const gamePath = '/yume_wo_mitandakedosa/';
const dbName = 'chameleonjp-lab:pre-client-start-backup:v1:yume_wo_mitandakedosa';
const modulePath = '/chameleonjp_lab/play-start.js';

async function main() {
  const engine = process.env.BROWSER_ENGINE === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(engine === chromium ? {
    executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'],
  } : { executablePath: process.env.WEBKIT_PATH });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const html = await readFile(resolve(staged, 'index.html'), 'utf8');
    const attempts = [];
    const errors = [];
    await context.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin === origin && u.pathname === gamePath) {
        return route.fulfill({ contentType: 'text/html', body: html });
      }
      if (u.origin === origin && u.pathname === modulePath) {
        attempts.push(u.href);
        return route.fulfill({ contentType: 'text/javascript', body: `
          if (location.search === '?window=late') await new Promise(resolve => { window.resumeLateImport = resolve; });
          export const PLAY_START_DURABLE_HANDOFF = 1;
          export function recordPlayStart(slug, receipt) {
            window.calls.push({ slug, receipt, method: 'sync' });
            return false;
          }
          recordPlayStart.durable = async (slug, receipt) => {
            window.calls.push({ slug, receipt, method: 'durable' });
            return new Promise(resolve => { window.acknowledge = resolve; });
          };
        ` });
      }
      if (u.origin === origin && u.pathname.startsWith(gamePath)) {
        const name = u.pathname.slice(gamePath.length);
        if (['audio.js','share.js','common-state.js','i18n-dictionary.js','i18n-runtime.js','normal-score-ack8.js'].includes(name)) {
          return route.fulfill({ contentType: 'text/javascript', body: await readFile(resolve(staged, name)) });
        }
      }
      // No ranking, analytics, or other requests can leave the browser.
      return route.abort();
    });
    await context.addInitScript(({ startTime }) => {
      const first = location.search === '?window=first';
      window.advanceStartClock = 0;
      Date.now = () => startTime + (first ? 0 : 120000) + window.advanceStartClock;
      if (location.search === '?window=fault' || location.search === '?window=local-fault') {
        const localFault = location.search === '?window=local-fault';
        const native = indexedDB.open.bind(indexedDB);
        const nativeSetTimeout = window.setTimeout.bind(window);
        window.pendingStorageRetry = undefined;
        window.restoreStartStorage = false;
        window.setTimeout = function (callback, delay, ...args) {
          if (delay === 15000 && !window.pendingStorageRetry) {
            window.pendingStorageRetry = () => callback(...args);
            return 0;
          }
          return nativeSetTimeout(callback, delay, ...args);
        };
        indexedDB.open = (name, ...args) => {
          if (!localFault && name === 'chameleonjp-lab:pre-client-start-backup:v1:yume_wo_mitandakedosa' && !window.restoreStartStorage)
            throw new DOMException('temporary storage denial', 'SecurityError');
          return native(name, ...args);
        };
        if (localFault) {
          const nativeRead = Storage.prototype.getItem;
          Storage.prototype.getItem = function (key) {
            if (!window.restoreStartStorage && String(key).startsWith('yume_wo_mitandakedosa:play-start-handoff:v1:'))
              throw new DOMException('temporary read denial', 'SecurityError');
            return nativeRead.call(this, key);
          };
        }
      }
      Object.defineProperty(navigator, 'onLine', { get: () => !first && location.search !== '?window=writer' });
      const original = Storage.prototype.setItem;
      window.seedOriginalLocal = original;
      Storage.prototype.setItem = function (key, value) {
        if (String(key).startsWith('yume_wo_mitandakedosa:play-start-handoff:v1:')) {
          throw new DOMException('play-start quota', 'QuotaExceededError');
        }
        return original.call(this, key, value);
      };
      window.calls = [];
      window.countWarnings = [];
      window.addEventListener('yume_wo_mitandakedosa-count-warning', e => window.countWarnings.push(e.detail.code));
    }, { startTime });
    async function open(label) {
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + gamePath + '?window=' + label);
      return page;
    }
    const backup = page => page.evaluate(async dbName => {
      const req = indexedDB.open(dbName);
      const db = await new Promise((resolve, reject) => {
        req.onupgradeneeded = () => req.transaction.abort();
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      }).catch(e => {
        if (e?.name === 'AbortError') return null;
        throw e;
      });
      if (!db) return [];
      try {
        const store = db.transaction('receipts').objectStore('receipts');
        const get = method => new Promise((resolve, reject) => {
          const r = store[method]();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const [ids, rows] = await Promise.all([get('getAllKeys'), get('getAll')]);
        return ids.map((id, i) => ({ id, ...JSON.parse(rows[i]) }));
      } finally { db.close(); }
    }, dbName);
    async function until(read, predicate) {
      for (let i = 0; i < 80; ++i) {
        const value = await read();
        if (predicate(value)) return value;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.fail('Expected durable receipt transition did not occur');
    }
    const first = await open('first');
    await first.click('#startButton');
    await first.locator('#countdownOverlay.show').waitFor({ state: 'visible' });
    await first.click('#retireButton');
    await first.locator('#restartButton').waitFor({ state: 'visible' });
    assert.deepEqual(await backup(first), [], 'an abandoned countdown cannot persist a receipt');
    await first.click('#restartButton');
    await first.locator('#countdownOverlay.show').waitFor({ state: 'visible' });
    assert.deepEqual(await backup(first), [], 'countdown must not count a game');
    await first.locator('#countdownOverlay').waitFor({ state: 'hidden' });
    const [row] = await until(() => backup(first), rows => rows.length === 1);
    assert.match(row.id, /^[a-f0-9-]{36}$/);
    assert.equal(row.startedAt, startTime);
    assert.equal(attempts.length, 0);
    await first.close();

    const expected = [{
      slug: 'yume_wo_mitandakedosa',
      receipt: { id: row.id, mode: 'default', startedAt: startTime },
      method: 'durable',
    }];
    const second = await open('second');
    await second.waitForFunction(() => typeof window.acknowledge === 'function');
    assert.deepEqual(await second.evaluate(() => window.calls), expected);
    assert.deepEqual(await backup(second), [row], 'the source survives until durable ACK');
    await second.evaluate(() => window.acknowledge(false));
    await second.waitForFunction(() => window.countWarnings.includes('start_handoff_deferred'));
    assert.deepEqual(await backup(second), [row], 'a rejected ACK must not clear the source');
    await second.close();

    const third = await open('third');
    await third.waitForFunction(() => typeof window.acknowledge === 'function');
    assert.deepEqual(await third.evaluate(() => window.calls), expected);
    await third.evaluate(() => window.acknowledge(true));
    await until(() => backup(third), rows => rows.length === 0);
    await third.reload();
    await third.locator('#startButton').waitFor({ state: 'visible' });
    await third.evaluate(() => window.dispatchEvent(new Event('online')));
    await third.waitForLoadState('networkidle');
    assert.deepEqual(await third.evaluate(() => window.calls), []);
    assert.equal(attempts.length, 2);

    // Emulate a committed transfer to the shared client's IndexedDB with no
    // LocalStorage wake marker. The game must wake it but never mint a new start.
    await third.evaluate(async ({ id, startedAt }) => {
      const req = indexedDB.open('chameleonjp-lab-play-start-fallback-v1');
      const db = await new Promise((resolve, reject) => {
        req.onupgradeneeded = () => req.result.createObjectStore('receipts', { keyPath: 'id' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('receipts', 'readwrite');
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
          tx.objectStore('receipts').put({
            id, slug: 'yume_wo_mitandakedosa', mode: 'default', time: startedAt, batch: false,
          });
        });
      } finally { db.close(); }
    }, row);
    const fourth = await open('fourth');
    await until(async () => attempts.length, n => n === 3);
    await fourth.waitForLoadState('networkidle');
    assert.deepEqual(await fourth.evaluate(() => window.calls), [], 'a shared-only wake must not register a second game');
    assert.deepEqual(await backup(fourth), []);
    const retainedRaw = JSON.stringify({ startedAt: startTime + 120000, legacyAttempted: false });
    const key = 'yume_wo_mitandakedosa:play-start-handoff:v1:' + row.id;
    const seedCopies = (page, removeBackup = false) => page.evaluate(async ({ dbName, row, key, retainedRaw, removeBackup }) => {
      // Direct fixture setup bypasses the simulated write failure.
      window.seedOriginalLocal.call(localStorage, key, retainedRaw);
      const req = indexedDB.open(dbName);
      const db = await new Promise((resolve, reject) => {
        req.onupgradeneeded = () => req.result.createObjectStore('receipts');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('receipts', 'readwrite');
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
          if (removeBackup) tx.objectStore('receipts').delete(row.id);
          else tx.objectStore('receipts').put(JSON.stringify({startedAt: row.startedAt, legacyAttempted: false}), row.id);
        });
      } finally { db.close(); }
    }, { dbName, row, key, retainedRaw, removeBackup });
    await seedCopies(fourth);
    await fourth.close();
    const fault = await open('fault');
    await fault.waitForFunction(() => window.countWarnings.includes('start_backup_read_failed'));
    await fault.waitForFunction(() => window.countWarnings.includes('start_backup_identity_conflict') ||
      window.calls.length || typeof window.pendingStorageRetry === 'function');
    assert.deepEqual(await fault.evaluate(() => window.calls), [], 'private backup unreadable: do not hand off a possibly conflicting receipt');
    assert.equal(await fault.evaluate(key => localStorage.getItem(key), key), retainedRaw);
    await fault.evaluate(() => {
      window.restoreStartStorage = true;
      window.advanceStartClock = 14999;
      window.dispatchEvent(new Event('online'));
    });
    await fault.waitForTimeout(100);
    assert.deepEqual(await fault.evaluate(() => window.calls), [], 'lifecycle event must not bypass the local retry delay');
    await fault.evaluate(() => {
      window.advanceStartClock++;
      window.pendingStorageRetry();
    });
    await fault.waitForFunction(() => window.countWarnings.includes('start_backup_identity_conflict'));
    assert.deepEqual(await fault.evaluate(() => window.calls), [], 'recovered copies on different JST days may not be sent');
    assert.equal(await fault.evaluate(key => localStorage.getItem(key), key), retainedRaw);
    assert.deepEqual(await backup(fault), [row], 'both conflicting copies remain on disk');
    await fault.close();
    const fifth = await open('fifth');
    await fifth.waitForFunction(() => window.countWarnings.includes('start_backup_identity_conflict') || window.calls.length);
    assert.deepEqual(await fifth.evaluate(() => window.calls), [], 'a cold reopen must compare both storage copies before handoff');
    await seedCopies(fifth, true);
    await fifth.close();
    const late = await open('late');
    await late.waitForFunction(() => typeof window.resumeLateImport === 'function');
    // The first lookup was clear. A separate tab writes the other date while
    // the shared module is still loading, before this tab acquires its lock.
    const writer = await open('writer');
    await seedCopies(writer);
    await writer.close();
    await late.evaluate(() => window.resumeLateImport());
    await late.waitForFunction(() => window.countWarnings.includes('start_backup_identity_conflict') || window.calls.length);
    assert.deepEqual(await late.evaluate(() => window.calls), [], 'a backup added after the first scan must still be compared under the lock');
    assert.equal(await late.evaluate(key => localStorage.getItem(key), key), retainedRaw);
    assert.deepEqual(await backup(late), [row]);
    await late.close();
    const localFault = await open('local-fault');
    await localFault.waitForFunction(() => window.calls.length ||
      typeof window.pendingStorageRetry === 'function');
    assert.deepEqual(await localFault.evaluate(() => window.calls), [], 'the backup must not be sent while its LocalStorage twin is unreadable');
    await localFault.evaluate(() => {
      window.restoreStartStorage = true;
      window.advanceStartClock = 15000;
      window.pendingStorageRetry();
    });
    await localFault.waitForFunction(() => window.countWarnings.includes('start_backup_identity_conflict'));
    assert.deepEqual(await backup(localFault), [row]);
    assert.equal(await localFault.evaluate(key => localStorage.getItem(key), key), retainedRaw);
    assert.deepEqual(errors, []);
    console.log('countdown=0; actual survival game=1; IDB-only after reopen preserves UUID/JST day; durable ACK clears; no resend; production writes=0');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
