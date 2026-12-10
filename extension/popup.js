// Pull from the Cloud calculator – popup UI.
(function (PC) {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = {
    date: $('date'), hour: $('hour'), minute: $('minute'), ampm: $('ampm'), now: $('now'),
    paste: $('paste'), pasteInfo: $('pasteInfo'), state: $('state'), city: $('city'), cityInfo: $('cityInfo'),
    stateNote: $('stateNote'), badge: $('badge'), sub: $('sub'), details: $('details'), notes: $('notes'),
    copy: $('copy'), me: $('me'), meList: $('meList'), save: $('save'), meInfo: $('meInfo'), wait: $('wait')
  };

  // ------------------------------------------------------------------ settings (chrome.storage.sync, localStorage fallback)

  const DEFAULTS = { myName: 'Sarajevo, Bosnia and Herzegovina', myTz: 'Europe/Sarajevo', wait: 60, lastState: '' };
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;
  const store = {
    async load() {
      if (hasChrome) return Object.assign({}, DEFAULTS, await chrome.storage.sync.get(DEFAULTS));
      try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('pullcloud') || '{}')); } catch (e) { return { ...DEFAULTS }; }
    },
    async save(s) {
      if (hasChrome) return chrome.storage.sync.set(s);
      try { localStorage.setItem('pullcloud', JSON.stringify(s)); } catch (e) { /* ignore */ }
    }
  };

  let settings = { ...DEFAULTS };
  let places = [];          // all choices for "My location"
  let me = null;            // {name, tz}
  let ready = false;

  // US city lookup state
  const cityCache = {};
  let cityKey = '', cityTz = null, cityInfo = '', cityAbort = null, cityTimer = 0;

  // ------------------------------------------------------------------ helpers

  const selectedState = () => PC.states.find(s => s.abbr === el.state.value) || null;
  const myTz = () => (me && PC.isValidZone(me.tz) ? me.tz : Intl.DateTimeFormat().resolvedOptions().timeZone);

  function createdLocal() {
    const [y, mo, d] = (el.date.value || '').split('-').map(Number);
    if (!y || !mo || !d) return null;
    const h = (+el.hour.value % 12) + (el.ampm.value === 'PM' ? 12 : 0);
    return { y, mo, d, h, mi: +el.minute.value };
  }

  function setPickers(v) {
    if (!v || v.y < 2000 || v.y > 2100) return;
    el.date.value = `${v.y}-${String(v.mo).padStart(2, '0')}-${String(v.d).padStart(2, '0')}`;
    el.hour.value = String(v.h % 12 || 12);
    el.minute.value = String(v.mi);
    el.ampm.value = v.h < 12 ? 'AM' : 'PM';
    recalc();
  }

  function setUsNow() {
    const s = selectedState();
    const tz = s ? candidates(s)[0] : 'America/New_York';
    const w = PC.wall(tz, Date.now());
    setPickers({ y: w.y, mo: w.mo, d: w.d, h: w.h, mi: w.mi });
  }

  function setHint(node, text, kind) {
    node.textContent = text;
    node.className = 'hint' + (kind ? ' ' + kind : '');
  }

  // ------------------------------------------------------------------ paste field

  let pasteTimer = 0;
  function parsePaste() {
    const t = el.paste.value.trim();
    if (!t) { setHint(el.pasteInfo, ''); return; }
    const r = PC.parsePaste(t);
    if (r.result === 'ok') {
      setPickers(r.value);
      setHint(el.pasteInfo, '✓ Read as ' + PC.localFmt(r.value), 'ok');
    } else if (r.result === 'badyear') {
      setHint(el.pasteInfo, '✗ Incomplete or invalid year (use MM/dd/yyyy h:mm AM/PM)', 'err');
    } else {
      setHint(el.pasteInfo, "✗ Can't read this (use MM/dd/yyyy h:mm AM/PM)", 'err');
    }
  }

  // ------------------------------------------------------------------ state & city

  const keyOf = s => (s ? s.abbr : '') + '|' + PC.norm(el.city.value);

  function candidates(s) {
    if (cityTz && cityKey === keyOf(s)) return [cityTz];
    return s.isSplit ? s.allTz : [s.tz];
  }

  function updateStateNote() {
    const s = selectedState();
    const resolved = cityTz && cityKey === keyOf(s);
    if (!s || !s.isSplit || resolved) { el.stateNote.hidden = true; return; }
    el.stateNote.textContent = `⚠ ${s.name} spans more than one time zone. ${s.note}\nEnter the city for an exact result – without it, the safest (latest) pull time is used.`;
    el.stateNote.hidden = false;
  }

  function setCityInfo(text, kind) {
    cityInfo = text;
    setHint(el.cityInfo, text, kind);
    updateStateNote();
    recalc();
  }

  async function resolveCity() {
    const s = selectedState();
    const city = el.city.value.trim();
    const key = keyOf(s);
    if (key === cityKey && !cityInfo.startsWith('Searching')) { recalc(); return; }
    if (cityAbort) cityAbort.abort();
    cityKey = key; cityTz = null;

    if (!s || !city) { setCityInfo(''); return; }
    if (!s.isSplit) { cityTz = s.tz; setCityInfo('✓ Not needed – the whole state is in one time zone'); return; }
    if (cityCache[key]) { cityTz = cityCache[key].tz; setCityInfo(cityCache[key].info, cityTz ? 'ok' : 'err'); return; }
    const local = s.cities[PC.norm(city)];
    if (local) {
      cityTz = local;
      const info = `✓ ${PC.usZoneName(local)} time (${local})`;
      cityCache[key] = { tz: local, info };
      setCityInfo(info, 'ok');
      return;
    }

    setCityInfo('Searching online…');
    const ctrl = cityAbort = new AbortController();
    let result;
    try {
      const hits = await PC.geoSearch(city, 'US', ctrl.signal);
      const hit = hits.find(h => (h.admin1 || '').toLowerCase() === s.name.toLowerCase() && PC.isValidZone(h.timezone));
      result = hit
        ? { tz: hit.timezone, info: `✓ ${hit.name}, ${s.abbr}: ${PC.usZoneName(hit.timezone)} time (${hit.timezone})` }
        : { tz: null, info: `⚠ '${city}' not found in ${s.name} – using the safest pull time` };
      cityCache[key] = result;
    } catch (e) {
      if (ctrl.signal.aborted) return;
      result = { tz: null, info: '⚠ Online lookup failed (no internet?) – using the safest pull time' };
    }
    if (cityKey !== key) return;
    cityTz = result.tz;
    setCityInfo(result.info, result.tz ? 'ok' : 'err');
  }

  // ------------------------------------------------------------------ my location (searchable list)

  let listItems = [], active = -1, meAbort = null, meTimer = 0;

  const isSaved = () => me && me.name === settings.myName && me.tz === settings.myTz;

  function updateMeInfo() {
    const tz = myTz(), now = Date.now();
    const dst = PC.baseOffsetMin(tz, new Date().getUTCFullYear()) === PC.offsetMin(tz, Date.UTC(new Date().getUTCFullYear(), 6, 1))
      ? ' · no DST' : PC.isDst(tz, now) ? ' · summer time (DST)' : ' · standard (winter) time';
    setHint(el.meInfo, `${tz} · ${PC.offsetText(PC.offsetMin(tz, now))}${dst}` + (isSaved() ? '' : '   •  not saved'));
    el.save.textContent = isSaved() ? 'Saved ✓' : 'Save';
    el.save.classList.toggle('saved', isSaved());
    el.save.classList.toggle('primary', !isSaved());
  }

  function renderList(items, info) {
    listItems = items;
    active = -1;
    el.meList.innerHTML = '';
    items.forEach((p, i) => {
      const li = document.createElement('li');
      li.textContent = p.name;
      li.title = `${p.name} — ${p.tz}`;
      li.setAttribute('role', 'option');
      li.addEventListener('mousedown', e => { e.preventDefault(); pick(p); });
      li.addEventListener('mousemove', () => highlight(i));
      el.meList.appendChild(li);
    });
    if (info) {
      const li = document.createElement('li');
      li.className = 'info';
      li.textContent = info;
      el.meList.appendChild(li);
    }
    const open = items.length > 0 || !!info;
    el.meList.hidden = !open;
    el.me.setAttribute('aria-expanded', String(open));
  }

  function highlight(i) {
    active = i;
    [...el.meList.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    const li = el.meList.children[i];
    if (li) li.scrollIntoView({ block: 'nearest' });
  }

  function closeList() {
    el.meList.hidden = true;
    el.me.setAttribute('aria-expanded', 'false');
    clearTimeout(meTimer);
    if (meAbort) meAbort.abort();
  }

  function pick(p) {
    me = p;
    if (!places.some(x => x.name === p.name && x.tz === p.tz)) places.unshift(p);
    el.me.value = p.name;
    closeList();
    updateMeInfo();
    recalc();
  }

  function restoreMe() {
    closeList();
    el.me.value = me ? me.name : '';
    updateMeInfo();
  }

  function filterMe() {
    const text = el.me.value;
    const hits = PC.filterPlaces(places, text);
    const q = text.trim();
    clearTimeout(meTimer);
    if (meAbort) meAbort.abort();
    if (q.length >= 3 && hits.length === 0) {
      renderList([], 'Not in the list – searching online…');
      meTimer = setTimeout(searchMeOnline, 600);
    } else {
      renderList(hits.slice(0, 200));
    }
  }

  async function searchMeOnline() {
    const q = el.me.value.trim();
    if (q.length < 3) return;
    const ctrl = meAbort = new AbortController();
    let hits;
    try { hits = await PC.geoSearch(q, null, ctrl.signal); }
    catch (e) {
      if (!ctrl.signal.aborted && el.me.value.trim() === q) renderList([], 'Online search unavailable – pick a nearby city in your country.');
      return;
    }
    if (ctrl.signal.aborted || el.me.value.trim() !== q || document.activeElement !== el.me) return;
    // "City, Country" (most populated first); region only when needed to tell zones apart.
    const groups = new Map();
    hits.filter(h => PC.isValidZone(h.timezone)).sort((a, b) => b.population - a.population).forEach(h => {
      const k = PC.norm(h.name) + '|' + h.country;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(h);
    });
    const online = [];
    for (const g of groups.values()) {
      const zones = [...new Set(g.map(h => h.timezone))];
      if (zones.length === 1) online.push({ name: [g[0].name, g[0].country].filter(Boolean).join(', '), tz: g[0].timezone });
      else zones.forEach(z => { const h = g.find(x => x.timezone === z); online.push({ name: h.display, tz: z }); });
    }
    const fresh = online.filter(p => !places.some(x => x.name.toLowerCase() === p.name.toLowerCase())).slice(0, 10);
    const all = PC.filterPlaces(places, q).concat(fresh);
    renderList(all, all.length ? null : 'No place found – try another spelling.');
  }

  // ------------------------------------------------------------------ calculation & display

  function row(label, value, cls) {
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value; if (cls) dd.className = cls;
    el.details.append(dt, dd);
  }

  function showStatus(title, cls, sub) {
    el.badge.textContent = title;
    el.badge.className = 'badge ' + cls;
    el.sub.textContent = sub;
  }

  function recalc() {
    if (!ready) return;
    const s = selectedState();
    const created = createdLocal();
    el.details.innerHTML = '';
    el.notes.textContent = '';
    if (!s) { showStatus('SELECT A STATE', 'neutral', 'Enter the incident creation time and the state.'); return; }
    if (!created) { showStatus('ENTER A DATE', 'neutral', 'Enter the incident creation date.'); return; }

    const now = Date.now();
    const r = PC.compute(created, candidates(s), now, Math.max(1, +el.wait.value || 60));
    const tzMe = myTz(), g = r.gov;
    const pw = PC.wall(tzMe, g.pullAt), nw = PC.wall(tzMe, now);
    const dayNum = w => Date.UTC(w.y, w.mo - 1, w.d) / 86400000;
    const hhmm = w => `${String(w.h).padStart(2, '0')}:${String(w.mi).padStart(2, '0')}`;
    const diff = dayNum(pw) - dayNum(nw);
    const when = diff === 0 ? `today at ${hhmm(pw)}` : diff === 1 ? `tomorrow at ${hhmm(pw)}`
      : 'on ' + PC.meFmt(g.pullAt, tzMe).replace(/\s+\(UTC.*$/, '').replace(/ (\d\d:\d\d)$/, ' at $1');

    let sub;
    if (r.status === 'available') {
      sub = `More than 6 hours have passed (${PC.formatSpan(r.elapsed)} elapsed). The report can be pulled.`;
      showStatus('PULL AVAILABLE', 'available', sub);
    } else if (r.status === 'wait') {
      sub = `6 hours have not passed yet – you can pull ${when} (your time), in ${PC.formatSpan(r.remaining)}.`;
      showStatus('WAIT', 'wait', sub);
    } else {
      sub = `Still a lot of time left – pull available ${when} (your time), in ${PC.formatSpan(r.remaining)}.`;
      showStatus('NOT YET', 'notyet', sub);
    }
    if (r.createdInFuture) el.sub.textContent = '⚠ The creation time is in the future for this zone – check the date, AM/PM and state!\n' + sub;

    const city = el.city.value.trim();
    const place = city ? `${city}, ${s.abbr}` : s.name;
    row('Incident location', `${place} → ${PC.usZoneName(g.tz)} (${g.tz})`);
    row('Created (US time)', PC.usFmt(g.created, g.tz));
    row('Created (my time)', PC.meFmt(g.created, tzMe), 'me');
    row('Pull available (US time)', PC.usFmt(g.pullAt, g.tz));
    row('Pull available (my time)', PC.meFmt(g.pullAt, tzMe), 'me');
    row('Elapsed', (r.elapsed < 0 ? '-' : '') + PC.formatSpan(r.elapsed));
    row('Remaining', r.remaining <= 0 ? '0 – ready to pull' : PC.formatSpan(r.remaining));
    row('Now in incident zone', PC.usFmt(now, g.tz));
    row('Now at my location', `${PC.meFmt(now, tzMe)} – ${me ? me.name : 'This PC'}`);

    const notes = [];
    if (r.all.length > 1) {
      notes.push('City unknown → possible time zones (the latest pull time is used to be safe):');
      r.all.slice().sort((a, b) => a.pullAt - b.pullAt)
        .forEach(z => notes.push(`   • ${PC.usZoneName(z.tz)}: pull from ${PC.meFmt(z.pullAt, tzMe)} my time`));
    }
    [...new Set(r.all.map(z => z.warning).filter(Boolean))].forEach(w => notes.push('⚠ ' + w));
    el.notes.textContent = notes.join('\n');
  }

  function copyText() {
    const lines = [el.badge.textContent, el.sub.textContent, ''];
    const cells = [...el.details.children];
    for (let i = 0; i < cells.length; i += 2) lines.push(`${cells[i].textContent.padEnd(26)}: ${cells[i + 1].textContent}`);
    if (el.notes.textContent) lines.push('', el.notes.textContent);
    return lines.join('\n');
  }

  // ------------------------------------------------------------------ init

  async function init() {
    for (let h = 1; h <= 12; h++) el.hour.add(new Option(String(h), String(h)));
    for (let m = 0; m < 60; m++) el.minute.add(new Option(String(m).padStart(2, '0'), String(m)));
    PC.states.forEach(s => el.state.add(new Option(s.label, s.abbr)));

    settings = await store.load();
    el.wait.value = settings.wait;
    if (PC.states.some(s => s.abbr === settings.lastState)) el.state.value = settings.lastState;

    places = PC.world.slice();
    const first = PC.norm(settings.myName).split(' ')[0] || '';
    me = places.find(p => p.name === settings.myName)
      || places.find(p => p.tz === settings.myTz && PC.norm(p.name).split(' ')[0] === first) || null;
    if (!me && PC.isValidZone(settings.myTz)) { me = { name: settings.myName, tz: settings.myTz }; places.unshift(me); }
    if (!me) me = places.find(p => p.tz === 'Europe/Sarajevo') || places[0];
    el.me.value = me.name;

    ready = true;
    setUsNow();
    updateStateNote();
    updateMeInfo();
    recalc();

    // events
    [el.date, el.hour, el.minute, el.ampm].forEach(n => n.addEventListener('change', recalc));
    el.now.addEventListener('click', setUsNow);
    el.paste.addEventListener('input', () => { clearTimeout(pasteTimer); pasteTimer = setTimeout(parsePaste, 600); });
    el.paste.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(pasteTimer); parsePaste(); } });
    el.paste.addEventListener('blur', () => { clearTimeout(pasteTimer); parsePaste(); });

    el.state.addEventListener('change', () => {
      settings.lastState = el.state.value;
      store.save(settings);
      updateStateNote();
      resolveCity();
    });
    el.city.addEventListener('input', () => { clearTimeout(cityTimer); cityTimer = setTimeout(resolveCity, 700); });
    el.city.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(cityTimer); resolveCity(); } });
    el.city.addEventListener('blur', () => { clearTimeout(cityTimer); resolveCity(); });

    el.me.addEventListener('focus', () => { el.me.select(); renderList(PC.filterPlaces(places, '')); highlight(places.indexOf(me)); });
    el.me.addEventListener('input', filterMe);
    el.me.addEventListener('blur', restoreMe);
    el.me.addEventListener('keydown', e => {
      const n = listItems.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (el.meList.hidden) filterMe(); else if (n) highlight(Math.min(n - 1, active + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) highlight(Math.max(0, active - 1)); }
      else if (e.key === 'Enter') { e.preventDefault(); const p = listItems[active >= 0 ? active : 0]; if (p) pick(p); else restoreMe(); el.me.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); restoreMe(); el.me.select(); }
    });
    el.save.addEventListener('click', () => {
      if (!me) return;
      settings.myName = me.name; settings.myTz = me.tz;
      store.save(settings);
      updateMeInfo();
      recalc();
    });
    el.wait.addEventListener('change', () => {
      const v = Math.min(360, Math.max(1, Math.round(+el.wait.value || 60)));
      el.wait.value = v; settings.wait = v; store.save(settings); recalc();
    });
    el.copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(copyText()); el.copy.textContent = 'Copied ✓'; }
      catch (e) { el.copy.textContent = 'Copy failed'; }
      setTimeout(() => { el.copy.textContent = 'Copy result'; }, 1500);
    });

    if (el.state.value && el.city.value) resolveCity();
    setInterval(recalc, 1000);
  }

  // test hooks
  PC.ui = { el, init, recalc, parsePaste, resolveCity, filterMe, pick, restoreMe, setPickers, copyText,
    get me() { return me; }, get places() { return places; }, get settings() { return settings; } };

  if (!window.PC_NO_AUTO_INIT) init();
})(window.PC);
