const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const read = file => readFileSync('src/' + file, 'utf8');
const content = read('content.js'), background = read('background.js');
const origin = 'https://www.interpals.net';
const sender = {id:'test', frameId:0, url:origin, tab:{incognito:false}};
const lookup = {type:'revealer', op:'lookup', account:'viewer'};
const write = { ...lookup, op:'observe', name:'sample', state:'restricted', time:1000 };
function worker(store, clock = Date, downloads, local = memory()) {
  let listener;
  const runtime = {id:'test', onMessage:{addListener(fn) { listener = fn; }}};
  vm.runInNewContext(background, {chrome:{runtime,downloads,storage:{session:store,local}}, URL, Date:clock});
  return (m, s = sender) => new Promise(resolve => {
    if (!listener(m,s,resolve)) resolve(false);
  });
}
function memory() {
  return {data:{}, async get(){return structuredClone(this.data);}, async set(v){Object.assign(this.data,v);}};
}
test('serialized writes, isolation, expiry, suspension and reset', async () => {
  let now = 1100;
  const clock = {now:()=>now}, store = memory();
  const send = worker(store,clock);
  await Promise.all([send(write),send({...write,time:999,state:'available'})]);
  assert.equal((await worker(store,clock)(lookup)).entries.length,1);
  assert.equal((await worker(memory(),clock)(lookup)).entries.length,0);
  for (const change of [{url:'https://interpals.net'}, {tab:{incognito:true}}])
    assert.equal((await send(lookup,{...sender,...change})).entries.length,0);
  assert.equal((await send({...lookup,account:'other'})).entries.length,0);
  assert.equal(await send(write,{...sender,url:'https://example.org'}),null);
  for (const change of [{op:'claim'},{name:'a'.repeat(101)},{key:'bad'},{state:'bad'}])
    assert.equal(await send({...write,...change}),null);
  await send({...write,name:'second',state:'unknown'});
  now = 301000;
  assert.equal((await send(lookup)).entries.length,1);
  assert.equal(store.data.records.length,1);
  now = 7201000;
  assert.equal((await send(lookup)).entries.length,0);
  store.set = async () => { throw Error('quota'); };
  assert.equal(await send({...write,time:now}),null);
});
const meta = '<meta name="username" content="Viewer"><meta name="user-id" content="11">';
const src = 'https://ipstatic.net/thumbs/100x100/sample.jpg';
const profile = `<link rel="canonical" href="/Sample">
<a href="/app/photo?uid=1970000000000000001"><img id="main-photo" alt="Foto" src="${src}"></a>
<a href="/app/messages/send?uid=1970000000000000001">Message</a>
<div id="profile-description"><p data-profile-text>Example</p></div>
<button class="js-anchor-reply" data-anchor-kind="comment"></button>`;
const wait = () => new Promise(resolve=>setTimeout(resolve,220));
function page(t, path, html, sendMessage) {
  const {window:w} = new JSDOM(meta+'<style>'+read('style.css')+'</style><body>'+html,
    {url:origin+path,runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>w.close());
  w.browser = {runtime:{sendMessage}};
  w.eval(content);
  return w;
}
const marks = w => w.document.querySelectorAll('.ip041-cross');
test('complete profiles, localized photo, unrelated comments, both reply kinds', async t=>{
  const w = page(t,'/sample/?x=1',profile,worker(memory()));
  await wait();
  assert.equal(marks(w).length,2);
  for (const el of marks(w)) {
    assert.ok(el.parentElement.matches('a[href^="/app/photo"],a[href^="/app/messages/send"]'));
    assert.equal(w.getComputedStyle(el).pointerEvents,'none');
    assert.ok(el.getAttribute('aria-label'));
  }
  for (const kind of ['photo','about']) {
    w.document.querySelector('button').dataset.anchorKind = kind;
    await wait();
    assert.equal(marks(w).length,0);
  }
});
test('unknown, own and wrong canonical remain untouched, storage failure stays local', async t=>{
  const fail = async()=>{ throw Error('storage'); };
  const pages = [profile.replace('Example',''),profile.replace('/Sample','/other'),
    profile.replace('rel="canonical"',''),profile.replaceAll('1970000000000000001','11')]
    .map(html=>page(t,'/sample',html,fail));
  const local = page(t,'/sample',profile,fail);
  await wait();
  for (const w of pages) assert.equal(marks(w).length,0);
  assert.equal(marks(local).length,2);
});
test('cross-tab cards, lazy carousel, placeholders, recycling, routes and updates', async t=>{
  const send = worker(memory());
  const full = page(t,'/sample',profile,send);
  await wait();
  const users = ['sample','second'].map(username=>({username,profileUrl:'/'+username,
    avatarUrl:'/images/blanks/empty-1.png'}));
  const w = page(t,'/app/home',`<a href="/SAMPLE"><img data-src="${src}"></a>
    <script data-react-data type="application/json">${JSON.stringify({visitors:{users}})}</script>
    <div data-react-slot="visitors"></div>`,send);
  await wait();
  assert.equal(marks(w).length,1);
  w.document.querySelector('div').innerHTML = '<span><img alt="sample" src="/images/blanks/empty-1.png"></span><span><img src="/images/blanks/empty-1.png"></span>';
  w.dispatchEvent(new w.Event('scroll'));
  await wait();
  assert.equal(marks(w).length,2);
  w.document.querySelector('a').href='/second';
  await wait();
  assert.equal(marks(w).length,1);
  w.history.pushState({},'','/viewer');
  w.dispatchEvent(new w.Event('popstate'));
  full.document.querySelector('button').dataset.anchorKind='about';
  await wait();
  assert.equal(marks(w).length,0);
  w.history.pushState({},'','/app/search');
  w.dispatchEvent(new w.Event('popstate'));
  await wait();
  assert.equal(marks(w).length,0);
});
test('only the shared GET is allowed',()=>{
  assert.equal(content.match(/\bfetch\(/g)?.length,1);
  assert.match(content, /fetch\(url.href, \{method:'GET', mode:'same-origin'/);
  assert.doesNotMatch(background,/\bfetch\b/);
  const start = content.indexOf('  function updatePhotoTools()');
  const end = content.indexOf('  function scan()', start);
  const controls = content.slice(start, end);
  assert.equal(controls.match(/window\.open\(/g)?.length, 1);
  assert.match(controls, /window\.open\(url, '_blank', 'noopener,noreferrer'\)/);
  assert.doesNotMatch(controls, /\b(XMLHttpRequest|sendBeacon|WebSocket|POST|submit|dispatchEvent|importScripts|eval)\b|\.src\s*=/i);
  assert.doesNotMatch(content.slice(0,start)+content.slice(end)+background,/\b(XMLHttpRequest|sendBeacon|WebSocket|POST|submit|click|dispatchEvent|importScripts|eval|open)\b|\.src\s*=/i);
  assert.doesNotMatch(read('style.css'),/@import|url\(/i);
});
test('Languages reply prevents a false restriction and dialog links never count', async t=>{
  const send = worker(memory());
  const dialog = '<div role="dialog"><a href="/app/messages/send?uid=1970000000000000001">View conversation</a></div>';
  const w = page(t,'/sample',profile+dialog,send);
  const onlyDialog = page(t,'/sample',profile.replace(/<a href="\/app\/messages[^<]+<\/a>/,'')+dialog,worker(memory()));
  await wait();
  assert.equal(marks(w).length,2);
  assert.equal(marks(onlyDialog).length,0);
  w.document.querySelector('button').dataset.anchorKind='languages';
  await wait();
  assert.equal(marks(w).length,0);
  assert.equal((await send(lookup)).entries[0][1].state,'unknown');
});

test('dotted usernames reuse results and rapid scrolling coalesces visible-card checks', async t=>{
  const send = worker(memory());
  page(t,'/test.person',profile.replace('/Sample','/Test.Person'),send);
  await wait();
  const w = page(t,'/app/views',`<a href="/TEST.person?_cs=4"><img src="${src}"></a>`,send);
  await wait();
  assert.equal(marks(w).length,1);
  let queries = 0;
  const query = w.document.querySelectorAll.bind(w.document);
  w.document.querySelectorAll = selector => { if (selector === 'a[href]') queries++; return query(selector); };
  w.document.querySelector('img').getBoundingClientRect = () => ({left:0,top:0,width:72,height:72});
  for (let i=0;i<10;i++) w.dispatchEvent(new w.Event('scroll'));
  await wait();
  assert.equal(queries,1);
  assert.equal(marks(w)[0].style.width,'72px');
});
test('a responsive photo copy and protocol-relative thumbnail do not hide the linked photo', async t=>{
  const send = worker(memory());
  const full = page(t,'/sample',profile.replace('https://ipstatic','//ipstatic') +
    '<img alt="Sample’s main profile photo">',send);
  await wait();
  assert.equal(marks(full).length,2);
  assert.equal((await send(lookup)).entries.length,1);
});
test('a missing account name permits direct detection only, never shared cache access', async t=>{
  const messages = [];
  const full = page(t,'/sample',profile,m=>messages.push(m));
  full.document.querySelector('meta[name=username]').remove();
  await wait();
  assert.equal(marks(full).length,2);
  assert.equal(messages.length,0);
});
test('conflicting linked photo IDs remain unmarked', async t=>{
  const full = page(t,'/sample',profile +
    '<a href="/app/photo?uid=123"><img alt="Sample’s main profile photo"></a>',worker(memory()));
  await wait();
  assert.equal(marks(full).length,0);
});

function session() { return worker(memory()); }
const warning = meta + `<script>window.showWarning?.("This user's privacy settings do not allow you to contact them.", { allowHtml: true });</script>`;
const row = {username:'Sample',profileUrl:'/Sample?_cs=1',id:'1970000000000000001'};
const data = (rows=[row]) => '<script type="application/json" data-react-data>'+JSON.stringify({viewerId:'11',rows})+'</script>';
const expected = [origin+'/app/messages/send?uid='+row.id,'GET','manual','same-origin'];
function listing(t,send,html=warning,embedded=data()){
  const w=page(t,'/app/views',`${embedded}<a href="/Sample?_cs=4"><img src="${src}"></a>
    <a href="/app/messages/send?uid=22"><img src="${src}"></a>
    <a href="https://example.org/test"><img src="${src}"></a>`,send);
  const calls=[];
  w.HTMLImageElement.prototype.getBoundingClientRect=()=>({top:10,left:10,right:74,bottom:74,width:64,height:64});
  w.fetch=async (url,opts)=>{
    calls.push([url,opts.method,opts.redirect,opts.mode]);
    if(html==='timeout')return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error())));
    if(html==='redirect') return {type:'opaqueredirect',status:0};
    if(typeof html==='function')return html(url);
    return {status:html==='error'?500:200,url,headers:{get:()=>'text/html'},text:async()=>html};
  };
  return {w,calls};
}
test('verified composer warning is marked automatically and cached across tabs',async t=>{
  const send=session(), a=listing(t,send);
  await wait();await wait();
  assert.deepEqual(a.calls,[expected]);
  assert.equal(marks(a.w).length,1);
  const b=listing(t,send);
  await wait();await wait();
  assert.equal(b.calls.length,0);
  assert.equal(marks(b.w).length,1);
});
test('available, incomplete, wrong account, unexpected HTML and error remain unmarked',async t=>{
  const pages=['redirect',meta+profile.replace('comment','photo'),meta+profile.replace('Example',''),meta.replace('Viewer','Other')+profile,'error','login'].map(html=>listing(t,session(),html));
  await wait();await wait();
  for(const a of pages){assert.equal(a.calls.length,1);assert.equal(marks(a.w).length,0)}
});
test('hidden, offscreen and storage failure never start',async t=>{
  const hidden=listing(t,session()), off=listing(t,session()),fail=listing(t,async()=>null);
  Object.defineProperty(hidden.w.document,'hidden',{value:true});
  off.w.HTMLImageElement.prototype.getBoundingClientRect=()=>({width:0});
  await wait();await wait();
  for(const a of [hidden,off,fail]) assert.equal(a.calls.length,0);
});
test('timeout stops further checks',async t=>{
  const a=listing(t,session(),'timeout');
  const timer=a.w.setTimeout.bind(a.w);
  a.w.setTimeout=(fn,ms)=>timer(fn,ms===12000?10:ms);
  await wait();await wait();
  a.w.document.querySelector('a').href='/another';
  await new Promise(resolve=>setTimeout(resolve,2000));
  assert.equal(a.calls.length,1);
});
test('shared start limit and duplicate suppression',async()=>{
  const send=session();
  const claim={...lookup,op:'claim',name:'sample'};
  assert.ok((await send(claim)).start);
  assert.equal((await send(claim)).state,'unknown');
  assert.ok((await send({...claim,name:'second'})).wait>0);
});

test('search listings use only composer GETs and ignore legacy search records',async t=>{
  const store=memory();
  store.data.records=[{scope:origin+'|false||viewer',name:'sample',search:true,state:'found',expires:Date.now()+10000}];
  const send=worker(store);
  const a=listing(t,send);
  a.w.history.replaceState({},'','/app/search?username=Sample');
  await wait();await wait();
  assert.deepEqual(a.calls,[expected]);
  assert.equal(marks(a.w).length,1);
  assert.equal(store.data.records.length,1);
  assert.equal(await send({...lookup,op:'claim',name:'other',search:true}),null);
});
test('failed identity check leaves cards untouched and reports a fixed reason',async t=>{
  const a=listing(t,session(),warning.replace('Viewer','Other'));
  const warnings=[];
  a.w.console.warn=(...args)=>warnings.push(args);
  await wait();await wait();
  assert.deepEqual(warnings,[['[Revealer] Composer checks stopped:', 'account verification']]);
  assert.equal(a.w.document.querySelector('a span'),null);
});

test('username-only visitor resolves by exact search before composer and shows yellow until done',async t=>{
  let now=Date.now();
  const send=worker(memory(),{now:()=>now});
  const html=text=>url=>({status:200,url,headers:{get:()=>'text/html'},text:async()=>text});
  let finish;
  const a=listing(t,send,url=>{
    if(url.includes('/app/search?')){
      now+=1900;
      return html(meta+data([{...row,username:'Sample2'},row]))(url);
    }
    return new Promise(resolve=>{finish=()=>resolve(html(warning)(url))});
  },'<script type="application/json" data-react-data>{"visitors":{"users":[{"username":"Sample","profileUrl":"/Sample"}]}}</script>');
  await wait();
  assert.deepEqual(a.calls,[[origin+'/app/search?username=Sample','GET','error','same-origin'],expected]);
  assert.equal(a.w.document.querySelectorAll('.ip041-pending').length,1);
  assert.equal(marks(a.w).length,0);
  finish();
  await wait();
  assert.equal(a.w.document.querySelector('.ip041-pending'),null);
  assert.equal(marks(a.w).length,1);
});
test('ambiguous, numeric, self, mismatched and missing search IDs never start a composer',async t=>{
  const pages=[[row,{...row,id:'22'}],[{...row,id:22}],[{...row,id:'11'}],[{...row,profileUrl:'/other'}],[]].map(rows=>{
    const a=listing(t,session(),warning,data(rows));
    a.w.history.replaceState({},'','/app/search');
    return a;
  });
  await wait();
  for(const a of pages)assert.equal(a.calls.length,0);
});
test('a recycled card loses yellow and cannot receive the old warning',async t=>{
  const a=listing(t,session(),'timeout');
  await wait();
  assert.ok(a.w.document.querySelector('.ip041-pending'));
  a.w.document.querySelector('a').href='/another';
  await wait();
  assert.equal(a.w.document.querySelector('a span'),null);
  a.w.dispatchEvent(new a.w.Event('pagehide'));
});

test('opening an unchecked profile checks its UID directly and reuses the result',async t=>{
  const send=session(), calls=[];
  const openProfile=()=>{
    const w=page(t,'/Sample?_cs=1',profile.replace('Example',''),send);
    w.fetch=async (url,opts)=>{
      calls.push([url,opts.method,opts.redirect,opts.mode]);
      return {url,status:200,headers:{get:()=>'text/html'},text:async()=>warning};
    };
    return w;
  };
  const w=openProfile();
  await wait();await wait();
  assert.deepEqual(calls,[expected]);
  assert.equal(marks(w).length,2);
  const again=openProfile();
  await wait();
  assert.equal(marks(again).length,2);
  assert.equal(calls.length,1);
});
test('direct check clears yellow on redirect and skips a mismatched composer',async t=>{
  const w=page(t,'/sample',profile,session());
  let finish;
  w.fetch=()=>new Promise(resolve=>{finish=resolve});
  const bad=page(t,'/sample',profile.replace('send?uid=1','send?uid=2'),session());
  let requests=0;
  bad.fetch=()=>{requests++};
  await wait();await wait();
  assert.equal(requests,0);
  assert.equal(w.document.querySelectorAll('.ip041-pending').length,2);
  finish({type:'opaqueredirect'});
  await wait();await wait();
  assert.equal(w.document.querySelector('a span'),null);
});
test('a late Message link triggers the first profile check',async t=>{
  const w=page(t,'/sample',profile.replace('send?uid=1','send?uid=2'),session());
  const calls=[];
  w.fetch=async url=>{calls.push(url);return {type:'opaqueredirect'}};
  await wait();
  w.document.querySelector('a[href*="messages"]').href=expected[0];
  await wait();await wait();
  assert.deepEqual(calls,[expected[0]]);
});

test('photo actions follow the displayed image and leave other routes alone', async t => {
  const url = 'https://ipstatic.net/photos/ab/cd/600x800_11_22.jpg';
  const w = page(t, '/app/photo?pid=22', '<img src="'+url+'">', worker(memory()));
  const img = w.document.querySelector('img');
  Object.defineProperties(img, {offsetWidth:{value:300}, offsetHeight:{value:400}});
  const buttons = () => w.document.querySelectorAll('.ip041-photo-tools button');
  await wait();
  assert.deepEqual(Array.from(buttons(), b=>b.title), ['Open image in new tab','Download image']);
  assert.equal(buttons()[0].parentElement.style.left, '292px');
  img.src = url.replace('_22','_23');
  w.history.pushState({}, '', '/app/photo?pid=23');
  await wait();
  assert.equal(buttons().length, 2);
  w.history.pushState({}, '', '/sample');
  w.dispatchEvent(new w.Event('popstate'));
  await wait();
  assert.equal(buttons().length, 0);
});

test('download requests only accept InterPals photos from the viewer', async () => {
  const saved = [];
  const send = worker(memory(), Date, {download:options=>saved.push(options.url)});
  const viewer = {...sender, url:origin+'/app/photo?pid=22'};
  const url = 'https://ipstatic.net/photos/ab/cd/600x800_11_22.jpg';
  const request = {type:'revealer', op:'download', url};
  assert.equal(await send(request), null);
  for (const bad of [url+'.exe',url.replace('net','net.example'),url.replace('photos','thumbs')])
    assert.equal(await send({...request,url:bad},viewer), null);
  assert.equal(await send(request,viewer), true);
  assert.deepEqual(saved,[url]);
});

test('saved intervals apply to claims and follow-ups without shortening a pending wait', async () => {
  const local = memory(), store = memory();
  let now = 10000;
  const send = worker(store, {now:()=>now}, undefined, local);
  const follow = {...lookup,op:'continue'};
  for (const [intervalMs, expected] of [
    [undefined,1510], [500,1510], [1000,1000], [1510,1510], [2200,2200],
    [1800,1510], [3000,2200], [1,1510]
  ]) {
    await local.set({intervalMs});
    assert.equal((await send({...lookup,op:'claim',name:'user'+now})).start, now);
    assert.equal((await send(follow)).wait, expected);
    now += expected;
    assert.equal((await send(follow)).start, now);
    await local.set({intervalMs:1000});
    assert.equal((await send({...lookup,op:'claim',name:'another'})).wait, expected);
    now += expected;
  }
});

test('popup falls back to the default for a removed half-second preference', async t => {
  const {window:w} = new JSDOM(read('popup.html'), {runScripts:'outside-only'});
  t.after(()=>w.close());
  w.browser = {storage:{local:{get:async()=>({intervalMs:500})}}};
  w.eval(read('popup.js'));
  await new Promise(resolve=>setImmediate(resolve));
  const delay = w.document.querySelector('#delay');
  assert.equal(delay.disabled, false);
  assert.equal(delay.value, '1510');
  assert.deepEqual(Array.from(delay.options, option=>option.value), ['2200','1510','1000']);
});
