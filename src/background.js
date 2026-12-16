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

  const write = m.op === 'observe';
  const now = Date.now();
  if (write) {
    if (Object.keys(m).length !== 6 || !valid(m.name) ||
        !['unknown','available','restricted'].includes(m.state) ||
        !Number.isSafeInteger(m.time) || m.time > now || now - m.time >= lifetime(m.state)) return null;
  } else if (m.op !== 'lookup' || Object.keys(m).length !== 3) return null;

  const scope = [origin, sender.tab.incognito, sender.tab.cookieStoreId ?? '', m.account].join('|');
  const store = api.storage.session;
  const {records = []} = await store.get('records');
  const fresh = records.filter(r => r.expires > now);
  if (write) {
    const index = fresh.findIndex(r => r.scope === scope && r.name === m.name);
    if (index >= 0 && fresh[index].time > m.time) return null;
    if (index >= 0) fresh.splice(index, 1);
    const {name, state, time} = m;
    fresh.push({scope, name, state, time, expires: time + lifetime(state)});
  }
  if (write || fresh.length !== records.length) await store.set({records: fresh.slice(-500)});
  if (write) return true;
  return fresh.filter(r => r.scope === scope && r.state === 'restricted')
    .map(r => [r.name, r.expires]);
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'revealer') return false;
  const task = tail.then(() => handle(message, sender)).catch(() => null);
  tail = task;
  task.then(respond);
  return true;
});
