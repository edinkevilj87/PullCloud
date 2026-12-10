// Pull from the Cloud calculator – core logic (same rules as the desktop app).
// Time zones and daylight saving time come from the browser's built-in IANA database (Intl).
(function (PC) {
  'use strict';

  const MIN = 60000, HOUR = 3600000;
  PC.PULL_DELAY_MS = 6 * HOUR;

  // ------------------------------------------------------------------ text helpers

  /** Normalizes a place name for comparison: lower case, no accents, no . ' ’ , and "-" as space. */
  PC.norm = function (s) {
    if (!s || !String(s).trim()) return '';
    let r = String(s).trim().toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')
      .replace(/[.'’,]/g, '').replace(/-/g, ' ').split(' ').filter(Boolean).join(' ');
    if (r.startsWith('saint ')) r = 'st ' + r.slice(6);
    if (r.startsWith('ft ')) r = 'fort ' + r.slice(3);
    if (r.startsWith('mt ')) r = 'mount ' + r.slice(3);
    return r;
  };

  /** "5h 07m", or "7m 05s" under an hour. */
  PC.formatSpan = function (ms) {
    ms = Math.abs(ms);
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600), m = Math.floor((totalSec % 3600) / 60), s = totalSec % 60;
    return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
  };

  // ------------------------------------------------------------------ time zones

  const fmtCache = {};
  function fmt(tz) {
    return fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric'
    }));
  }

  PC.isValidZone = function (tz) {
    try { fmt(tz); return true; } catch (e) { return false; }
  };

  /** Wall-clock time of an instant in a zone: {y, mo, d, h, mi, s}. */
  PC.wall = function (tz, ms) {
    const p = {};
    for (const part of fmt(tz).formatToParts(new Date(ms))) p[part.type] = part.value;
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  };

  /** UTC offset of a zone at an instant, in minutes (e.g. -300 for EST). */
  PC.offsetMin = function (tz, ms) {
    const sec = Math.floor(ms / 1000) * 1000;
    const w = PC.wall(tz, sec);
    return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - sec) / MIN);
  };

  const sameWall = (a, b) => a.y === b.y && a.mo === b.mo && a.d === b.d && a.h === b.h && a.mi === b.mi;

  /**
   * Converts a local wall time in a zone to an absolute instant (ms).
   * Non-existent time (spring-forward gap) and repeated time (fall-back) use the LATER instant,
   * which is the safer choice for pulling. Returns {ms, warning}.
   */
  PC.toInstant = function (local, tz) {
    const t = Date.UTC(local.y, local.mo - 1, local.d, local.h, local.mi, 0);
    const guess = t - PC.offsetMin(tz, t) * MIN;
    const oa = PC.offsetMin(tz, guess - 3 * HOUR), ob = PC.offsetMin(tz, guess + 3 * HOUR);
    const cands = [...new Set([oa, ob])];
    const valid = cands.filter(o => sameWall(PC.wall(tz, t - o * MIN), local));
    if (valid.length === 0) {
      return { ms: t - Math.min(oa, ob) * MIN,
        warning: 'The entered time does not exist in this zone (spring-forward night) – the safer (later) interpretation was used.' };
    }
    if (valid.length > 1) {
      return { ms: t - Math.min(...valid) * MIN,
        warning: 'The entered time occurs twice (fall-back night) – the later, safer interpretation was used.' };
    }
    return { ms: t - valid[0] * MIN, warning: null };
  };

  PC.offsetText = function (min) {
    const a = Math.abs(min);
    return (min < 0 ? 'UTC-' : 'UTC+') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
  };

  /** Standard (non-DST) offset of a zone in a given year, in minutes. */
  PC.baseOffsetMin = function (tz, year) {
    return Math.min(PC.offsetMin(tz, Date.UTC(year, 0, 1, 12)), PC.offsetMin(tz, Date.UTC(year, 6, 1, 12)));
  };

  PC.isDst = function (tz, ms) {
    return PC.offsetMin(tz, ms) > PC.baseOffsetMin(tz, new Date(ms).getUTCFullYear());
  };

  /** EST/EDT, CST/CDT … for US zones; "UTC±hh:mm" otherwise. */
  PC.usAbbrev = function (tz, ms) {
    const base = PC.baseOffsetMin(tz, new Date(ms).getUTCFullYear()) / 60;
    const p = { '-4': 'A', '-5': 'E', '-6': 'C', '-7': 'M', '-8': 'P', '-9': 'AK', '-10': 'H' }[String(base)] || '';
    return p ? p + (PC.isDst(tz, ms) ? 'DT' : 'ST') : PC.offsetText(PC.offsetMin(tz, ms));
  };

  PC.usZoneName = function (tz) {
    if (tz === 'America/Phoenix') return 'Mountain (Arizona – no DST)';
    if (tz === 'Pacific/Honolulu') return 'Hawaii (no DST)';
    if (!PC.isValidZone(tz)) return tz;
    const base = PC.baseOffsetMin(tz, new Date().getUTCFullYear()) / 60;
    return { '-4': 'Atlantic', '-5': 'Eastern', '-6': 'Central', '-7': 'Mountain', '-8': 'Pacific', '-9': 'Alaska', '-10': 'Hawaii-Aleutian' }[String(base)] || tz;
  };

  // ------------------------------------------------------------------ formatting

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p2 = n => String(n).padStart(2, '0');
  const dow = w => DAYS[new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay()];

  /** US style: "Thu 11/26/2026 03:45 PM  EST (UTC-05:00)" */
  PC.usFmt = function (ms, tz) {
    const w = PC.wall(tz, ms), h12 = w.h % 12 || 12;
    return `${dow(w)} ${p2(w.mo)}/${p2(w.d)}/${w.y} ${p2(h12)}:${p2(w.mi)} ${w.h < 12 ? 'AM' : 'PM'}  ` +
      `${PC.usAbbrev(tz, ms)} (${PC.offsetText(PC.offsetMin(tz, ms))})`;
  };

  /** European style: "Thu 26 Nov 2026 21:45  (UTC+01:00)" */
  PC.meFmt = function (ms, tz) {
    const w = PC.wall(tz, ms);
    return `${dow(w)} ${p2(w.d)} ${MONTHS[w.mo - 1]} ${w.y} ${p2(w.h)}:${p2(w.mi)}  (${PC.offsetText(PC.offsetMin(tz, ms))})`;
  };

  PC.localFmt = function (local) {
    const h12 = local.h % 12 || 12;
    return `${p2(local.mo)}/${p2(local.d)}/${local.y} ${p2(h12)}:${p2(local.mi)} ${local.h < 12 ? 'AM' : 'PM'}`;
  };

  // ------------------------------------------------------------------ pull calculation

  /**
   * created = "Incident created on" wall time {y,mo,d,h,mi} as shown in the US system.
   * With several possible zones (city unknown) each is computed and the LATEST pull time is used.
   */
  PC.compute = function (created, tzIds, nowMs, waitMinutes) {
    const all = [...new Set(tzIds)].map(id => {
      const r = PC.toInstant(created, id);
      return { tz: id, created: r.ms, pullAt: r.ms + PC.PULL_DELAY_MS, warning: r.warning };
    });
    const gov = all.reduce((a, b) => (b.pullAt > a.pullAt ? b : a));
    const elapsed = nowMs - gov.created, remaining = gov.pullAt - nowMs;
    const status = remaining <= 0 ? 'available' : remaining <= waitMinutes * MIN ? 'wait' : 'notyet';
    return { status, gov, all, elapsed, remaining, createdInFuture: elapsed < 0 };
  };

  // ------------------------------------------------------------------ paste parser

  const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function validDate(y, mo, d) {
    if (mo < 1 || mo > 12 || d < 1) return false;
    return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
  }

  /** "3:45 PM", "15:45", "3:45:00 pm", "" → {h, mi} or null */
  function parseTime(s) {
    s = s.trim();
    if (s === '') return { h: 0, mi: 0 };
    const m = /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(s);
    if (!m || (m[2] === undefined && !m[4])) return null;
    let h = +m[1];
    const mi = m[2] !== undefined ? +m[2] : 0;
    if (mi > 59 || (m[3] !== undefined && +m[3] > 59)) return null;
    if (m[4]) {
      if (h < 1 || h > 12) return null;
      const pm = m[4].toLowerCase().startsWith('p');
      h = (h % 12) + (pm ? 12 : 0);
    } else if (h > 23) return null;
    return { h, mi };
  }

  /**
   * Reads a US date/time copied from the incident system, e.g. "11/26/2026 3:45 PM EST".
   * Returns {result: 'ok'|'invalid'|'badyear', value: {y,mo,d,h,mi}}.
   */
  PC.parsePaste = function (text) {
    let s = String(text || '').trim();
    if (s === '') return { result: 'invalid' };
    s = s.replace(/\b(AKST|AKDT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|HST|HDT|ET|CT|MT|PT)\b/gi, '')
      .replace(/\bat\b/gi, ' ').replace(/\s+/g, ' ').trim();

    // "11/26/2" or "11/26/20" would be read as 2002 / 2020 – require a full 4-digit year.
    const slash = /^(\d{1,2})\/(\d{1,2})\/(\d*)(.*)$/.exec(s);
    let y, mo, d, rest;
    if (slash) {
      if (slash[3].length < 4) return { result: 'badyear' };
      if (slash[3].length > 4) return { result: 'invalid' };
      mo = +slash[1]; d = +slash[2]; y = +slash[3]; rest = slash[4];
      if (rest && !/^\s/.test(rest)) return { result: 'invalid' };
    } else {
      let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](.*))?$/.exec(s);
      if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4] || ''; }
      else {
        m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(.*)$/.exec(s);
        if (!m) return { result: 'invalid' };
        const idx = MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase());
        const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
        if (idx < 0 || !(m[1].length === 3 || full[idx].startsWith(m[1].toLowerCase()))) return { result: 'invalid' };
        mo = idx + 1; d = +m[2]; y = +m[3]; rest = m[4];
      }
    }
    if (!validDate(y, mo, d)) return { result: 'invalid' };
    const t = parseTime(rest || '');
    if (!t) return { result: 'invalid' };
    if (y < 2000 || y > 2100) return { result: 'badyear' };
    return { result: 'ok', value: { y, mo, d, h: t.h, mi: t.mi } };
  };

  // ------------------------------------------------------------------ data

  PC.states = (PC.DATA.states || []).map(s => {
    const cities = {};
    PC.conflicts = PC.conflicts || [];
    for (const [tz, list] of s.cities) {
      for (const c of list.split(',').map(x => x.trim()).filter(Boolean)) {
        const k = PC.norm(c);
        if (cities[k] && cities[k] !== tz) PC.conflicts.push(`${s.abbr}: ${c}`);
        cities[k] = tz;
      }
    }
    const alt = s.alt || [];
    return {
      abbr: s.abbr, name: s.name, tz: s.tz, alt, note: s.note, cities,
      isSplit: alt.length > 0, allTz: [s.tz, ...alt],
      label: `${s.name} (${s.abbr})` + (alt.length ? '  ⚠ several zones' : '')
    };
  });
  PC.conflicts = PC.conflicts || [];

  PC.worldRaw = PC.DATA.world || [];
  PC.world = PC.worldRaw.filter(([, tz]) => PC.isValidZone(tz)).map(([name, tz]) => ({ name, tz }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  /** Places matching a search text (city or country; accents and case ignored). Prefix matches first. */
  PC.filterPlaces = function (places, text) {
    const q = PC.norm(text || '').trim();
    if (!q) return places.slice();
    return places.map(p => ({ p, n: PC.norm(p.name) })).filter(x => x.n.includes(q))
      .sort((a, b) => {
        const ra = a.n.startsWith(q) ? 0 : a.n.includes(' ' + q) ? 1 : 2;
        const rb = b.n.startsWith(q) ? 0 : b.n.includes(' ' + q) ? 1 : 2;
        return ra - rb || a.p.name.localeCompare(b.p.name, 'en', { sensitivity: 'base' });
      }).map(x => x.p);
  };

  // ------------------------------------------------------------------ online lookup (Open-Meteo, free, no key)

  PC.geoSearch = async function (name, countryCode, signal) {
    const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name.trim()) +
      '&count=20&language=en&format=json' + (countryCode ? '&countryCode=' + countryCode : '');
    const resp = await fetch(url, { signal });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const json = await resp.json();
    return (json.results || []).filter(r => r.timezone).map(r => ({
      name: r.name, admin1: r.admin1 || null, country: r.country || null, timezone: r.timezone, population: r.population || 0,
      display: [r.name, r.admin1, r.country].filter(Boolean).join(', ')
    }));
  };
})(window.PC);
