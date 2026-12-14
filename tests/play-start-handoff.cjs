'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(new URL('../index.html',`file://${__filename}`),'utf8');
const baseline=process.env.ORIGINAL_PAGE?readFileSync(process.env.ORIGINAL_PAGE,'utf8'):null;
const t=Date.parse('2026-12-06T14:59:59Z');
const uuid = n => '83f1e99b-1546-4a6f-8870-'+String(n).padStart(12,'0');
const slug='yume_wo_mitandakedosa';
function section(html,a,b){
 const lo=html.indexOf(a),hi=html.indexOf(b,lo+1);
 assert.ok(lo>=0&&hi>lo);
 return html.slice(lo,hi);
}
function game(html) {
 const actual=section(html,'      function startCountdown()','      function showCountdown(text)')+
  section(html,'      function stopLoop()','      function updateGame(');
 const hook=html.includes('function countRunningPlay')
  ? section(html,'      function countRunningPlay','\n\n') : '';
 let seq=0, sends=0;
 const timeouts=new Map(), intervals=new Map();
 const clear=(map,id)=>map.delete(id);
 const events={},listen=(k,f)=>events[k]=f;
 const model={
  window:{addEventListener:listen},document:{hidden:false,addEventListener:listen},
  gameScreen:{classList:{contains:()=>true}},
  state:{countingDown:true,running:false},countedStarts:new WeakSet(),countStart:{record:()=>sends++},
  countdownInterval:null,countdownTimer:null,frameId:null,lastStamp:null,performance:{now:()=>t},
  cancelAnimationFrame(){},updateGame(){},requestAnimationFrame(){return ++seq;},showCountdown(){},
  countdownOverlay:{classList:{remove(){}}},legacy:()=>sends++,
  setTimeout:f=>{timeouts.set(++seq,f);return seq;},clearTimeout:id=>clear(timeouts,id),
  setInterval:f=>{intervals.set(++seq,f);return seq;},clearInterval:id=>clear(intervals,id),
 };
 const ctx=vm.createContext(model);
 new vm.Script(hook+actual.replace(/if \(globalThis\.location[^\n]+import[^\n]+/,'legacy();')).runInContext(ctx);
 return {ctx,fire:k=>events[k]?.(),pending:()=>[...timeouts.values()][0],sends:()=>sends,interval:()=>{for(const run of intervals.values())run();},
  timeouts:()=>{for(const [k,run] of timeouts){timeouts.delete(k);run();}}};
}
test('existing countdown and stopLoop retain true start boundary and do not count cancelled or repeated play',()=>{
 if(baseline){
  const old=game(baseline);old.ctx.startCountdown();
  for(let i=0;i<3;i++)old.interval();
  assert.equal(old.sends(),0);old.timeouts();
  assert.equal(old.sends(),1);
  assert.equal(section(source,'        try {\n          const { data, error } = await client.rpc("submit_score"','\n\n          if (error)'),
    section(baseline,'        try {\n          const { data, error } = await client.rpc("submit_score"','\n\n          if (error)'));
 }
 const g=game(source);
 g.ctx.startCountdown();for(let i=0;i<3;i++)g.interval();assert.equal(g.sends(),0);
 g.ctx.stopLoop();g.timeouts();assert.equal(g.sends(),0,'countdown cancellation clears pending frame');
 g.ctx.startCountdown();for(let i=0;i<3;i++)g.interval();g.timeouts();
 assert.equal(g.sends(),1);g.ctx.countRunningPlay(g.ctx.state);assert.equal(g.sends(),1);
 g.ctx.state={countingDown:true,running:false};g.ctx.startCountdown();
 for(let i=0;i<3;i++)g.interval();g.timeouts();
 assert.equal(g.sends(),2,'a new run counts exactly once');
});
function factory(){
 const js=section(source,'      const countStart = (() => {','        return createPlayStartHandoff(window);').split('      const countStart = (() => {\n')[1];
 const ctx=vm.createContext({CustomEvent,JSON});
 new vm.Script(js+'\nglobalThis.factory=createPlayStartHandoff;').runInContext(ctx);
 return ctx.factory;
}
function relatedWindows(){
 const data=new Map();
 const storage={get length(){return data.size},key:i=>[...data.keys()][i]??null,
  getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 return {data,window:()=>Object.assign(new EventTarget(),{navigator:{onLine:true},localStorage:storage,
  crypto:{randomUUID:()=>uuid(777)},setTimeout:()=>1,clearTimeout(){}})};
}
test('failed import and ancient one-argument API retain the first UUID through a reopen',async()=>{
 const {data,window}=relatedWindows();
 let now=t,calls=[], oldCalls=0;
 const init=factory();
 assert.doesNotThrow(()=>init({}).record());
 const old=init(window(),{enabled:true,now:()=>now,load:async attempt=>{
   if(attempt===0)throw new Error('offline module');
   return {recordPlayStart(_slug){oldCalls++;}};
 }});
 old.record();await old.flush();now+=31_000;await old.flush();
 assert.equal(oldCalls,0);assert.equal(data.size,1);
 const good=init(window(),{enabled:true,now:()=>now,load:async()=>({
   PLAY_START_DURABLE_HANDOFF:1,recordPlayStart(slug,options){calls.push({slug,...options});return true;}
 })});await good.flush();
 assert.deepEqual(calls,[{slug,id:uuid(777),mode:'default',startedAt:t}]);
 assert.equal(data.size,0);
});
test('legacy UUID-aware API is used once; re-opened durable handoff stays on the same route',async()=>{
 const {data,window}=relatedWindows();
 let now=t,calls=[];
 const init=factory();
 const old=init(window(),{enabled:true,now:()=>now,load:async()=>({
   recordPlayStart(slug,options){calls.push({slug,...options});}
 })});
 old.record(uuid(44));await old.flush();now+=31_000;await old.flush();
 assert.equal(calls.length,1);assert.equal(data.size,1);
 const good=init(window(),{enabled:true,now:()=>now,load:async()=>({
   PLAY_START_DURABLE_HANDOFF:1,recordPlayStart(slug,options){calls.push({slug,...options});return true;}
 })});await good.flush();
 assert.deepEqual(calls,[{slug,id:uuid(44),mode:'default',startedAt:t},
   {slug,id:uuid(44),mode:'default',startedAt:t,legacyOwned:true}]);
 assert.equal(data.size,0);
});

test('hidden final 450ms callback waits for foreground and page return exactly once',()=>{
 const g=game(source);
 g.ctx.startCountdown();for(let i=0;i<3;i++)g.interval();
 g.ctx.document.hidden=true;g.timeouts();
 assert.equal(g.sends(),0);assert.equal(g.ctx.state.running,false);
 g.fire('pagehide');g.ctx.document.hidden=false;g.fire('visibilitychange');assert.equal(g.sends(),0);
 g.fire('pageshow');assert.equal(g.sends(),1);assert.equal(g.ctx.state.running,true);
 const frame=g.ctx.frameId;
 g.fire('visibilitychange');g.fire('pageshow');
 assert.equal(g.sends(),1);assert.equal(g.ctx.frameId,frame);
});

test('a delayed final callback must not revive a retired run or start its replacement',()=>{
 const g=game(source);
 g.ctx.startCountdown();for(let i=0;i<3;i++)g.interval();
 const old=g.pending();g.ctx.document.hidden=true;g.timeouts();
 g.ctx.state.countingDown=false;g.ctx.stopLoop();g.ctx.document.hidden=false;
 old();g.fire('visibilitychange');assert.equal(g.ctx.state.running,false);assert.equal(g.sends(),0);
 g.ctx.state={countingDown:true,running:false};g.ctx.startCountdown();old();g.fire('pageshow');
 assert.equal(g.ctx.state.running,false);assert.equal(g.sends(),0);
 for(let i=0;i<3;i++)g.interval();g.timeouts();assert.equal(g.sends(),1);
});
