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
function worker(store, clock = Date) {
  let listener;
  const runtime = {id:'test', onMessage:{addListener(fn) { listener = fn; }}};
  vm.runInNewContext(background, {chrome:{runtime,storage:{session:store}}, URL, Date:clock});
  return (m, s = sender) => new Promise(resolve => {
    if (!listener(m,s,resolve)) resolve(false);
  });
}
function memory(mode = "profile") {
  return {data:{mode}, async get(){return structuredClone(this.data);}, async set(v){Object.assign(this.data,v);}};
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
  assert.doesNotMatch(content+background,/\b(XMLHttpRequest|sendBeacon|WebSocket|POST|submit|click|dispatchEvent|importScripts|eval|open)\b|\.src\s*=/i);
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
function listing(t,send,html=meta+profile){
  const w=page(t,'/app/views',`<a href="/Sample?_cs=4"><img src="${src}"></a>
    <a href="/app/messages/send?uid=22"><img src="${src}"></a>
    <a href="https://example.org/test"><img src="${src}"></a>`,send);
  const calls=[];
  w.HTMLImageElement.prototype.getBoundingClientRect=()=>({top:10,left:10,right:74,bottom:74,width:64,height:64});
  w.fetch=async (url,opts)=>{
    calls.push([url,opts.method,opts.redirect,opts.mode]);
    if(html==='timeout')return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error())));
    return {ok:html!=='error',url,headers:{get:()=>'text/html'},text:async()=>html};
  };
  return {w,calls};
}
test('visible restricted profile is marked automatically and cached across tabs',async t=>{
  const send=session(), a=listing(t,send);
  await wait();await wait();
  assert.deepEqual(a.calls,[[origin+'/Sample','GET','error','same-origin']]);
  assert.equal(marks(a.w).length,1);
  const b=listing(t,send);
  await wait();await wait();
  assert.equal(b.calls.length,0);
  assert.equal(marks(b.w).length,1);
});
test('available, incomplete, wrong account, unexpected HTML and error remain unmarked',async t=>{
  const pages=[meta+profile.replace('comment','photo'),meta+profile.replace('Example',''),meta.replace('Viewer','Other')+profile,'error','login'].map(html=>listing(t,session(),html));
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

const missing = meta + '<h2>Can’t find <strong>@sample</strong></h2>';
test('default search preserves filters, distinguishes exclusion and invalidates on search navigation',async t=>{
  const store=memory();
  delete store.data.mode;
  const send=worker(store);
  const a=listing(t,send,missing);
  await wait();await wait();
  assert.deepEqual(a.calls,[[origin+'/app/search?offset=0&page=1&username=Sample','GET','error','same-origin']]);
  assert.equal(marks(a.w)[0].getAttribute('aria-label'),'Not found under your current search preferences');
  page(t,'/app/search?city=example','',send);
  await wait();
  a.w.dispatchEvent(new a.w.Event('focus'));
  await wait();
  assert.equal(marks(a.w).length,0);
});
test('exact results, prefix collisions, stale, localized and conflicting headings',async t=>{
  const link='<a href="/SAMPLE?_cs=1">Sample</a>';
  const cases=[meta+link,meta+'<a href="/sample2">Sample2</a>',missing.replace('@sample','@sample2'),
    meta+'<h2>Nicht gefunden @sample</h2>',missing+link,missing.replace('Viewer','Other')];
  const pages=cases.map(html=>{
    const store=memory('search');
    return {...listing(t,worker(store),html),store};
  });
  await wait();await wait();
  for(const [index,a] of pages.entries()){
    assert.equal(marks(a.w).length,0);
    assert.equal(a.store.data.records[0].state,index===0?'found':'unknown');
  }
});
test('passive suppresses requests and combined retains independent observations',async t=>{
  const passive=listing(t,worker(memory('passive')));
  const store=memory('both'), send=worker(store);
  await send({...write,time:Date.now(),state:'available'});
  const both=listing(t,send,missing);
  await wait();await wait();
  assert.equal(passive.calls.length,0);
  assert.equal(marks(both.w).length,1);
  assert.deepEqual(Array.from(store.data.records,r=>r.state),['available','excluded']);
});
test('non-heading exact empty state with corroborating filter text marks listing',async t=>{
  const a=listing(t,worker(memory('search')),meta+"<main><div>Can't find @sample</div><p>No results found. Try changing your search filters.</p></main>");
  await wait();await wait();
  assert.equal(a.calls.length,1);
  assert.equal(marks(a.w).length,1);
});
test('unrecognized search response stops document and manual profile remains independent',async t=>{
  const send=worker(memory('search'));
  const a=listing(t,send,meta+'<main></main>');
  await wait();await wait();
  a.w.document.querySelector('a').href='/another';
  const full=page(t,'/Sample',profile,send);
  await wait();
  assert.equal(marks(full).length,2);
  assert.equal(marks(a.w).length,0);
  assert.equal(a.calls.length,1);
});
test('combined checks profile first even when search would fail',async t=>{
  const a=listing(t,worker(memory('both')),meta+profile);
  await wait();await wait();
  assert.equal(a.calls[0][0],origin+'/Sample');
  assert.equal(marks(a.w).length,1);
});
test('uncorroborated ordinary text does not mark a card',async t=>{
  const a=listing(t,worker(memory('search')),meta+"<main><div>Can't find @sample</div></main>");
  await wait();await wait();
  assert.equal(marks(a.w).length,0);
});
test('manual profile observation survives return to search-only listing after failed search',async t=>{
  const store=memory('search'),send=worker(store);
  const a=listing(t,send,meta+'<main></main>');
  await wait();await wait();
  const full=page(t,'/Sample',profile,send);
  await wait();
  assert.equal(marks(full).length,2);
  assert.ok(store.data.records.some(r=>!r.search && r.state==='restricted'));
  a.w.dispatchEvent(new a.w.Event('focus'));
  await wait();
  assert.equal(marks(a.w).length,1);
  assert.match(marks(a.w)[0].title,/reply controls/);
  assert.equal(a.calls.length,1);
  full.document.querySelector('button').dataset.anchorKind='about';
  await wait();
  a.w.dispatchEvent(new a.w.Event('focus'));
  await wait();
  assert.equal(marks(a.w).length,0);
});
test('cached profile restriction survives exact search hit and search filter changes',async t=>{
  const send=worker(memory('search'));
  page(t,'/Sample',profile,send);
  await wait();
  const a=listing(t,send,meta+'<a href="/Sample">Sample</a>');
  await wait();await wait();
  assert.equal(marks(a.w).length,1);
  assert.match(marks(a.w)[0].title,/reply controls/);
  assert.equal(a.calls.length,1);
  assert.match(a.calls[0][0],/app\/search/);
  page(t,'/app/search?city=example','',send);
  await wait();
  a.w.dispatchEvent(new a.w.Event('pageshow'));
  await wait();
  assert.equal(marks(a.w).length,1);
});
const line = w => w.document.querySelector('.ip041-line');
test('pending line becomes green on exact search match and resets on card recycling',async t=>{
  const a=listing(t,worker(memory('search')));
  let finish;
  a.w.fetch=async url=>({ok:true,url,headers:{get:()=>'text/html'},text:()=>new Promise(resolve=>{finish=resolve;})});
  await wait();await wait();
  assert.equal(line(a.w).dataset.state,'pending');
  assert.equal(a.w.getComputedStyle(line(a.w)).pointerEvents,'none');
  assert.equal(line(a.w).style.width,'64px');
  finish(meta+'<a href="/Sample">Sample</a>');
  await wait();await wait();
  assert.equal(line(a.w).dataset.state,'found');
  assert.match(line(a.w).getAttribute('aria-label'),/Messaging permission unknown/);
  a.w.document.querySelector('a').href='/another';
  await wait();
  assert.equal(line(a.w).dataset.state,'pending');
  assert.equal(a.w.document.querySelectorAll('.ip041-line').length,1);
});
test('passive observation transitions between pending, cross and green with no requests',async t=>{
  const send=worker(memory('passive')), a=listing(t,send);
  await wait();
  assert.equal(line(a.w).dataset.state,'pending');
  for(const state of ['restricted','available','unknown']){
    await send({...write,state,time:Date.now()});
    a.w.dispatchEvent(new a.w.Event('focus'));
    await wait();
    const el=a.w.document.querySelector('.ip041-cross,.ip041-line');
    assert.equal(el.dataset.state,state==='unknown'?'pending':state);
    assert.equal(el.querySelectorAll('svg').length,state==='restricted'?1:0);
  }
  assert.equal(a.calls.length,0);
});
test('combined needs both checks for green, inconclusive stays yellow, exclusion replaces line',async t=>{
  const send=worker(memory('both'));
  await send({...write,time:Date.now(),state:'available'});
  const both=listing(t,send,meta+'<a href="/sample">Sample</a>');
  const unknown=listing(t,worker(memory('search')),meta+'<main></main>');
  const excluded=listing(t,worker(memory('search')),missing);
  await wait();await wait();
  assert.equal(line(both.w).dataset.state,'both');
  assert.equal(line(unknown.w).dataset.state,'pending');
  assert.equal(line(excluded.w),null);
  assert.equal(marks(excluded.w).length,1);
});
