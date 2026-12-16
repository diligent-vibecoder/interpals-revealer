'use strict';
const api = globalThis.browser ?? chrome;
const valid = s => typeof s === 'string' && /^[a-z0-9_.-]{1,100}$/.test(s);
const lifetime = state => state === 'unknown' ? 300000 : 7200000;
let tail = Promise.resolve();

async function handle(m, sender) {
  const origin = new URL(sender.url).origin;
  if (!['https://interpals.net', 'https://www.interpals.net'].includes(origin) ||
      sender.id !== api.runtime.id || sender.frameId !== 0 ||
      typeof sender.tab?.incognito !== 'boolean' || !valid(m.account)) return null;

  const claim = m.op === 'claim';
  const write = m.op === 'observe';
  const now = Date.now();
  const search = m.search === true;
  const size = Object.keys(m).length - Number(search);
  const invalidate = m.op === 'invalidate';
  if (write) {
    if (size !== 6 || !valid(m.name) ||
        !(search ? ['found','excluded'] : ['unknown','available','restricted']).includes(m.state) ||
        !Number.isSafeInteger(m.time) || m.time > now || now - m.time >= lifetime(m.state)) return null;
  } else if (claim) {
    if (size !== 4 || !valid(m.name) || m.name === m.account) return null;
  } else if ((!invalidate && m.op !== 'lookup') || Object.keys(m).length !== 3) return null;

  const scope = [origin, sender.tab.incognito, sender.tab.cookieStoreId ?? '', m.account].join('|');
  const store = api.storage.session;
  const {records = [], mode = 'search'} = await store.get(['records','mode']);
  if (invalidate) {
    await store.set({records:records.filter(r => r.scope !== scope || !r.search)});
    return true;
  }
  const matches = r => r.scope === scope && r.name === m.name && !!r.search === search;
  const fresh = records.filter(r => r.expires > now);
  if (claim) {
    if (mode !== "both" && mode !== (search ? "search" : "profile")) return null;
    const known = fresh.find(matches);
    if (known) return {state:known.state, expires:known.expires};
    // Store an inconclusive result first to suppress duplicate checks across tabs.
    const {nextStart = 0} = await store.get('nextStart');
    if (nextStart > now) return {wait:nextStart - now};
    fresh.push({scope, search, name:m.name, time:now, state:'unknown', expires:now+lifetime('unknown')});
    await store.set({records:fresh.slice(-500), nextStart:now+1800});
    return {start:now};
  }
  if (write) {
    const index = fresh.findIndex(matches);
    if (search && (index < 0 || fresh[index].time !== m.time)) return null;
    if (index >= 0 && fresh[index].time > m.time) return null;
    if (index >= 0) fresh.splice(index, 1);
    const {name, state, time} = m;
    fresh.push({scope, search, name, state, time, expires: time + lifetime(state)});
  }
  if (write || fresh.length !== records.length) await store.set({records: fresh.slice(-500)});
  if (write) return true;
  return {mode, entries:fresh.filter(r => r.scope === scope)
    .map(r => [r.search ? 'search:' + r.name : r.name, {state:r.state, expires:r.expires}])};
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'revealer') return false;
  const task = tail.then(() => handle(message, sender)).catch(() => null);
  tail = task;
  task.then(respond);
  return true;
});
