import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
assert.ok(process.env.PUBLIC_RUNTIME, 'Pass the actual Pages artifact directory');
const staged=resolve(process.env.PUBLIC_RUNTIME);
const official='https://chameleonjp-lab.github.io';
const prefix='/yume_wo_mitandakedosa/';
const mockLab='/chameleonjp_lab/play-start.js';
const assets=new Set(['index.html','i18n-dictionary.js','i18n-runtime.js','common-state.js','share.js','audio.js','normal-score-ack8.js','social-card.jpg']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try {
 const context=await browser.newContext({viewport:{width:402,height:700},serviceWorkers:'block'});
 await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==official || route.request().method()!=='GET')return route.abort();
   if(url.pathname===mockLab)return route.fulfill({contentType:'text/javascript',body:
     'export const PLAY_START_DURABLE_HANDOFF=1; export async function recordPlayStart(slug,row) { window.fixtureReceipts ??= []; window.fixtureReceipts.push({slug,...row}); return true; }'});
   if(!url.pathname.startsWith(prefix))return route.abort();
   const name=url.pathname.slice(prefix.length)||'index.html';
   if(!assets.has(name))return route.abort();
   const contentType=name.endsWith('.js')?'text/javascript':name.endsWith('.jpg')?'image/jpeg':'text/html; charset=utf-8';
   return route.fulfill({contentType,body:await readFile(resolve(staged,name))});
 });
 await context.routeWebSocket('**/*', ws=>ws.close());
 const page=await context.newPage();
 await page.clock.install({time:new Date('2026-12-09T14:59:54Z')});
 await page.goto(official+prefix);
 const received=()=>page.evaluate(()=>window.fixtureReceipts??[]);
 assert.deepEqual(await received(),[],'loading the actual home does not count a start');
 const start=async (button,expected)=>{
   await page.locator(button).click();
   await page.clock.runFor(50);
   assert.equal(await page.locator('#countdownOverlay.show').isVisible(),true,'countdown is active');
   assert.equal((await received()).length,expected-1,'countdown does not count');
   await page.clock.runFor(4150);
   assert.equal(await page.locator('#countdownOverlay.show').count(),0,'the countdown finished');
   await page.waitForFunction(n=>(window.fixtureReceipts??[]).length>=n,expected,{timeout:1500})
    .catch(()=>assert.fail('playable game did not forward its real start'));
   const rows=await received();
   assert.equal(rows.length,expected,'one receipt per real start');
   const item=rows.at(-1);
   assert.equal(item.slug,'yume_wo_mitandakedosa');
   assert.equal(item.mode,'default');
   assert.equal(item.requireBatch,undefined,'do not enable new intake');
   assert.match(item.id,uuid);
   assert.ok(Number.isSafeInteger(item.startedAt));
   return item;
 };
 // Delay only the first frame queued by starting the game. Release it after
 // retiring and returning home, as a delayed frame after foregrounding could.
 await page.evaluate(() => {
   const raf = window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame = callback => {
     window.requestAnimationFrame = raf;
     window.heldStartFrame = () => callback(performance.now());
     return Number.MAX_SAFE_INTEGER;
   };
 });
 await page.locator('#startButton').click();
 assert.equal(await page.evaluate(() => typeof window.heldStartFrame), 'function');
 await page.locator('#retireButton').click();
 await page.locator('#finishButton').click();
 await page.evaluate(() => window.heldStartFrame());
 await page.clock.runFor(5500);
 assert.equal(await page.locator('#countdownOverlay.show').count(),0,'retiring before the first frame must cancel pending start');
 assert.deepEqual(await received(),[],'stale frame must not count a retired play');
 await page.locator('#startButton').click();
 await page.clock.runFor(50);
 assert.equal(await page.locator('#countdownOverlay.show').isVisible(),true);
 await page.locator('#retireButton').click();
 await page.locator('#restartButton').waitFor({state:'visible'});
 await page.clock.runFor(4500);
 assert.equal((await received()).length,0,'retiring during countdown must cancel pending start');
 const first=await start('#restartButton',1);
 await page.locator('#retireButton').click();
 await page.locator('#restartButton').waitFor({state:'visible'});
 assert.equal((await received()).length,1,'result or retirement does not count');
 const second=await start('#restartButton',2);
 assert.notEqual(second.id,first.id,'replay gets a different identity');
 assert.ok(second.startedAt>first.startedAt);
 await page.clock.runFor(500);
 assert.equal((await received()).length,2);
 console.log('Packaged Chromium: home/countdown/retire before the first frame or during countdown 0, playable 1, retirement unchanged, replay +1 with new UUID; receiver mocked.');
} finally { await browser.close(); }
