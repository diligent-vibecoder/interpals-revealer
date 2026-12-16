(() => {
  'use strict';
  const REPLY = 'button.js-anchor-reply';
  const api = globalThis.browser ?? chrome;
  const marked = new Map();
  let scanTimer, expiryTimer, route, account, observed, generation = 0;
  let results = new Map();
  async function message(op, fields = {}) {
    try {
      return await api.runtime.sendMessage({type:'revealer', op, account, ...fields});
    } catch { return null; }
  }
  const self = () => document.querySelector('meta[name="username"]')?.content?.toLowerCase();
  function urlFor(value, base = location.href) {
    if (!value) return null;
    try { const u = new URL(value, base); return u.origin === location.origin ? u : null; }
    catch { return null; }
  }
  function nameOf(u) {
    if (!u || !/^\/[\w.-]{1,100}\/?$/.test(u.pathname)) return null;
    return u.pathname.replace(/^\/|\/$/g,'').toLowerCase();
  }
  function profile(root, expected, base) {
    if (!expected || expected === self()) return null;
    const user = root.querySelector('meta[name="user-id"]');
    const canonical = urlFor(root.querySelector('link[rel="canonical"]')?.getAttribute('href') || '', base);
    if (!/^\d+$/.test(user?.content || '') || nameOf(canonical) !== expected) return null;
    const photos = [...root.querySelectorAll('img#main-photo, img[alt*="main profile photo" i]')].filter(img => {
      if (!img.closest('a[href]')) return false;
      const match = img.alt.trim().match(/^(.+?)['’]s main profile photo$/i);
      return match ? match[1].toLowerCase() === expected : img.id === 'main-photo';
    });
    const photoLinks = photos.map(img => img.closest('a[href]'));
    const uid = photoLinks.map(a => urlFor(a.getAttribute('href'),base)).find(u => u?.pathname === '/app/photo')?.searchParams.get('uid');
    if (photoLinks.some(a => {
      const url = urlFor(a.getAttribute('href'),base);
      return url?.pathname !== '/app/photo' || url.searchParams.get('uid') !== uid;
    })) return null;
    if (!uid || !/^\d+$/.test(uid) || uid === user.content) return null;
    const buttons = [...root.querySelectorAll('a[href*="/app/messages/send?"]')].filter(a => {
      if (a.closest('dialog, [role="dialog"]') || a.getAttribute('x-ref') === 'viewConversation') return false;
      const u = urlFor(a.getAttribute('href'),base);
      return u?.pathname === '/app/messages/send' && u.searchParams.get('uid') === uid;
    });
    const about = root.querySelector('#profile-description [data-profile-text]');
    const hasAbout = !!about?.textContent.trim();
    const hasRealPhoto = photos.some(i => /^https:\/\/(?:[\w-]+\.)*ipstatic\.net\/thumbs\//i.test(i.currentSrc || i.src));
    // Only the observed profile reply controls, not comments, navbar or feed controls.
    const reply = root.querySelector(`${REPLY}[data-anchor-kind="photo"], ${REPLY}[data-anchor-kind="about"]`);
    // Conservative heuristic: absent reply controls are meaningful only on a complete,
    // recognizable profile with both a real photo and a nonempty About Me section.
    // A Languages reply alone is conflicting evidence, not proof either way.
    const languages = root.querySelector(`${REPLY}[data-anchor-kind="languages"]`);
    const complete = hasAbout && hasRealPhoto && buttons.length > 0;
    const state = reply ? 'available' : (complete && !languages ? 'restricted' : 'unknown');
    return {state, photoLinks, buttons};
  }
  function setMark(host, img = null, state = 'restricted') {
    if (!host?.isConnected) return;
    let span = marked.get(host);
    if (!span?.isConnected) {
      span = document.createElement('span');
      span.setAttribute('role','img');
      if (getComputedStyle(host).position === 'static') host.classList.add('ip041-position');
      host.append(span); marked.set(host,span);
    }
    const cross = state === 'excluded' || state === 'restricted';
    const cls = cross ? 'ip041-cross' : 'ip041-line';
    if (span.className !== cls) span.className = cls;
    span.dataset.state = state;
    if (!cross && span.firstChild) span.replaceChildren();
    if (cross && !span.firstChild) {
      const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none');
      svg.setAttribute('aria-hidden','true');
      for (const [stroke,width] of [['#350000','8'],['#ff2424','5']]) {
        const p = document.createElementNS(ns,'path'); p.setAttribute('d','M 12 12 L 88 88 M 88 12 L 12 88');
        p.setAttribute('stroke',stroke); p.setAttribute('stroke-width',width);
        p.setAttribute('stroke-linecap','round'); p.setAttribute('fill','none'); svg.append(p);
      }
      span.append(svg);
    }
    span.title = {
      excluded:'Not found under your current search preferences',
      restricted:'Likely messaging restricted (reply controls absent)',
      pending:'Unchecked or inconclusive',
      found:'Found in search. Messaging permission unknown.',
      available:'Profile reply controls found',
      both:'Found in search and profile reply controls found'
    }[state];
    span.setAttribute('aria-label',span.title);
    if (img) {
      const a = host.getBoundingClientRect(), b = img.getBoundingClientRect();
      const position = `left:${b.left-a.left-host.clientLeft+host.scrollLeft}px;top:${b.top-a.top-host.clientTop+host.scrollTop}px;width:${b.width}px;height:${b.height}px;right:auto;bottom:auto;`;
      if (span.getAttribute('style') !== position) span.setAttribute('style', position);
    } else span.removeAttribute('style');
  }
  function clearMarksExcept(keep) {
    for (const [el,span] of marked) if (!keep.has(el)) {
      span.remove(); el.classList.remove('ip041-position'); marked.delete(el);
    }
  }
  const avatar = i => /ipstatic\.net\/thumbs\/|\/images\/blanks\/empty-/i.test(i.currentSrc || i.getAttribute('src') || i.getAttribute('data-src') || '');
  function photoKey(value) {
    try { return new URL(value,location.href).pathname.split('/').pop(); } catch { return ''; }
  }
  function cards() {
    const out = [], seen = new Set();
    function add(name,img,u) {
      if (!name || name === account || !img?.parentElement || seen.has(img)) return;
      seen.add(img); out.push({name,path:u.pathname.split('/')[1],host:img.parentElement,img});
    }
    // Generic rendered profile links, including image-only and combined cards.
    for (const a of document.querySelectorAll('a[href]')) {
      const u = urlFor(a.getAttribute('href')), name = nameOf(u);
      if (!name || name === account) continue;
      for (const img of a.querySelectorAll('img')) if (avatar(img)) { add(name,img,u); break; }
    }
    // Home page visitors have a separate React data source; match avatar filename
    // (independent of thumbnail resolution) or a unique username within that slot.
    const slot = document.querySelector('[data-react-slot="visitors"]');
    const unlinked = slot ? [...slot.querySelectorAll('img')].filter(img =>
      !img.closest('a[href]') && avatar(img)) : [];
    if (unlinked.length) {
      let users = [];
      for (const script of document.querySelectorAll('script[data-react-data]')) {
        try { const data = JSON.parse(script.textContent); if (Array.isArray(data.visitors?.users)) {users = data.visitors.users; break;} } catch {}
      }
      for (const img of unlinked) {
        const key = photoKey(img.currentSrc || img.getAttribute('src') || img.getAttribute('data-src'));
        const alt = (img.alt || '').trim().toLowerCase();
        const matches = users.filter(u => u && ((key && !key.startsWith('empty-') && photoKey(u.avatarUrl) === key) || (alt && String(u.username || '').toLowerCase() === alt)));
        if (matches.length !== 1) continue;
        const u = urlFor(matches[0].profileUrl), name = nameOf(u);
        if (name === String(matches[0].username).toLowerCase()) add(name,img,u);
      }
    }
    const counts = new Map();
    for (const {host} of out) counts.set(host, (counts.get(host) || 0) + 1);
    return out.filter(({host}) => counts.get(host) === 1);
  }
  function visible(el) {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 24 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth || getComputedStyle(el).visibility !== 'visible') return false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), q = p.getBoundingClientRect();
      if (/(hidden|auto|scroll|clip)/.test(s.overflowX) && (r.right <= q.left || r.left >= q.right)) return false;
      if (/(hidden|auto|scroll|clip)/.test(s.overflowY) && (r.bottom <= q.top || r.top >= q.bottom)) return false;
    }
    return true;
  }
  let active, busy = false, stopped = false, ready = false, count = 0, wake;
  const attempted = new Set();
  const listing = () => /^\/(?:app\/(?:account|home|search|views|visitors|discover|online|friends|bookmarks)\/?)?$/.test(location.pathname);

  let mode, revision = 0;
  const onSearch = () => /^\/app\/search\/?$/.test(location.pathname);
  function invalidateSearch() {
    revision++;
    active?.abort();
    for (const key of results.keys()) if (key.startsWith('search:')) results.delete(key);
    for (const key of attempted) if (key.startsWith('search:')) attempted.delete(key);
    message('invalidate');
    refresh();
    schedule();
  }

  function searchResult(root, name, base) {
    const found = [...root.querySelectorAll('a[href]')].some(a =>
      nameOf(urlFor(a.getAttribute('href'), base)) === name);
    // A non-semantic title needs the matching empty-state explanation beside it.
    const normalize = el => el.textContent.trim().replace(/\s+/g,' ').toLowerCase().replace('’',"'");
    const missing = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')]
      .map(normalize)
      .filter(text => text.startsWith("can't find @"));
    for (const el of root.querySelectorAll('div,span,p,strong')) {
      if (!el.firstElementChild && el.parentElement &&
          !el.closest('script,style,[hidden],textarea,nav,aside') &&
          normalize(el).startsWith("can't find @") &&
          [...el.parentElement.children].some(sibling =>
            normalize(sibling) === 'no results found. try changing your search filters.')) {
        missing.push(normalize(el));
      }
    }
    if (missing.length) {
      if (found || missing.some(text => text !== "can't find @" + name)) return null;
      return {state:'excluded'};
    }
    return found ? {state:'found'} : null;
  }

  async function check(items) {
    if (!ready || busy || stopped || document.hidden || count >= 30 || wake) return;
    const methods = mode === 'both' ? ['profile','search'] : [mode];
    const prefix = method => method === 'search' ? 'search:' : '';
    const pending = name => methods.find(method => {
      const key = prefix(method) + name;
      return !attempted.has(key) && !(results.get(key)?.expires > Date.now());
    });
    if (mode === 'passive') return;
    const card = items.find(c => pending(c.name) && visible(c.img));
    if (!card) return;
    const {name} = card;
    const method = pending(name);
    const key = prefix(method) + name;
    const search = method === 'search';
    const version = revision;
    const source = search ? {search:true} : {};
    const current = route, viewer = account;
    const validPage = () => version === revision && location.href === current && viewer === self() && route === current;
    busy = true;
    let timeout, stage = 'request scheduling';
    try {
      const claim = await message('claim', {name,...source});
      if (!validPage()) return;
      if (!claim) throw Error();
      if (claim.wait) {
        wake = setTimeout(() => { wake = null; schedule(); }, claim.wait);
        return;
      }
      if (claim.state) {
        results.set(key, claim);
        return;
      }
      if (document.hidden || !card.img.isConnected || !visible(card.img) ||
          !cards().some(c => c.img === card.img && c.name === name)) return;
      attempted.add(key);
      count++;
      active = new AbortController();
      timeout = setTimeout(() => active.abort(), 12000);
      const url = new URL(search ? '/app/search' : '/' + card.path, location.origin);
      if (search) {
        url.searchParams.set('offset','0');
        url.searchParams.set('page','1');
        url.searchParams.set('username',card.path);
      } else if (nameOf(url) !== name || url.origin !== location.origin) throw Error();
      stage = 'request or response validation';
      const response = await fetch(url.href, {method:'GET', mode:'same-origin',
        credentials:'same-origin', redirect:'error', signal:active.signal});
      if (!response.ok || response.url !== url.href ||
          !/^text\/html\b/i.test(response.headers.get('content-type') || '')) throw Error();
      const html = await response.text();
      if (!validPage()) return;
      const template = document.createElement('template');
      template.innerHTML = html;
      stage = 'account verification';
      const root = template.content;
      if (root.querySelector('meta[name="username"]')?.content.toLowerCase() !== viewer ||
          root.querySelector('meta[name="user-id"]')?.content !== document.querySelector('meta[name="user-id"]')?.content)
        throw Error();
      stage = search ? 'unrecognized search results' : 'unrecognized profile';
      const result = search ? searchResult(root, name, url.href) : profile(root, name, url.href);
      if (!result) throw Error();
      stage = 'session storage';
      const saved = await message('observe', {name, ...source, state:result.state, time:claim.start});
      if (!saved) throw Error();
      if (validPage()) refresh();
    } catch {
      if (validPage()) {
        stopped = true;
        console.warn('[Revealer] Checks stopped:', method, stage);
      }
    } finally {
      clearTimeout(timeout);
      active = null;
      busy = false;
      schedule();
    }
  }

  function refresh() {
    ready = false;
    const token = ++generation;

    clearTimeout(expiryTimer);
    if (!listing()) return;
    if (!account || !/^\d+$/.test(document.querySelector('meta[name="user-id"]')?.content || '')) {
      console.warn('[Revealer] Missing viewer metadata. Listing checks unavailable.');
      return;
    }
    message('lookup').then(data => {
      if (token !== generation) return;
      if (!data) return console.warn('[Revealer] Session lookup unavailable');
      const {entries} = data;
      mode = data.mode;
      ready = true;
      results = new Map(entries);
      if (entries.length) expiryTimer = setTimeout(() => {
        refresh();
        schedule();
      }, Math.max(0, Math.min(...entries.map(([, r]) => r.expires)) - Date.now()));
      schedule();
    });
  }

  function scan() {
    scanTimer = null;
    const viewer = self();
    if (route !== location.href || account !== viewer) {
      if (route?.split('#')[0] !== location.href.split('#')[0] || account !== viewer) {
        active?.abort();
        results.clear();
        attempted.clear();
        count = 0;
      }
      route = location.href;
      account = viewer;
      observed = null;
      if (account && onSearch()) invalidateSearch();
      else refresh();
    }
    const keep = new Set();
    const name = nameOf(urlFor(route));
    const full = profile(document, name, route);
    if (full) {
      if (!account && !observed) {
        observed = 'local';
        console.warn('[Revealer] Missing viewer name. Profile detection is local only.');
      }
      if (account && observed !== full.state) {
        observed = full.state;
        message('observe', {name, state:full.state, time:Date.now()}).then(saved => {
          if (!saved) console.warn('[Revealer] Profile observation could not be saved');
        });
      }
      if (full.state === 'restricted') {
        for (const el of [...full.photoLinks,...full.buttons]) {
          keep.add(el);
          setMark(el);
        }
      }
    } else if (!name && account && listing()) {
      const items = cards();
      check(items);
      for (const card of items) {
        const record = results.get(card.name);
        const hit = results.get('search:' + card.name);
        const excluded = (mode === 'search' || mode === 'both') &&
          hit?.state === 'excluded' && hit.expires > Date.now();
        const now = Date.now();
        const profileState = record?.expires > now ? record.state : 'unknown';
        const found = hit?.state === 'found' && hit.expires > now;
        let state = 'pending';
        if (excluded) state = 'excluded';
        else if (profileState === 'restricted') state = 'restricted';
        else if (mode === 'search' && found) state = 'found';
        else if (profileState === 'available') {
          if (mode === 'both' && found) state = 'both';
          if (mode === 'profile' || mode === 'passive') state = 'available';
        }
        keep.add(card.host);
        setMark(card.host, card.img, state);
      }
    }
    clearMarksExcept(keep);
  }
  function schedule() {
    if (scanTimer == null) scanTimer = setTimeout(scan, 80);
  }
  new MutationObserver(records => {
    if (records.some(r => r.type !== 'childList' ||
        [...r.addedNodes,...r.removedNodes].some(n => !n.matches?.('.ip041-cross,.ip041-line')))) schedule();
  }).observe(document.documentElement, {
    childList:true, subtree:true, attributes:true, characterData:true,
    attributeFilter:['href','src','srcset','alt','data-src','content','data-anchor-kind','class','id','role','x-ref','data-profile-text','data-react-slot']
  });
  document.addEventListener('change', () => {
    if (account && onSearch()) invalidateSearch();
  }, true);
  window.addEventListener('scroll', schedule, {capture:true, passive:true});
  window.addEventListener('pagehide', () => active?.abort());
  for (const event of ['resize','popstate','hashchange']) window.addEventListener(event, schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  for (const event of ['pageshow','focus','visibilitychange']) {
    window.addEventListener(event, () => { if (route === location.href && account === self() && listing()) refresh(); schedule(); });
  }
  document.addEventListener('load', e => { if (e.target instanceof HTMLImageElement) schedule(); }, true);
  schedule();
})();
