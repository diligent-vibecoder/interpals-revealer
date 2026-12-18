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
  function profile(root, expected, base, reject = () => null) {
    if (!expected || expected === self()) return null;
    const user = root.querySelector('meta[name="user-id"]');
    const canonical = urlFor(root.querySelector('link[rel="canonical"]')?.getAttribute('href') || '', base);
    if (!/^\d+$/.test(user?.content || '')) return reject('invalid viewer ID');
    if (!canonical) return reject('missing or invalid canonical link');
    if (nameOf(canonical) !== expected) return reject('canonical profile mismatch');
    const photos = [...root.querySelectorAll('img#main-photo, img[alt*="main profile photo" i]')].filter(img => {
      if (!img.closest('a[href]')) return false;
      const match = img.alt.trim().match(/^(.+?)['’]s main profile photo$/i);
      return match ? match[1].toLowerCase() === expected : img.id === 'main-photo';
    });
    const photoLinks = photos.map(img => img.closest('a[href]'));
    if (!photoLinks.length) return reject('no matching main photo link');
    const uid = photoLinks.map(a => urlFor(a.getAttribute('href'),base)).find(u => u?.pathname === '/app/photo')?.searchParams.get('uid');
    if (photoLinks.some(a => {
      const url = urlFor(a.getAttribute('href'),base);
      return url?.pathname !== '/app/photo' || url.searchParams.get('uid') !== uid;
    })) return reject('inconsistent photo links');
    if (!uid || !/^\d+$/.test(uid) || uid === user.content) return reject('missing or invalid photo owner');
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
    return {state, photoLinks, buttons, uid};
  }
  function setMark(host, img = null, pending = false) {
    if (!host?.isConnected) return;
    let span = marked.get(host);
    if (!span?.isConnected) {
      span = document.createElement('span');
      span.setAttribute('role','img');
      if (getComputedStyle(host).position === 'static') host.classList.add('ip041-position');
      host.append(span); marked.set(host,span);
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
    const kind = pending ? 'ip041-pending' : 'ip041-cross';
    if (span.className !== kind) span.className = kind;
    span.title = pending ? 'Checking messaging restrictions' : 'Likely messaging restriction';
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

  const onSearch = () => /^\/app\/search\/?$/.test(location.pathname);
  function listingCards() {
    const items = cards();
    if (!onSearch()) return items;
    // Keep peripheral avatars out of the results, including the visitors widget.
    const region = 'main,[role="main"],[data-react-slot="search"],[data-react-slot="search-results"]';
    const scoped = document.querySelector(region);
    return items.filter(({img}) =>
      !img.closest('nav,aside,footer,[role="navigation"],[role="complementary"],[role="dialog"],[data-react-slot="visitors"],[hidden],[aria-hidden="true"]') &&
      (!scoped || img.closest(region)) && !img.closest('body > header'));
  }

  const viewerId = () => document.querySelector('meta[name="user-id"]')?.content;
  function targetId(root, name, viewer) {
    const ids = new Set();
    for (const script of root.querySelectorAll('script[data-react-data]')) {
      let data;
      try { data = JSON.parse(script.textContent); } catch { continue; }
      for (const rows of [data?.rows, data?.visitors?.users]) {
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          if (typeof row?.username !== 'string' || row.username.toLowerCase() !== name) continue;
          // Visitor lists can contain a username without a usable ID.
          if (rows === data.visitors?.users && typeof row.id !== 'string') continue;
          if ((data.viewerId != null && data.viewerId !== viewer) ||
              nameOf(urlFor(row.profileUrl)) !== name || typeof row.id !== 'string' ||
              !/^[1-9]\d{0,19}$/.test(row.id) || row.id === viewer) return null;
          ids.add(row.id);
        }
      }
    }
    return ids.size > 1 ? null : ids.values().next().value;
  }
  function privacyWarning(root) {
    // Match the site's inline call without evaluating scripts or inspecting conversations.
    return [...root.querySelectorAll('script:not([src])')].some(script =>
      /^\s*window\.showWarning\?\.\(\s*"This user's privacy settings do not allow you to contact them\."\s*,/m.test(script.textContent));
  }
  let pending;
  async function check(items) {
    if (!ready || busy || stopped || document.hidden || count >= 30 || wake) return;
    const card = items.find(c => !attempted.has(c.name) &&
      !(results.get(c.name)?.expires > Date.now()) && (c.uid || visible(c.img)));
    if (!card) return;
    const {name} = card;
    const current = route, viewer = account, id = viewerId();
    const validPage = () => id === viewerId() && location.href === current && viewer === self() && route === current;
    const matchesCard = () => {
      if (!card.uid) return visible(card.img) &&
        listingCards().some(c => c.img === card.img && c.name === name);
      const full = profile(document, name, current);
      return full?.uid === card.uid && full.buttons.length > 0;
    };
    busy = true;
    let timeout, stage = 'request scheduling';
    try {
      const claim = await message('claim', {name});
      if (!validPage()) return;
      if (!claim) throw Error();
      if (claim.wait) {
        wake = setTimeout(() => { wake = null; schedule(); }, claim.wait);
        return;
      }
      if (claim.state) {
        results.set(name, claim);
        return;
      }
      if (document.hidden || !matchesCard()) return;
      attempted.add(name);
      const embedded = card.uid || targetId(document, name, id);
      let uid = embedded;
      if (uid === null || (!uid && onSearch())) return;
      pending = card;
      if (card.uid) schedule();
      else setMark(card.host, card.img, true);
      active = new AbortController();
      async function request(url, composer) {
        count++;
        timeout = setTimeout(() => active.abort(), 12000);
        stage = 'request failed';
        const response = await fetch(url.href, {method:'GET', mode:'same-origin',
          credentials:'same-origin', redirect:composer ? 'manual' : 'error',
          cache:'no-store', signal:active.signal});
        // Manual redirects hide status and Location, including login redirects.
        if (composer && response.type === 'opaqueredirect') return null;
        stage = response.status === 429 ? 'HTTP 429 (too many requests)' : 'response validation';
        if (response.status !== 200 || response.url !== url.href ||
            !/^text\/html\b/i.test(response.headers.get('content-type') || '')) throw Error();
        const template = document.createElement('template');
        template.innerHTML = await response.text();
        clearTimeout(timeout);
        stage = 'account verification';
        const root = template.content;
        if (root.querySelector('meta[name="username"]')?.content.toLowerCase() !== viewer ||
            root.querySelector('meta[name="user-id"]')?.content !== id) throw Error();
        return root;
      }
      if (!uid) {
        const search = new URL('/app/search', location.origin);
        search.searchParams.set('username', card.path);
        const root = await request(search, false);
        if (!validPage() || count >= 30) return;
        stage = 'unrecognized search results';
        const recognized = [...root.querySelectorAll('script[data-react-data]')].some(script => {
          try { return Array.isArray(JSON.parse(script.textContent)?.rows); }
          catch { return false; }
        });
        if (!recognized) throw Error();
        uid = targetId(root, name, id);
        if (!uid) return;
        stage = 'request scheduling';
        while (true) {
          if (!validPage() || document.hidden || active.signal.aborted || !visible(card.img)) return;
          const slot = await message('continue');
          if (!slot) throw Error();
          if (!slot.wait) break;
          await new Promise(resolve => setTimeout(resolve, slot.wait));
        }
      }
      const stillCurrent = () => validPage() && !active.signal.aborted &&
        matchesCard() && (card.uid || targetId(document, name, id) === embedded);
      if (!stillCurrent() || document.hidden) return;
      const url = new URL('/app/messages/send', location.origin);
      url.searchParams.set('uid', uid);
      const root = await request(url, true);
      if (!stillCurrent()) return;
      stage = 'unrecognized composer response';
      if (root && !privacyWarning(root)) throw Error();
      const state = root ? 'restricted' : 'unknown';
      stage = 'session storage';
      const saved = await message('observe', {name, state, time:claim.start});
      if (!saved) throw Error();
      if (validPage()) refresh();
    } catch {
      if (validPage()) {
        stopped = true;
        if (active?.signal.aborted) stage = 'request interrupted or timed out';
        if (attempted.has(name)) refresh();
        console.warn('[Revealer] Composer checks stopped:', stage);
      }
    } finally {
      clearTimeout(timeout);
      pending = null;
      active = null;
      busy = false;
      schedule();
    }
  }

  function refresh() {
    ready = false;
    const token = ++generation;

    clearTimeout(expiryTimer);
    if (!listing() && !nameOf(urlFor(route))) return;
    if (!account || !/^\d+$/.test(document.querySelector('meta[name="user-id"]')?.content || '')) {
      console.warn('[Revealer] Missing viewer metadata. Automatic checks unavailable.');
      return;
    }
    message('lookup').then(data => {
      if (token !== generation) return;
      if (!data) return console.warn('[Revealer] Session lookup unavailable');
      const {entries} = data;
      ready = true;
      results = new Map(entries);
      if (entries.length) expiryTimer = setTimeout(() => {
        refresh();
        schedule();
      }, Math.max(0, Math.min(...entries.map(([, r]) => r.expires)) - Date.now()));
      schedule();
    });
  }

  let photoTools;
  function updatePhotoTools() {
    const images = /^\/app\/photo\/?$/.test(location.pathname)
      ? document.querySelectorAll('img[src^="https://ipstatic.net/photos/"]') : [];
    const photo = [...images].filter(img => img.offsetWidth && img.offsetHeight)
      .sort((a,b) => b.offsetWidth*b.offsetHeight - a.offsetWidth*a.offsetHeight)[0];
    if (photoTools && (photoTools.photo !== photo || !photoTools.bar.isConnected)) {
      photoTools.observer?.disconnect();
      photoTools.bar.remove();
      photoTools = null;
    }
    if (!photo) return;
    if (!photoTools) {
      const bar = document.createElement('div');
      bar.className = 'ip041-photo-tools';
      const control = (label, icon) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = label;
        button.setAttribute('aria-label', label);
        button.textContent = icon;
        bar.append(button);
        return button;
      };
      const open = control('Open image in new tab', '↗');
      const save = control('Download image', '↓');
      bar.addEventListener('click', event => {
        event.stopPropagation();
        const url = photo.currentSrc || photo.src;
        if (!event.isTrusted || !url.startsWith('https://ipstatic.net/photos/')) return;
        if (event.target === open) window.open(url, '_blank', 'noopener,noreferrer');
        if (event.target === save) {
          save.disabled = true;
          message('download', {url}).then(ok => {
            save.disabled = false;
            save.textContent = ok ? '↓' : '!';
            save.title = ok ? 'Download image' : 'Download failed. Click to retry';
          });
        }
      });
      photo.after(bar);
      const observer = window.ResizeObserver && new ResizeObserver(schedule);
      observer?.observe(photo);
      observer?.observe(photo.parentElement);
      photoTools = {photo, bar, observer};
    }
    const {bar} = photoTools;
    bar.style.left = (photo.offsetLeft + photo.offsetWidth - 8) + 'px';
    bar.style.top = (photo.offsetTop + photo.offsetHeight - 8) + 'px';
  }

  function scan() {
    updatePhotoTools();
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
      refresh();
    }
    const keep = new Set();
    const name = nameOf(urlFor(route));
    const full = profile(document, name, route);
    if (full) {
      if (!account && !observed) {
        observed = 'local';
        console.warn('[Revealer] Missing viewer name. Profile detection is local only.');
      }
      const direct = account && full.buttons.length && typeof fetch === 'function';
      if (direct) check([{name, uid:full.uid}]);
      if (!direct && account && typeof fetch !== 'function' && observed !== full.state) {
        observed = full.state;
        message('observe', {name, state:full.state, time:Date.now()}).then(saved => {
          if (!saved) console.warn('[Revealer] Profile observation could not be saved');
        });
      }
      const record = results.get(name);
      const checking = pending?.uid === full.uid && pending.name === name;
      const restricted = direct
        ? record?.state === 'restricted' && record.expires > Date.now()
        : full.state === 'restricted';
      if (checking || restricted) {
        for (const el of [...full.photoLinks,...full.buttons]) {
          keep.add(el);
          setMark(el, null, checking);
        }
      }
    } else if (!name && account && listing()) {
      const items = listingCards();
      check(items);
      for (const card of items) {
        if (pending?.img === card.img && pending.name === card.name) {
          keep.add(card.host);
          setMark(card.host, card.img, true);
          continue;
        }
        const record = results.get(card.name);
        if (record?.state !== 'restricted' || record.expires <= Date.now()) continue;
        keep.add(card.host);
        setMark(card.host, card.img);
      }
    }
    clearMarksExcept(keep);
  }
  function schedule() {
    if (scanTimer == null) scanTimer = setTimeout(scan, 80);
  }
  new MutationObserver(records => {
    if (records.some(r => r.type !== 'childList' ||
        [...r.addedNodes,...r.removedNodes].some(n => !n.matches?.('.ip041-cross,.ip041-pending')))) schedule();
  }).observe(document.documentElement, {
    childList:true, subtree:true, attributes:true, characterData:true,
    attributeFilter:['href','src','srcset','alt','data-src','content','data-anchor-kind','class','id','role','x-ref','data-profile-text','data-react-slot']
  });
  window.addEventListener('scroll', schedule, {capture:true, passive:true});
  window.addEventListener('pagehide', () => active?.abort());
  for (const event of ['resize','popstate','hashchange']) window.addEventListener(event, schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  for (const event of ['pageshow','focus','visibilitychange']) {
    window.addEventListener(event, () => { if (route === location.href && account === self() && (listing() || nameOf(urlFor(route)))) refresh(); schedule(); });
  }
  document.addEventListener('load', e => { if (e.target instanceof HTMLImageElement) schedule(); }, true);
  schedule();
})();
