'use strict';
const api = globalThis.browser ?? chrome;
const valid = s => typeof s === 'string' && /^[a-z0-9_.-]{1,100}$/.test(s);
const lifetime = state => state === 'unknown' ? 300000 : 7200000;
let tail = Promise.resolve();

async function reserve(now, updates = {}) {
  const store = api.storage.session;
  const {nextStart = 0} = await store.get('nextStart');
  if (nextStart > now) return {wait:nextStart - now};
  const {intervalMs} = await api.storage.local.get('intervalMs');
  const preference = intervalMs === 3000 ? 2200 : intervalMs;
  const delay = [1000, 1510, 2200].includes(preference) ? preference : 1510;
  await store.set({...updates, nextStart:now + delay});
  return {start:now};
}

async function handle(m, sender) {
  const origin = new URL(sender.url).origin;
  if (!['https://interpals.net', 'https://www.interpals.net'].includes(origin) ||
      sender.id !== api.runtime.id || sender.frameId !== 0 ||
      typeof sender.tab?.incognito !== 'boolean') return null;

  if (m.op === 'download') {
    if (!/^\/app\/photo\/?$/.test(new URL(sender.url).pathname) ||
        typeof m.url !== 'string' ||
        !/^https:\/\/ipstatic\.net\/photos\/(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png|webp|gif)(?:\?[^#]*)?$/i.test(m.url)) return null;
    const options = {url:m.url};
    if (sender.tab.incognito && globalThis.browser) options.incognito = true;
    await api.downloads.download(options);
    return true;
  }
  if (!valid(m.account)) return null;

  // A second request after username resolution shares the same global rate limit.
  if (m.op === 'continue') {
    if (Object.keys(m).length !== 3) return null;
    return reserve(Date.now());
  }
  const claim = m.op === 'claim';
  const write = m.op === 'observe';
  const now = Date.now();
  const size = Object.keys(m).length;
  if (write) {
    if (size !== 6 || !valid(m.name) ||
        !['unknown','available','restricted'].includes(m.state) ||
        !Number.isSafeInteger(m.time) || m.time > now || now - m.time >= lifetime(m.state)) return null;
  } else if (claim) {
    if (size !== 4 || !valid(m.name) || m.name === m.account) return null;
  } else if (m.op !== 'lookup' || size !== 3) return null;

  const scope = [origin, sender.tab.incognito, sender.tab.cookieStoreId ?? '', m.account].join('|');
  const store = api.storage.session;
  const {records = []} = await store.get('records');
  const matches = r => r.scope === scope && r.name === m.name;
  const fresh = records.filter(r => r.expires > now && !r.search);
  if (claim) {
    const known = fresh.find(matches);
    if (known) return {state:known.state, expires:known.expires};
    // Store an inconclusive result first to suppress duplicate checks across tabs.
    fresh.push({scope, name:m.name, time:now, state:'unknown', expires:now+lifetime('unknown')});
    return reserve(now, {records:fresh.slice(-500)});
  }
  if (write) {
    const index = fresh.findIndex(matches);
    if (index >= 0 && fresh[index].time > m.time) return null;
    if (index >= 0) fresh.splice(index, 1);
    const {name, state, time} = m;
    fresh.push({scope, name, state, time, expires: time + lifetime(state)});
  }
  if (write || fresh.length !== records.length) await store.set({records: fresh.slice(-500)});
  if (write) return true;
  return {entries:fresh.filter(r => r.scope === scope)
    .map(r => [r.name, {state:r.state, expires:r.expires}])};
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'revealer') return false;
  const task = tail.then(() => handle(message, sender)).catch(() => null);
  tail = task;
  task.then(respond);
  return true;
});
