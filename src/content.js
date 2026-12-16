(() => {
  'use strict';
  const REPLY = 'button.js-anchor-reply';
  const api = globalThis.browser ?? chrome;
  const marked = new Map();
  const thumbnails = new WeakMap();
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
      const match = img.alt.trim().match(/^(.+?)['’]s main profile photo$/i);
      return match ? match[1].toLowerCase() === expected : img.id === 'main-photo';
    });
    const photoLinks = photos.map(img => img.closest('a[href]')).filter(Boolean);
    const uid = photoLinks.map(a => urlFor(a.getAttribute('href'),base)).find(u => u?.pathname === '/app/photo')?.searchParams.get('uid');
    if (photoLinks.length !== photos.length || photoLinks.some(a => {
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
    const hasRealPhoto = photos.some(i => /^https:\/\/(?:[\w-]+\.)*ipstatic\.net\/thumbs\//i.test(i.getAttribute('src') || ''));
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
  function setMark(host, img = null) {
    if (!host?.isConnected) return;
    let span = marked.get(host);
    if (!span?.isConnected) {
      span = document.createElement('span'); span.className = 'ip041-cross';
      span.title = 'Likely messaging restricted (reply controls absent)';
      span.setAttribute('role','img'); span.setAttribute('aria-label',span.title);
      const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none');
      svg.setAttribute('aria-hidden','true');
      for (const [stroke,width] of [['#350000','8'],['#ff2424','5']]) {
        const p = document.createElementNS(ns,'path'); p.setAttribute('d','M 12 12 L 88 88 M 88 12 L 12 88');
        p.setAttribute('stroke',stroke); p.setAttribute('stroke-width',width);
        p.setAttribute('stroke-linecap','round'); p.setAttribute('fill','none'); svg.append(p);
      }
      span.append(svg);
      if (getComputedStyle(host).position === 'static') host.classList.add('ip041-position');
      host.append(span); marked.set(host,span);
    }
    if (img) {
      thumbnails.set(span, img);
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
    function add(name,img) {
      if (!name || name === account || !img?.parentElement || seen.has(img)) return;
      seen.add(img); out.push({name,host:img.parentElement,img});
    }
    // Generic rendered profile links, including image-only and combined cards.
    for (const a of document.querySelectorAll('a[href]')) {
      const u = urlFor(a.getAttribute('href')), name = nameOf(u);
      if (!results.has(name) || name === account) continue;
      for (const img of a.querySelectorAll('img')) if (avatar(img)) { add(name,img); break; }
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
        if (name === String(matches[0].username).toLowerCase()) add(name,img);
      }
    }
    const counts = new Map();
    for (const {host} of out) counts.set(host, (counts.get(host) || 0) + 1);
    return out.filter(({host}) => counts.get(host) === 1);
  }
  function refresh() {
    const token = ++generation;
    results.clear();
    clearTimeout(expiryTimer);
    if (!account || nameOf(urlFor(location.href))) return;
    message('lookup').then(entries => {
      if (token !== generation || !entries?.length) return;
      results = new Map(entries);
      expiryTimer = setTimeout(() => {
        refresh();
        schedule();
      }, Math.max(0, Math.min(...results.values()) - Date.now()));
      schedule();
    });
  }

  function scan() {
    scanTimer = null;
    const viewer = self();
    if (route !== location.href || account !== viewer) {
      route = location.href;
      account = viewer;
      observed = null;
      refresh();
    }
    const keep = new Set();
    const name = nameOf(urlFor(route));
    const full = account && profile(document, name, route);
    if (full) {
      if (observed !== full.state) {
        observed = full.state;
        message('observe', {name, state:full.state, time:Date.now()});
      }
      if (full.state === 'restricted') {
        for (const el of [...full.photoLinks,...full.buttons]) {
          keep.add(el);
          setMark(el);
        }
      }
    } else if (!name && account && results.size &&
               (location.pathname.startsWith('/app/') || location.pathname === '/')) {
      for (const card of cards()) {
        if (results.get(card.name) > Date.now()) {
          keep.add(card.host);
          setMark(card.host, card.img);
        }
      }
    }
    clearMarksExcept(keep);
  }
  function schedule() {
    if (scanTimer == null) scanTimer = setTimeout(scan, 80);
  }
  new MutationObserver(records => {
    if (records.some(r => r.type !== 'childList' ||
        [...r.addedNodes,...r.removedNodes].some(n => !n.classList?.contains('ip041-cross')))) schedule();
  }).observe(document.documentElement, {
    childList:true, subtree:true, attributes:true, characterData:true,
    attributeFilter:['href','src','srcset','alt','data-src','content','data-anchor-kind','class','id','role','x-ref','data-profile-text','data-react-slot']
  });
  // Overlays move with their hosts. Only remeasure marked cards on scroll.
  // Recycled nodes and lazy images trigger the normal mutation/load handlers.
  let frame;
  window.addEventListener('scroll', () => {
    if (route !== location.href) return schedule();
    if (frame || !results.size || !marked.size) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      for (const [host, span] of marked) {
        const img = thumbnails.get(span);
        if (img?.isConnected && img.parentElement === host) setMark(host, img);
      }
    });
  }, {capture:true, passive:true});
  for (const event of ['resize','popstate','hashchange']) window.addEventListener(event, schedule);
  window.navigation?.addEventListener('currententrychange', schedule);
  for (const event of ['pageshow','focus','visibilitychange']) {
    window.addEventListener(event, () => { if (!nameOf(urlFor(location.href))) route = null; schedule(); });
  }
  document.addEventListener('load', e => { if (e.target instanceof HTMLImageElement) schedule(); }, true);
  schedule();
})();
