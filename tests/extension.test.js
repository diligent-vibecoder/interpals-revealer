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
function memory() {
  return {data:{}, async get(){return structuredClone(this.data);}, async set(v){this.data=v;}};
}
test('serialized writes, isolation, expiry, suspension and reset', async () => {
  let now = 1100;
  const clock = {now:()=>now}, store = memory();
  const send = worker(store,clock);
  await Promise.all([send(write),send({...write,time:999,state:'available'})]);
  assert.equal((await worker(store,clock)(lookup)).length,1);
  assert.equal((await worker(memory(),clock)(lookup)).length,0);
  for (const change of [{url:'https://interpals.net'}, {tab:{incognito:true}}])
    assert.equal((await send(lookup,{...sender,...change})).length,0);
  assert.equal((await send({...lookup,account:'other'})).length,0);
  assert.equal(await send(write,{...sender,url:'https://example.org'}),null);
  for (const change of [{op:'claim'},{name:'a'.repeat(101)},{key:'bad'},{state:'bad'}])
    assert.equal(await send({...write,...change}),null);
  await send({...write,name:'second',state:'unknown'});
  now = 301000;
  assert.equal((await send(lookup)).length,1);
  assert.equal(store.data.records.length,1);
  now = 7201000;
  assert.equal((await send(lookup)).length,0);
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
test('passive source and CSS guardrails',()=>{
  assert.doesNotMatch(content+background,/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|POST|submit|click|dispatchEvent|importScripts|eval|open)\b|\.src\s*=/i);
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
  assert.equal((await send(lookup)).length,0);
});

test('dotted usernames reuse results and scrolling skips full card scans', async t=>{
  const send = worker(memory());
  page(t,'/test.person',profile.replace('/Sample','/Test.Person'),send);
  await wait();
  const w = page(t,'/app/views',`<a href="/TEST.person?_cs=4"><img src="${src}"></a>`,send);
  await wait();
  assert.equal(marks(w).length,1);
  let queries = 0, frames = 0;
  const query = w.document.querySelectorAll.bind(w.document);
  w.document.querySelectorAll = selector => { queries++; return query(selector); };
  w.requestAnimationFrame = callback => { frames++; return w.setTimeout(callback, 1); };
  w.document.querySelector('img').getBoundingClientRect = () => ({left:0,top:0,width:72,height:72});
  for (let i=0;i<10;i++) w.dispatchEvent(new w.Event('scroll'));
  await wait();
  assert.equal(frames,1);
  assert.equal(queries,0);
  assert.equal(marks(w)[0].style.width,'72px');
});
