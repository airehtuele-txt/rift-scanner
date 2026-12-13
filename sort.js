/* Rift Scanner — Box sorter (sort.html). Runs on a computer.
   Sort tab: a session of cards (loaded from the phone app's CSV/backup, or typed in with Quick entry) is split into
   piles — by domain (v2.1 default: Toploaders, Misc, Fury … Order, Two-color, with sleeve tags) or by play rate (Toploaders,
   Meta, Misc, Junk) — with overrides, pulled ticks and a tick log.
   "Put away" records every copy in the current box of its kind in the collection, then starts a new session.
   Collection tab: numbered boxes (Toploaders, Misc, Meta 1, Junk 1, … "Start next box"), where-is search, box contents,
   Save to file / Open file (Firefox has no auto-save to disk), riftbound.gg CSV for the main collection.
   The meta / junk rules mirror classify() and pileOf() in app.js (same cards.json, usage.json, price file, ban list). */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('riftsort.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('riftsort.' + k, JSON.stringify(v)); } catch (e) { /* storage off */ } }
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---- same data and rules as the app ---- */
  const PRICE_URL = 'https://raw.githubusercontent.com/rleutz/riftbound-prices/main/prices/riftbound_prices_updated.json';
  const BANNED = ['Called Shot', 'Ekko, Recurrent', 'Draven, Vanquisher', 'Fight or Flight', 'Scrapheap', 'Stealthy Pursuer', 'Stacked Deck',
    'Riven, Broken Blade', "Zhonya's Hourglass", 'Stellacorn Herder', 'Nocturne, Horrifying', 'Rhasa the Sunderer', 'Brynhir Thundersong',
    'Dazzling Aurora', 'Baited Hook', "The Arena's Greatest", "Aspirant's Climb", 'Dreaming Tree', 'Obelisk of Power', "Reaver's Row",
    'Star Spring', "Emperor's Dais"];
  let byCode = new Map();       // 'OGN-247', 'OGN-007A', 'OGN-307*', 'UNL-T01' -> card (filled when the card list loads)
  const SET_ORDER = ['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD'];
  const SET_NAMES = { OGN: 'Origins', OGS: 'Proving Grounds', SFD: 'Spiritforged', UNL: 'Unleashed', VEN: 'Vendetta', RAD: 'Radiance' };
  const normName = s => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');
  const bannedSet = new Set(BANNED.map(normName));
  const uKey = c => { const m = c.c.match(/^([A-Z]{3})-([A-Z]*\d+)[a-z*]*(?:\/(\d{3}))?$/); return m ? (m[1] + '-' + m[2] + (m[3] ? '-' + m[3] : '')).toLowerCase() : ''; };
  const pct = v => !v ? '0%' : (v >= 10 ? Math.round(v) : v >= 1 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/0$/, '')) + '%';
  const money = v => v == null ? '' : '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
  function parseUsage(json) {
    const rates = {};
    for (const c of json.cards || []) if (c && c.cardId) rates[String(c.cardId).toLowerCase()] = +c.playRatePct || 0;
    const first = String(json.setName || '').split(' ')[0].toLowerCase();
    const code = Object.keys(SET_NAMES).find(k => SET_NAMES[k].toLowerCase() === first) || null;
    return { set: json.setName || '?', code, decks: +json.totalDecks || 0, rates };
  }

  let DATA = null, byId = new Map(), byName = new Map(), USAGE = null, PRICES = null, priceDate = '', usageDay = '';
  const priceOf = id => { if (!PRICES || !id) return null; const p = PRICES[id]; return p != null ? p : (PRICES[id.replace(/-STAR$/, '-SIG')] ?? null); };
  function rateIn(card, w) { let best = 0; for (const c of byName.get(normName(card.n)) || [card]) { const v = w.rates[uKey(c)]; if (v > best) best = v; } return best; }

  /* ---- settings ---- */
  // mode: 'dom' sorts into one bulk box per domain (v2.1, the default); 'play' is the older Meta / Junk sort by play rate.
  // Opening the page as sort.html?play starts a new browser in play mode (the tests use it).
  const DEF = { top: 20, metaTop: 50, play: 1, meta: 10, cap: 0, sort: 'set', view: 'list', hideDone: false, qeSet: 'RAD', sound: true, qeAuto: true, deckMode: 'pull',
    mode: /[?&]play\b/.test(location.search) ? 'play' : 'dom', slv: 4, dbl: 20, tl: 50 };
  const S = Object.assign({}, DEF, store.get('settings', {}));
  if (!S.capV) { if (+S.cap === 3) S.cap = 0; S.capV = 2; } // 1.22: Meta keeps every copy by default (trade box)
  /* Sorting by domain: Fury, Calm, Mind, Body, Chaos and Order each get a bulk box; two-color and colorless cards share
     a Two-color box. Domains come from TCGplayer's card data (cards.json: d, and dd for both domains of a two-color card).
     Sleeves go by price: perfect fit from $slv, perfect fit + penny sleeve from $dbl, the Toploaders box from $tl. */
  const DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
  // 3.7: one Bulk box instead of a box per domain. OLD_DOM are the 3.6-and-earlier domain kinds, merged into Bulk on load.
  const OLD_DOM = DOMS.concat('Two').map(d => 'd' + d);
  const DOM_DESTS = ['dBulk'];
  const domMode = () => S.mode !== 'play';
  const domKey = card => (card.dd && card.dd.length > 1) || !DOMS.includes(card.d) ? 'Two' : card.d;
  const SLEEVE = { slv: 'Perfect fit', dbl: 'Perfect fit + penny sleeve' };
  const dests = () => domMode() ? ['top', 'rt', ...DOM_DESTS].concat(coll && coll.current.junk ? ['junk'] : []) : ['top', 'meta', 'rt', 'junk'];
  const KIND = { top: 'top', meta: 'meta', rt: 'misc', junk: 'junk' };            // session pile -> box kind
  const PILE = { top: 'Toploaders', meta: 'Meta', rt: 'Misc', junk: 'Junk', dBulk: 'Bulk' };
  for (const d of DOM_DESTS) { KIND[d] = d; PILE[d] = PILE[d] || d.slice(1); }
  const dName = d => { const b = coll && boxById(coll.current[KIND[d]]); return b ? b.name : PILE[d]; }; // current box for that pile

  /* ---- loaded list ---- */
  let input = store.get('input', []);   // [{id, normal, foil, name, set, unknown}] summed by id
  let files = store.get('files', []);   // [{name, copies}]
  let over = store.get('over', {});     // rowKey -> dest
  let pulled = store.get('pulled', {}); // rowKey -> copies pulled (true from older versions = all of them)
  let rows = [];
  const saveList = () => { store.set('input', input); store.set('files', files); store.set('over', over); store.set('pulled', pulled); };

  function splitCsvLine(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out.map(s => s.trim());
  }
  function lookup(id, name) {
    if (id) { const c = byId.get(String(id).trim().toUpperCase()); if (c) return c; }
    if (name) { const list = DATA.cards.filter(c => c.n.toLowerCase() === String(name).trim().toLowerCase()); if (list.length) return list.find(c => c.r !== 'Showcase') || list[0]; }
    return null;
  }
  // Returns [{id, normal, foil, name, set, unknown}] from the app's CSV (CardId,Normal,Foil,Name,Set) or its backup .json.
  function parseFile(name, text) {
    text = text.replace(/^﻿/, '');
    if (/^\s*[{[]/.test(text)) {
      const d = JSON.parse(text);
      if (!d || d.app !== 'rift-scanner' || typeof d.tally !== 'object') throw new Error("isn't a Rift Scanner backup");
      return Object.values(d.tally).map(e => ({ id: e.id, normal: +e.normal || 0, foil: +e.foil || 0, name: e.name || '', set: e.set || '' }));
    }
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) throw new Error('is empty');
    const head = splitCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
    const col = (...names) => head.findIndex(h => names.includes(h));
    const ci = col('cardid', 'id', 'code'), cn = col('normal', 'quantity', 'qty', 'count'), cf = col('foil'), cName = col('name', 'cardname');
    if (ci < 0 && cName < 0) throw new Error("has no CardId or Name column (expected the app's CSV: CardId,Normal,Foil,Name,Set)");
    return lines.slice(1).map(l => {
      const v = splitCsvLine(l);
      return { id: ci >= 0 ? v[ci] : '', normal: cn >= 0 ? +v[cn] || 0 : 1, foil: cf >= 0 ? +v[cf] || 0 : 0, name: cName >= 0 ? v[cName] : '', set: '' };
    }).filter(e => (e.id || e.name) && (e.normal || e.foil));
  }
  function merge(list, entries) {
    const m = new Map(list.map(e => [e.id, Object.assign({}, e)]));
    for (const e of entries) {
      const card = lookup(e.id, e.name);
      const id = card ? card.i : (e.id || e.name);
      const r = m.get(id) || { id, normal: 0, foil: 0, name: card ? card.n : e.name, set: card ? card.s : e.set, unknown: !card };
      r.normal += e.normal; r.foil += e.foil; m.set(id, r);
    }
    return [...m.values()];
  }
  async function loadFiles(fileList, add) {
    const got = []; const errs = []; const names = [];
    for (const f of fileList) {
      try { const e = parseFile(f.name, await f.text()); got.push(...e); names.push({ name: f.name, copies: e.reduce((a, x) => a + x.normal + x.foil, 0) }); }
      catch (e) { errs.push(f.name + ' ' + e.message); }
    }
    if (errs.length) toast(errs.join(' · '), 6000);
    if (!got.length) return;
    if (!add) { input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); qeHist = []; store.set('qehist', qeHist); qeShow(null); }
    input = merge(input, got); files = files.concat(names);
    saveList(); build(); render();
    const pn = pullCount();
    toast(`Loaded ${names.reduce((a, x) => a + x.copies, 0)} cards from ${names.length} file${names.length > 1 ? 's' : ''}` + (domMode() ? ` · ${pn} to pull out` : ''), 4500);
  }

  /* ---- sorting rules ---- */
  // Decides where one printing goes, before the per-name copy limit. Returns {dest, label, why, kind}.
  function decide(card, foil) {
    const p = priceOf(card.i);
    if (/-T\d\d/.test(card.i)) return { dest: 'rt', label: 'Token', why: 'Token: penny sleeve', kind: 'token' };
    if (/ Rune$/.test(card.n) || /-R\d\d/.test(card.i)) {
      return card.r === 'Showcase' || /\d[a-z]$/.test(card.i)
        ? { dest: 'rt', label: 'Rune', why: 'Showcase rune: double-sleeve', kind: 'rune+' }
        : { dest: 'rt', label: 'Rune', why: 'Basic rune: loose', kind: 'rune' };
    }
    if (domMode()) return decideDom(card, p);
    const rich = p != null && p >= +S.top;
    if (card.t === 'B') { // battlefields share the misc box with runes and tokens, unless they're valuable
      const ban = bannedSet.has(normName(card.n)), r = USAGE && USAGE.cur ? Math.max(rateIn(card, USAGE.cur), USAGE.prev ? rateIn(card, USAGE.prev) : 0) : null;
      const label = 'Battlefield' + (ban ? ' · banned' : r != null ? ' · ' + pct(r) : '');
      if (rich) return { dest: 'top', label, why: `${ban ? 'Banned battlefield' : 'Battlefield'}, ${money(p)} ≥ $${S.top}` };
      return ban ? { dest: 'junk', label, why: 'Banned battlefield' } : { dest: 'rt', label, why: 'Battlefield' };
    }
    if (bannedSet.has(normName(card.n))) return rich ? { dest: 'top', label: 'Banned', why: `Banned, but ${money(p)} ≥ $${S.top}` } : { dest: 'junk', label: 'Banned', why: 'Banned' };
    if (!USAGE || !USAGE.cur) return rich ? { dest: 'top', label: 'No play data', why: `${money(p)} ≥ $${S.top}` } : { dest: 'junk', label: 'No play data', why: 'Play rates not loaded', check: true };
    const cur = USAGE.cur, prev = USAGE.prev;
    const curIdx = cur.code ? SET_ORDER.indexOf(cur.code) : SET_ORDER.length;
    const first = Math.min(...(byName.get(normName(card.n)) || [card]).map(c => SET_ORDER.indexOf(c.s)).filter(i => i >= 0));
    const tooNew = first > curIdx || (first === curIdx && cur.decks < 300);
    const rc = rateIn(card, cur), rp = prev ? rateIn(card, prev) : 0, r = Math.max(rc, rp);
    const label = tooNew ? 'New set' : rc >= +S.meta ? 'Meta · ' + pct(rc) : r >= +S.play ? 'Playable · ' + pct(r) : (rich ? 'Not played · ' : 'Junk · ') + pct(r);
    if (tooNew || r >= +S.play) {
      const what = tooNew ? 'New set, no play data yet' : `In ${pct(r)} of decks`;
      if (+S.metaTop > 0 && p != null && p >= +S.metaTop) return { dest: 'top', label, why: `${what}, but ${money(p)} ≥ $${S.metaTop}` };
      return { dest: 'meta', label, why: what, r, metaCand: true };
    }
    if (rich) return { dest: 'top', label, why: `Not played, ${money(p)} ≥ $${S.top}` };
    return { dest: 'junk', label, why: p != null ? `Under ${S.play}% and under $${S.top}` : `Under ${S.play}%, no price` };
  }
  // Play rate label and whether the card is played (1%+ of decks by default, or from a set too new to have data).
  function playInfo(card) {
    if (bannedSet.has(normName(card.n))) return { label: 'Banned', played: false };
    if (!USAGE || !USAGE.cur) return { label: 'No play data', played: false };
    const cur = USAGE.cur, prev = USAGE.prev;
    const curIdx = cur.code ? SET_ORDER.indexOf(cur.code) : SET_ORDER.length;
    const first = Math.min(...(byName.get(normName(card.n)) || [card]).map(c => SET_ORDER.indexOf(c.s)).filter(i => i >= 0));
    const tooNew = first > curIdx || (first === curIdx && cur.decks < 300);
    const rc = rateIn(card, cur), r = Math.max(rc, prev ? rateIn(card, prev) : 0);
    return { label: tooNew ? 'New set' : rc >= +S.meta ? 'Meta · ' + pct(rc) : r >= +S.play ? 'Playable · ' + pct(r) : 'Not played · ' + pct(r), played: tooNew || r >= +S.play };
  }
  const tierOf = p => p == null ? '' : +S.tl > 0 && p >= +S.tl ? 'top' : p >= +S.dbl ? 'dbl' : p >= +S.slv ? 'slv' : '';
  function decideDom(card, p) {
    const t = tierOf(p), sl = t && t !== 'top' ? `${SLEEVE[t]}: ${money(p)} ≥ $${t === 'dbl' ? S.dbl : S.slv}` : '';
    if (card.t === 'B') {
      const ban = bannedSet.has(normName(card.n)), r = USAGE && USAGE.cur ? Math.max(rateIn(card, USAGE.cur), USAGE.prev ? rateIn(card, USAGE.prev) : 0) : null;
      const label = 'Battlefield' + (ban ? ' · banned' : r != null ? ' · ' + pct(r) : '');
      const played = !ban && r != null && r >= +S.play;
      if (t === 'top') return { dest: 'top', label, why: `Battlefield, ${money(p)} ≥ $${S.tl}`, tier: 'top', played };
      return { dest: 'rt', label, why: 'Battlefield' + (sl ? ' · ' + sl : ''), tier: t, played };
    }
    const pi = playInfo(card);
    if (t === 'top') return { dest: 'top', label: pi.label, why: `${money(p)} ≥ $${S.tl}: toploader`, tier: 'top', played: pi.played };
    return { dest: 'dBulk', label: pi.label, why: sl || 'Bulk', tier: t, played: pi.played };
  }
  /* Deck needs: a saved deck that's short of real copies of a card. Each short slot is either proxied (a proxy stands
     in) or missing (no card, no proxy). nameKey -> [{deck, kind: 'missing' | 'proxy', n}], missing slots first. */
  function deckGaps() {
    const m = new Map();
    for (const d of deckBoxes()) for (const lk of Object.keys(d.list || {})) {
      const key = baseKey(lk); if (lk !== key && d.list[key]) continue; // main + side counted once, under the main key
      const gap = listTotal(d, key) - inDeckN(d, key); if (gap <= 0) continue;
      const px = Math.min(proxyN(d, key), gap), l = m.get(key) || [];
      if (gap - px > 0) l.push({ deck: d.name, kind: 'missing', n: gap - px });
      if (px > 0) l.push({ deck: d.name, kind: 'proxy', n: px });
      m.set(key, l);
    }
    for (const l of m.values()) l.sort((a, b) => (a.kind === 'missing' ? 0 : 1) - (b.kind === 'missing' ? 0 : 1));
    return m;
  }
  const deckNote = x => `${x.deck}${/\bdeck$/i.test(x.deck) ? '' : ' deck'}: ${x.kind === 'proxy' ? 'replaces a proxy' : 'missing'}${x.of ? ` (${x.n} of ${x.of})` : ''}`;
  // Builds the rows: one per printing + foil + destination. The Meta 1 copy limit is per card name
  // (all printings together); foil copies are kept first, then the cheapest printings. Extra copies go to
  // Toploaders if worth the toploader amount, otherwise they stay in the junk box.
  function build() {
    rows = [];
    const metaByName = new Map();
    for (const e of input) {
      const card = byId.get(String(e.id).toUpperCase());
      for (const foil of [true, false]) {
        const n = foil ? e.foil : e.normal; if (!n) continue;
        if (!card) { rows.push({ id: e.id, card: null, foil, n, name: e.name || e.id, dest: !domMode() || coll.current.junk ? 'junk' : 'rt', label: 'Unknown ID', why: 'Not in the card list: check by hand', unknown: true, price: null }); continue; }
        const d = decide(card, foil), price = priceOf(card.i);
        const row = Object.assign({ id: card.i, card, foil, n, name: card.n, price }, d);
        if (d.metaCand && +S.cap > 0) { const k = normName(card.n); if (!metaByName.has(k)) metaByName.set(k, []); metaByName.get(k).push(row); }
        rows.push(row);
      }
    }
    for (const list of metaByName.values()) {
      const total = list.reduce((a, r) => a + r.n, 0); if (total <= +S.cap) continue;
      list.sort((a, b) => (b.foil - a.foil) || ((a.price ?? 0) - (b.price ?? 0)));
      let left = +S.cap;
      for (const r of list) {
        const keep = Math.min(left, r.n), extra = r.n - keep; left -= keep;
        if (!extra) continue;
        const rich = r.price != null && r.price >= +S.top;
        const spill = Object.assign({}, r, { n: extra, dest: rich ? 'top' : 'junk', why: `${r.label}; copy beyond ${S.cap} in Meta` + (rich ? `, ${money(r.price)} ≥ $${S.top}` : ''), extra: true });
        if (keep) { r.n = keep; rows.push(spill); } else Object.assign(r, spill);
      }
    }
    for (const r of rows) { r.auto = r.dest; r.key = `${r.id}|${r.foil ? 'f' : 'n'}|${r.auto}`; r.dest = over[r.key] || r.auto; if (!dests().includes(r.dest)) r.dest = r.auto; }
    // copies a saved deck still needs: missing slots first, then proxied ones (foils first, so a deck gets the nicer copy)
    let gaps = new Map(); try { gaps = deckGaps(); } catch (e) {}
    if (gaps.size) for (const r of rows.filter(x => x.card).sort((a, b) => b.foil - a.foil)) {
      const l = gaps.get(normName(r.card.n)); if (!l || !l.length) continue;
      const x = l[0], n = Math.min(x.n, r.n); x.n -= n; if (!x.n) l.shift();
      r.deck = { deck: x.deck, kind: x.kind, n, of: n < r.n ? r.n : 0 };
    }
  }

  /* ---- page ---- */
  const ui = {
    load: $('#loadIn'), add: $('#addIn'), clear: $('#clearBtn'), files: $('#fileNote'), data: $('#dataNote'), summary: $('#summary'),
    groups: $('#groups'), empty: $('#empty'), search: $('#search'), sort: $('#sortSel'), rbBtn: $('#rbBtn'), putBtn: $('#putBtn'), toast: $('#toast'),
    prev: $('#preview'), rules: $('#rulesText'), drop: $('#drop'), lastTick: $('#lastTick'), logBtn: $('#logBtn'), logBox: $('#logBox'), logList: $('#logList')
  };
  let toastT = 0;
  function toast(msg, ms) { ui.toast.textContent = msg; ui.toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('on'), ms || 2600); }
  // WebP at quality 75 from Riot's image CDN: about 13 times smaller than the default PNG. On error: the full PNG, then hidden.
  // card pictures: Riot's gallery, or (v2.5) a file in this app's img/ folder for cards the gallery doesn't have (runes)
  const imgUrl = c => !c || !c.m ? '' : /^img\//.test(c.m) ? c.m : DATA.img ? DATA.img + c.m + '?w=360&fm=webp&q=75' : '';
  const imgFull = c => !c || !c.m ? '' : /^img\//.test(c.m) ? c.m : (DATA.img || '') + c.m;
  const IMG_ERR = `onerror="if(this.dataset.f)this.style.visibility='hidden';else{this.dataset.f=1;this.src=this.src.split('?')[0]}"`;
  const setIdx = c => c ? SET_ORDER.indexOf(c.s) : 99;
  const num = c => { const m = c && c.c.match(/-[A-Z]*(\d+)/); return m ? +m[1] : 9999; };
  const sorters = {
    set: (a, b) => (setIdx(a.card) - setIdx(b.card)) || (num(a.card) - num(b.card)) || a.id.localeCompare(b.id) || (b.foil - a.foil),
    name: (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id) || (b.foil - a.foil),
    price: (a, b) => ((b.price ?? -1) - (a.price ?? -1)) || a.name.localeCompare(b.name)
  };
  const DOM_SUB = d => `Bulk box; sleeve the tagged ones (perfect fit from $${S.slv}, perfect fit + penny sleeve from $${S.dbl}).`;
  const groups = () => domMode() ? [
    { d: 'top', title: () => dName('top'), sub: 'Pull these: toploader.' },
    { d: 'rt', title: () => dName('rt'), sub: 'Runes, tokens, and battlefields. Tokens in a penny sleeve, Showcase runes double-sleeved, basic runes loose.' },
    ...DOM_DESTS.map(d => ({ d, title: () => dName(d), sub: DOM_SUB(d) })),
    ...(coll.current.junk ? [{ d: 'junk', title: () => dName('junk'), sub: 'These stay in the box.', fold: true }] : [])
  ] : [
    { d: 'top', title: () => dName('top'), sub: 'Pull these: toploader.' },
    { d: 'meta', title: () => dName('meta'), sub: 'Pull these: perfect fit + outer sleeve.' },
    { d: 'rt', title: () => dName('rt'), sub: 'Pull these: runes, tokens, and battlefields. Tokens in a penny sleeve, Showcase runes double-sleeved, basic runes loose.' },
    { d: 'junk', title: () => dName('junk'), sub: 'These stay in the box.', fold: true }
  ];
  const tierTag = r => r.tier === 'dbl' ? '<span class="tag sl-dbl" title="Perfect fit + penny sleeve">Double sleeve</span>' : r.tier === 'slv' ? '<span class="tag sl-slv" title="Perfect fit sleeve">Sleeve</span>' : '';
  const deckTag = r => r.deck ? `<span class="tag t-deck" title="${esc(deckNote(r.deck))}">★ ${esc(r.deck.deck)}${r.deck.kind === 'proxy' ? ': proxy' : ': missing'}</span>` : '';
  const copies = list => list.reduce((a, r) => a + r.n, 0);
  const pulledOf = r => r.dest === 'junk' ? 0 : pulled[r.key] === true ? r.n : Math.max(0, Math.min(+pulled[r.key] || 0, r.n));
  const value = list => list.reduce((a, r) => a + (r.price || 0) * r.n, 0);
  let openJunk = store.get('openJunk', false);

  function rowHtml(r) {
    const c = r.card, code = c ? c.c : r.id, overridden = r.dest !== r.auto, pn = pulledOf(r), done = pn >= r.n, part = pn > 0 && !done;
    const opts = dests().map(d => `<option value="${d}"${d === r.dest ? ' selected' : ''}>${esc(dName(d))}</option>`).join('');
    const k = r.label.split(' ')[0].toLowerCase();
    return `<tr class="${done ? 'done' : ''}${part ? ' part' : ''}${overridden ? ' ovr' : ''}" data-key="${esc(r.key)}">
      <td class="ck"><input type="checkbox" class="pull" aria-label="Pulled all ${r.n}" ${done ? 'checked' : ''}${part ? ' data-part="1"' : ''}${r.dest === 'junk' ? ' style="visibility:hidden"' : ''}></td>
      <td class="th">${c && c.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(c))}" data-big="${esc(imgUrl(c))}">` : '<span class="noimg"></span>'}</td>
      <td class="nm"><b>${esc(r.name)}</b>${r.foil ? ' <span class="foil" title="Foil">✦ foil</span>' : ''} <small>${esc(code)}${c ? ' · ' + esc(c.r) : ''}</small></td>
      <td class="qty">${r.n > 1 && r.dest !== 'junk' ? `<span class="step"><button class="pm" data-s="-1" aria-label="One fewer pulled"${pn ? '' : ' disabled'}>−</button><b>${pn}/${r.n}</b><button class="pm" data-s="1" aria-label="One more pulled"${done ? ' disabled' : ''}>+</button></span>` : '×' + r.n}</td>
      <td class="tg"><span class="tag t-${esc(k)}">${esc(r.label)}</span>${tierTag(r)}${deckTag(r)}</td>
      <td class="pr">${r.price != null ? money(r.price) : '<span class="mute">—</span>'}</td>
      <td class="why">${r.deck ? `<b class="dkw">${esc(deckNote(r.deck))}.</b> ` : ''}${esc(r.why)}${overridden ? ` <button class="link reset" title="Back to ${esc(dName(r.auto))}">undo change</button>` : ''}</td>
      <td class="to"><select class="dest" aria-label="Goes to">${opts}</select></td>
    </tr>`;
  }
  // Grid view: one picture tile per row; click the picture to pull a copy (same rules as clicking a list row).
  function tileHtml(r) {
    const c = r.card, pn = pulledOf(r), done = pn >= r.n && r.dest !== 'junk', part = pn > 0 && !done, junk = r.dest === 'junk';
    const opts = dests().map(d => `<option value="${d}"${d === r.dest ? ' selected' : ''}>${esc(dName(d))}</option>`).join('');
    const badge = junk ? `×${r.n}` : r.n > 1 ? `${pn}/${r.n}` : (done ? '✓' : '');
    return `<div class="tile${done ? ' done' : ''}${part ? ' part' : ''}${junk ? ' stay' : ''}${r.dest !== r.auto ? ' ovr' : ''}" data-key="${esc(r.key)}" title="${esc(r.why)}">
      <div class="pic">${c && c.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(c))}">` : ''}<span class="ph">${esc(r.name)}</span>
        ${badge ? `<span class="badge">${badge}</span>` : ''}${r.foil ? '<span class="tfoil">✦</span>' : ''}${done ? '<span class="tick">✓</span>' : ''}${r.deck ? `<span class="tdeck" title="${esc(deckNote(r.deck))}">★</span>` : ''}${r.tier === 'slv' || r.tier === 'dbl' ? `<span class="tsl sl-${r.tier}">${r.tier === 'dbl' ? 'Double sleeve' : 'Sleeve'}</span>` : ''}</div>
      <div class="tn"><b>${esc(r.name)}</b><small>${esc(c ? c.c : r.id)}${r.price != null ? ' · ' + money(r.price) : ''}</small></div>
      <div class="tc">${r.n > 1 && !junk ? `<span class="step"><button class="pm" data-s="-1" aria-label="One fewer pulled"${pn ? '' : ' disabled'}>−</button><b>${pn}/${r.n}</b><button class="pm" data-s="1" aria-label="One more pulled"${done ? ' disabled' : ''}>+</button></span>` : ''}<select class="dest" aria-label="Goes to">${opts}</select></div>
    </div>`;
  }
  function render() {
    store.set('settings', S);
    if (typeof renderRescan === 'function' && DATA) renderRescan();
    document.body.classList.toggle('sortDom', domMode());
    ui.rules.innerHTML = domMode() ? `<li><b>Bulk:</b> every card goes into one Bulk box (no sorting by color). The Sort tab lists only what to pull out by hand: cards a deck needs (★) and valuable cards to sleeve.</li>
      <li><b>Sleeves in the bulk:</b> perfect fit from $${S.slv}; perfect fit + penny sleeve from $${S.dbl}. The tags say which.</li>
      <li><b>Toploaders:</b> anything worth $${S.tl} or more${+S.tl > 0 ? '' : ' (off)'}.</li>
      <li><b>Misc:</b> every rune, token, and battlefield (battlefields worth $${S.tl} or more go to Toploaders).</li>
      <li><b>Sounds:</b> a chime for the sleeve (none, sleeve, double sleeve, toploader), then a short high blip if the card is played (${S.play}%+ of decks). A fanfare and a ★ tag when a saved deck needs the card: it replaces a proxy, or the deck is missing it.</li>` : `<li><b>Misc:</b> every rune, token, and battlefield (banned battlefields go to Junk; battlefields worth $${S.top} or more go to Toploaders).</li>
      <li><b>Meta:</b> played in at least ${S.play}% of tournament decks (Radiance or Vendetta), or from a set too new to have data. ${+S.cap > 0 ? 'Up to ' + S.cap + ' copies per card name, foils first.' : 'Every copy goes here (no copy limit).'}</li>
      <li><b>Toploaders:</b> anything else worth $${S.top} or more, and meta cards worth $${S.metaTop} or more${+S.metaTop > 0 ? '' : ' (off)'}.</li>
      <li><b>Junk:</b> everything else stays in the box, including every banned card (battlefields too) unless it's worth $${S.top} or more.</li>`;
    ui.files.textContent = files.length ? 'Loaded: ' + files.map(f => `${f.name} (${f.copies})`).join(', ') : '';
    const q = ui.search.value.trim().toLowerCase(), match = q ? searchFilter(q) : null;
    const shown = rows.filter(r => (!match || match(r)) && !(S.hideDone && r.dest !== 'junk' && pulledOf(r) >= r.n));
    ui.empty.hidden = rows.length > 0; ui.rbBtn.disabled = ui.putBtn.disabled = !rows.length;
    if (domMode()) ui.empty.hidden = rows.length > 0 || S.pullFrom !== 'session';
    ui.summary.innerHTML = rows.length ? groups().filter(g => !domMode() || rows.some(r => r.dest === g.d) || g.d === 'top' || g.d === 'rt').map(g => { const l = rows.filter(r => r.dest === g.d); return `<a href="#g-${g.d}" class="sum s-${g.d}"><span>${esc(g.title())}</span><b>${copies(l)}</b><small>${money(value(l)) || '$0.00'}</small></a>`; }).join('') : '';
    const unknown = shown.filter(r => r.unknown);
    let html = '';
    if (unknown.length) html += `<section class="grp g-check"><header><h2>Check by hand <b>${copies(unknown)}</b></h2><p>These IDs aren't in the card list (maybe a newer set). They're put away in the box you pick.</p></header>${S.view === 'grid' ? `<div class="tiles">${unknown.sort(sorters[S.sort]).map(tileHtml).join('')}</div>` : `<table>${unknown.sort(sorters[S.sort]).map(rowHtml).join('')}</table>`}</section>`;
    if (domMode()) {
      const rest = rows.filter(r => r.card && !r.unknown), nb = copies(rest.filter(r => r.dest === 'dBulk')), nm = copies(rest.filter(r => r.dest === 'rt'));
      html += pullOutHtml(q);
      if (rows.length) html += `<p class="restNote mute">Everything else goes straight into the box at <b>Put away</b>: ${nb} → ${esc(dName('dBulk'))}${nm ? `, ${nm} → ${esc(dName('rt'))} (runes, tokens, battlefields)` : ''}.</p>`;
      ui.groups.innerHTML = html;
      ui.groups.querySelectorAll('input.pullOut[data-part]').forEach(el => { el.indeterminate = true; });
      renderLog(); return;
    }
    for (const g of groups()) {
      const all = rows.filter(r => r.dest === g.d);
      if (domMode() && !all.length && g.d !== 'top' && g.d !== 'rt') continue; // empty domains: no section
      const list = shown.filter(r => r.dest === g.d && !r.unknown).sort(sorters[S.sort]);
      const n = copies(all), np = all.reduce((a, r) => a + pulledOf(r), 0);
      const open = !g.fold || openJunk || q;
      html += `<section class="grp g-${g.d}" id="g-${g.d}"><header>
        <h2>${esc(g.title())} <b>${n}</b>${g.fold ? '' : `<span class="prog">${np} of ${n} pulled</span>`}</h2>
        <p>${esc(g.sub)}</p>
        <div class="gbtns">${!g.fold && n ? `<button class="tickAll" data-d="${g.d}">${np >= n ? 'Untick all' : 'Tick all'}</button>` : ''}${g.fold && list.length ? `<button class="fold">${open ? 'Hide' : 'Show'} ${list.length} ${S.view === 'grid' ? 'cards' : 'rows'}</button>` : ''}</div>
      </header>${open ? (list.length ? (S.view === 'grid' ? `<div class="tiles">${list.map(tileHtml).join('')}</div>` : `<table>${list.map(rowHtml).join('')}</table>`) : `<p class="none">${q ? 'No matches.' : S.hideDone && n ? 'All pulled.' : 'Nothing here.'}</p>`) : ''}</section>`;
    }
    ui.groups.innerHTML = rows.length ? html : '';
    ui.groups.querySelectorAll('input.pull[data-part]').forEach(el => { el.indeterminate = true; });
    renderLog();
  }

  /* ---- events ---- */
  const rowOf = el => { const h = el.closest('[data-key]'); return h ? rows.find(r => r.key === h.dataset.key) : null; };
  ui.groups.addEventListener('change', e => {
    const t = e.target, r = rowOf(t); if (!r) return;
    if (t.classList.contains('dest')) { if (t.value === r.auto) delete over[r.key]; else over[r.key] = t.value; r.dest = t.value; }
    saveList(); render();
  });
  // Ticking: click the checkbox or anywhere on the row; Shift-click ticks (or unticks) every row between the last
  // one you clicked and this one in the same group; "Tick all" does the whole group.
  let lastTick = null;
  const setPulled = (r, v) => { v = Math.max(0, Math.min(v === true ? r.n : +v || 0, r.n)); if (v) pulled[r.key] = v; else delete pulled[r.key]; };
  /* Tick log: each action is one entry {t, label, changes:[{key, from, to}]}, newest first, kept with the list. */
  let tickLog = store.get('ticklog', []);
  const cardLabel = r => `${r.name}${r.foil ? ' ✦' : ''}`;
  function tick(changes, label) { // changes: [{r, to}]
    const done = [];
    for (const { r, to } of changes) { const from = pulledOf(r); setPulled(r, to); const now = pulledOf(r); if (now !== from) done.push({ r, from, to: now }); }
    if (!done.length) { render(); return; }
    if (!label) {
      const d = done[0], up = d.to > d.from;
      label = done.length === 1
        ? `${up ? 'Pulled' : 'Put back'} ${cardLabel(d.r)}${d.r.n > 1 ? ` (${d.to}/${d.r.n})` : ''}${domMode() ? '' : ' → ' + dName(d.r.dest)}`
        : `${done.every(x => x.to > x.from) ? 'Pulled' : done.every(x => x.to < x.from) ? 'Put back' : 'Changed'} ${done.length} cards: ${done.slice(0, 3).map(x => cardLabel(x.r)).join(', ')}${done.length > 3 ? '…' : ''}`;
    }
    tickLog.unshift({ t: Date.now(), label, changes: done.map(x => ({ key: x.r.key, from: x.from, to: x.to })) });
    tickLog = tickLog.slice(0, 300); store.set('ticklog', tickLog);
    saveList(); render();
  }
  function undoTick(i) {
    const e = tickLog[i]; if (!e) return;
    for (const c of e.changes) { const r = rows.find(x => x.key === c.key); if (r) setPulled(r, c.from); else if (c.from) pulled[c.key] = c.from; else delete pulled[c.key]; }
    tickLog.splice(i, 1); store.set('ticklog', tickLog); saveList(); render(); toast('Undone: ' + e.label);
  }
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  function renderLog() {
    const last = tickLog[0];
    ui.lastTick.innerHTML = last ? `<span class="lt"><small>${clock(last.t)}</small> ${esc(last.label)}</span><button class="link" data-undo="0">Undo</button>` : '<span class="lt mute">Ticks you make show up here.</span>';
    ui.logBtn.textContent = `Log (${tickLog.length})`; ui.logBtn.disabled = !tickLog.length;
    ui.logList.innerHTML = tickLog.map((e, i) => `<li><small>${clock(e.t)}</small><span>${esc(e.label)}</span><button class="link" data-undo="${i}">Undo</button></li>`).join('') || '<li class="mute">Nothing ticked yet.</li>';
  }
  ui.groups.addEventListener('click', e => {
    const t = e.target, tr = t.closest('[data-key]');
    const pm = t.closest('.pm');
    if (pm && tr) { const r = rowOf(t); if (r) { lastTick = r.key; tick([{ r, to: pulledOf(r) + +pm.dataset.s }]); } return; }
    if (tr && !t.closest('select, button, a') && (t.classList.contains('pull') || !t.closest('input'))) {
      const r = rowOf(t); if (!r || r.dest === 'junk') return;
      // checkbox = all or none; clicking the row adds one copy (after the last one it goes back to none)
      const now = pulledOf(r), next = t.classList.contains('pull') ? (t.checked ? r.n : 0) : (now >= r.n ? 0 : now + 1);
      const keys = [...tr.closest('table, .tiles').querySelectorAll('[data-key]')].map(x => x.dataset.key);
      if (e.shiftKey && lastTick && keys.includes(lastTick)) {
        const a = keys.indexOf(lastTick), b = keys.indexOf(r.key), all = next > 0, ch = [];
        for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) { const x = rows.find(y => y.key === k); if (x && x.dest !== 'junk') ch.push({ r: x, to: all ? x.n : 0 }); }
        window.getSelection && window.getSelection().removeAllRanges();
        lastTick = r.key; tick(ch); return;
      }
      lastTick = r.key; tick([{ r, to: next }]); return;
    }
    if (t.classList.contains('tickAll')) {
      const list = rows.filter(r => r.dest === t.dataset.d), on = !list.every(r => pulledOf(r) >= r.n);
      tick(list.map(r => ({ r, to: on ? r.n : 0 })), `${on ? 'Ticked' : 'Unticked'} all of ${dName(t.dataset.d)}`); return;
    }
    if (t.classList.contains('reset')) { const r = rowOf(t); delete over[r.key]; r.dest = r.auto; saveList(); render(); }
    else if (t.classList.contains('fold')) { openJunk = !openJunk; store.set('openJunk', openJunk); render(); }
  });
  ui.groups.addEventListener('mouseover', e => {
    const img = e.target.closest('img[data-big]');
    if (!img) { ui.prev.hidden = true; return; }
    ui.prev.src = img.dataset.big; ui.prev.hidden = false; prevAt(e);
  });
  ui.groups.addEventListener('mouseleave', () => { ui.prev.hidden = true; });
  ui.logBtn.onclick = () => { ui.logBox.hidden = !ui.logBox.hidden; };
  document.addEventListener('click', e => {
    const u = e.target.closest('[data-undo]'); if (u) { undoTick(+u.dataset.undo); return; }
    if (!ui.logBox.hidden && !e.target.closest('#logBox, #logBtn')) ui.logBox.hidden = true;
  });
  /* Search box, numpad mode: anything with a digit in it (or "/6", "-", "+", "*3") is read like Quick entry, but
     against the cards in this session: "247" marks one copy of #247 in the set picked with the set buttons, "+247"
     the foil, "247*3" three copies, "30." alt art, "307/" signed, "/6" switches the set, "-" undoes the last tick,
     Enter on an empty box marks one more of the last card, "+" / "*3" right after a mark redo it as foil / as three
     copies. Like the phone, 3 digits mark the card by themselves when only one card in the session has that number,
     and the cards in the session with the number typed so far show as chips (click = mark one). If the number isn't
     in this session for that set but is in exactly one other set in the session, that one is used. Words (no
     digits) search names as before. */
  const isCode = t => /\d/.test(t) || /^\s*(\/\d|-|\+|[x*]\d+)\s*$/i.test(t);
  const pullable = r => r && !r.unknown && r.dest !== 'junk';
  // Cards with the number in one typed token, phone-style: "247", "+247", "ogn-247", "r3", "30.", "307/".
  // Returns {set, fx, pre, digits, typedSuf, list:[{c, pre, dig, suf}]} or null when the token isn't a number.
  function numHits(tok, set) {
    const m = String(tok).toLowerCase().match(/^(?:([a-z]{3})-?)?(f|\+)?(sp|t|r)?(\d{1,3})(a|\.|b|c|s|\*|\/)?(f|\+)?(?:[x*]\d*)?$/);
    if (!m) return null;
    const st = m[1] ? m[1].toUpperCase() : set;
    if (!SET_ORDER.includes(st)) return null;
    const pre = (m[3] || '').toUpperCase(), n = parseInt(m[4], 10);
    const ts = m[5] ? (m[5] === '.' || m[5] === 'a' ? 'a' : m[5] === 'b' || m[5] === 'c' ? m[5] : '-STAR') : null;
    const list = [];
    for (const c of DATA ? DATA.cards : []) {
      if (c.s !== st) continue;
      const k = c.i.slice(st.length + 1).match(/^(R|SP|T)?(\d+)([a-c]|-STAR)?$/i);
      if (!k || parseInt(k[2], 10) !== n) continue;
      const x = { c, pre: (k[1] || '').toUpperCase(), dig: k[2], suf: k[3] || '' };
      if (m[3] && x.pre !== pre) continue;
      if (ts && x.suf !== ts) continue;
      list.push(x);
    }
    const rank = x => (x.pre ? 10 + ['R', 'SP', 'T'].indexOf(x.pre) * 2 : 0) + (x.suf === 'a' ? 1 : x.suf === 'b' ? 1.2 : x.suf === 'c' ? 1.3 : x.suf ? 1.5 : 0);
    list.sort((p, q) => rank(p) - rank(q));
    return { set: st, own: !!m[1], fx: !!(m[2] || m[6]), pre, digits: m[4], typedSuf: ts, list };
  }
  const hitLabel = x => [x.pre === 'R' ? 'rune' : x.pre === 'SP' ? 'special' : x.pre === 'T' ? 'token' : '',
    x.suf === 'a' ? 'alt art' : x.suf === 'b' || x.suf === 'c' ? 'version ' + x.suf : x.suf ? 'signed' : ''].filter(Boolean).join(' · ');
  const hitCode = x => x.c.s + ' ' + x.pre + x.dig + (x.suf === '-STAR' ? '★' : x.suf);
  // 3 digits (or a rune/token prefix and 2 digits) typed and exactly one card left with that number: add it
  const autoReady = (tok, h) => h && /^(?:[a-z]{3}-?)?(?:f|\+)?(?:(?:sp|t|r)\d{2,3}|\d{3})$/i.test(tok)
    && h.list.filter(x => x.pre === h.pre).length === 1 ? h.list.find(x => x.pre === h.pre) : null;
  const autoOn = () => $('#qeAuto').checked;
  const AUTO_GRACE = 1200; // ms

  // session rows for one token (with the other-set fallback); used by the chips, the live filter and auto-mark
  function sessionHits(tok) {
    const own = numHits(tok, S.qeSet); if (!own) return null;
    const inRows = h => h.list.filter(x => rows.some(r => r.card && r.card.i === x.c.i));
    let h = Object.assign({}, own, { list: inRows(own) });
    if (!h.list.length && !own.own) {
      const other = SET_ORDER.filter(k => k !== own.set).map(k => numHits(k + tok.toLowerCase().replace(/^(?:[a-z]{3}-?)/, ''), k)).filter(Boolean).map(x => Object.assign(x, { list: inRows(x) })).filter(x => x.list.length);
      if (other.length === 1) h = other[0];
    }
    return h;
  }
  const toksOf = t => t.trim().split(/[\s,;]+/).filter(Boolean);
  function searchCodes(text) {
    const { out, errs, set } = qeParse(text), hits = [], miss = errs.slice();
    for (const x of out) {
      let cands = rows.filter(r => r.card && r.card.i === x.card.i);
      if (!cands.length && !x.own) { // same number in another set that is in this session
        const other = [];
        for (const k of SET_ORDER) {
          if (k === x.set) continue;
          const y = qeParse(k + x.raw.toLowerCase()).out[0];
          if (y) { const l = rows.filter(r => r.card && r.card.i === y.card.i); if (l.length) other.push({ y, l }); }
        }
        if (other.length === 1) { Object.assign(x, { card: other[0].y.card, foil: other[0].y.foil }); cands = other[0].l; }
      }
      if (!cands.length) { miss.push(x.raw); continue; }
      hits.push(Object.assign(x, { cands }));
    }
    return { hits, miss, set };
  }
  // order copies come off: foil typed → foil rows only; otherwise normal first (foil first if "All foil" is ticked)
  function rowOrder(h) {
    const f = h.cands.filter(r => r.foil), nf = h.cands.filter(r => !r.foil);
    return (h.fx ? f : $('#qeFoil').checked ? f.concat(nf) : nf.concat(f)).filter(pullable);
  }
  function searchFilter(q) { // rows to show for the search text
    if (!isCode(q)) return r => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    const keys = new Set();
    for (const t of toksOf(q)) { const h = sessionHits(t); if (h) for (const x of h.list) rows.forEach(r => { if (r.card && r.card.i === x.c.i) keys.add(r.key); }); }
    if (!keys.size) { const { hits } = searchCodes(q); hits.forEach(h => h.cands.forEach(r => keys.add(r.key))); }
    if (!keys.size) return r => r.id.toLowerCase().includes(q);
    return r => keys.has(r.key);
  }
  function setQeSet(set, quiet) {
    if (!SET_ORDER.includes(set)) return;
    const changed = set !== S.qeSet;
    S.qeSet = set; ui.qeSet.value = set; store.set('settings', S); setSearchHint(); renderSets();
    if (changed && !quiet) toast('Set: /' + (SET_ORDER.indexOf(set) + 1) + ' ' + set + ' · ' + (SET_NAMES[set] || set));
  }
  const syncSet = set => setQeSet(set);
  function renderSets() {
    const html = mini => SET_ORDER.map((k, i) => `<button data-s="${k}" aria-pressed="${k === S.qeSet}" title="Type /${i + 1} to switch to ${SET_NAMES[k]}">${mini ? `<b>/${i + 1}</b>${k}` : `<span class="sn"><b>/${i + 1}</b> ${k}</span><small>${esc(SET_NAMES[k])}</small>`}</button>`).join('');
    $('#qeSets').innerHTML = html(false); $('#srSets').innerHTML = html(true); const dk = $('#dkSets'); if (dk) dk.innerHTML = html(true);
  }
  $('#deckView').addEventListener('click', e => {
    const b = e.target.closest('#dkSets [data-s]'); if (!b) return;
    setQeSet(b.dataset.s, true); renderDkHits(); $('#dkIn').focus();
  });
  ['#qeSets', '#srSets'].forEach(id => $(id).addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    setQeSet(b.dataset.s, true); render(); renderQeHits(); renderSrHits();
    (id === '#qeSets' ? ui.qeIn : ui.search).focus();
  }));
  const setSearchHint = () => { ui.search.placeholder = `Card number (${S.qeSet}) or name`; };

  // chips under the search bar: session cards with the number typed so far
  function renderSrHits() {
    const el = $('#srHits'), text = ui.search.value.trim(), toks = toksOf(text), tok = toks[toks.length - 1];
    if (!tok || !isCode(text) || !rows.length) { el.innerHTML = ''; return; }
    const h = sessionHits(tok);
    if (!h) { el.innerHTML = ''; return; }
    const list = [];
    for (const x of h.list) for (const r of rows) if (r.card && r.card.i === x.c.i && (!h.fx || r.foil)) list.push({ x, r });
    el.innerHTML = list.length ? list.slice(0, 14).map(({ x, r }) => { const pn = pulledOf(r), done = r.dest === 'junk' || pn >= r.n;
      return `<button data-mk="${esc(r.key)}" class="${done ? 'done' : ''}" title="${esc(r.why)}"><span class="d d-${r.dest}"></span><b>${esc(hitCode(x))}</b>${esc(r.name)}${r.foil ? ' ✦' : ''} <small>${[hitLabel(x), r.dest === 'junk' ? 'stays in Junk' : `${pn}/${r.n} → ${dName(r.dest)}`].filter(Boolean).map(esc).join(' · ')}</small></button>`; }).join('')
      : `<div class="none">No ${esc(h.set)} card numbered ${esc(h.digits)} in this list.</div>`;
  }
  $('#srHits').addEventListener('click', e => {
    const b = e.target.closest('[data-mk]'); if (!b) return;
    const r = rows.find(x => x.key === b.dataset.mk); if (!r) return;
    markHits([{ card: r.card, fx: r.foil, n: 1, cands: [r] }], [], ui.search.value);
    ui.search.focus(); ui.search.select();
  });

  let lastMark = null; // {cardId, fx, n, t}: what the last numpad mark did, for "+" and "*3" right after
  // mark copies for parsed hits; one tick() (one log entry) per call
  function markHits(hits, miss, text) {
    const want = new Map(), notes = []; // row key -> copies to add
    for (const h of hits) {
      let n = h.n, got = 0;
      for (const r of rowOrder(h)) {
        const k = Math.min(n, r.n - pulledOf(r) - (want.get(r.key) || 0)); if (k <= 0) continue;
        want.set(r.key, (want.get(r.key) || 0) + k); n -= k; got += k; if (!n) break;
      }
      if (!got) {
        const junk = h.cands.every(r => r.dest === 'junk');
        notes.push(junk ? `${h.card.n} stays in Junk` : h.fx && !h.cands.some(r => r.foil) ? `no foil ${h.card.n} in this list` : `all of ${h.card.n}${h.fx ? ' (foil)' : ''} already pulled`);
      } else if (n > 0) notes.push(`only ${got} of ${h.n} ${h.card.n} left to pull`);
    }
    const changes = [...want].map(([k, v]) => { const r = rows.find(x => x.key === k); return { r, to: pulledOf(r) + v }; });
    if (changes.length) {
      tick(changes);
      chimeRows(changes.map(c => c.r));
      lastMark = hits.length === 1 ? { cardId: hits[0].card.i, fx: hits[0].fx, n: hits[0].n, t: tickLog[0].t } : null;
    }
    if (miss.length) notes.unshift(`Not in this list (/${SET_ORDER.indexOf(S.qeSet) + 1} ${SET_NAMES[S.qeSet] || S.qeSet}): ${miss.join(', ')}`);
    if (changes.length) {
      const c0 = changes[0].r;
      toast((changes.length === 1 ? `Pulled ${cardLabel(c0)}${c0.n > 1 ? ` · ${pulledOf(c0)}/${c0.n}` : ''} → ${dName(c0.dest)}` : `Pulled ${changes.length} cards`) + (notes.length ? ' · ' + notes.join(' · ') : ''), notes.length ? 4500 : 2600);
    } else if (notes.length) { toast(notes.join(' · '), 4500); chime('bad'); }
    if (miss.length) ui.search.value = miss.join(' ');
    else if (text != null) ui.search.value = text;
    render(); renderSrHits(); ui.search.select();
    return changes.length;
  }
  // "+" or "*3" right after a mark: redo that mark as foil / with that many copies
  function redoLastMark(fx, n) {
    const e = tickLog[0];
    if (!lastMark || !e || e.t !== lastMark.t) { toast('Mark a card first, then + or *3'); chime('bad'); return; }
    const card = byId.get(lastMark.cardId.toUpperCase()), cands = rows.filter(r => r.card && r.card.i === lastMark.cardId);
    undoTick(0);
    const ok = markHits([{ card, fx, n, cands }], [], card.c.split('/')[0]);
    if (!ok) lastMark = null;
  }
  function searchSubmit(text) {
    text = text.trim();
    if (text === '-') { ui.search.value = ''; lastMark = null; if (tickLog.length) undoTick(0); else toast('Nothing to undo'); renderSrHits(); return; }
    if (text === '+') { ui.search.value = ''; if (lastMark) redoLastMark(true, lastMark.n); else redoLastMark(); return; }
    const cnt = text.match(/^[x*](\d+)$/i);
    if (cnt) { ui.search.value = ''; if (lastMark) redoLastMark(lastMark.fx, Math.max(1, +cnt[1])); else redoLastMark(); return; }
    if (!text) { // one more of the last card marked
      const last = tickLog.find(x => x.changes.length === 1 && x.changes[0].to > x.changes[0].from);
      const r = last && rows.find(x => x.key === last.changes[0].key);
      if (!r) { toast('Type a card number or name first'); return; }
      if (pulledOf(r) >= r.n) { toast(`All ${r.n} of ${cardLabel(r)} already pulled`); chime('bad'); return; }
      tick([{ r, to: pulledOf(r) + 1 }]); chimeRows([r]); lastMark = null; toast(`Pulled ${cardLabel(r)} → ${dName(r.dest)}${r.n > 1 ? ` · ${pulledOf(r)}/${r.n}` : ''}`); return;
    }
    if (!isCode(text)) { // name search: one copy of the first card still to pull among the matches
      const el = domMode() && S.pullFrom === 'session'
        ? (p => p && p.rows.find(r => pulledOf(r) < r.n))(pullShown.find(p => p.rows && pullDone(p) < p.n)) // 3.7: the pull-out list
        : [...ui.groups.querySelectorAll('[data-key]')].map(x => rows.find(r => r.key === x.dataset.key)).find(r => pullable(r) && pulledOf(r) < r.n);
      if (!el) { toast('Nothing left to pull for that search'); chime('bad'); ui.search.select(); return; }
      tick([{ r: el, to: pulledOf(el) + 1 }]); chimeRows([el]); lastMark = null;
      toast(`Pulled ${cardLabel(el)} → ${dName(el.dest)}${el.n > 1 ? ` · ${pulledOf(el)}/${el.n}` : ''}`);
      ui.search.select(); return;
    }
    const { hits, miss, set } = searchCodes(text);
    syncSet(set);
    if (!hits.length && !miss.length) { toast('Set: /' + (SET_ORDER.indexOf(S.qeSet) + 1) + ' ' + S.qeSet + ' · ' + (SET_NAMES[S.qeSet] || S.qeSet)); ui.search.value = ''; render(); renderSrHits(); return; }
    markHits(hits, miss, text);
  }
  let srAutoAt = 0, srAutoText = '';
  ui.search.addEventListener('input', () => {
    render(); renderSrHits();
    const text = ui.search.value.trim(), toks = toksOf(text);
    if (!autoOn() || toks.length !== 1 || !rows.length) return;
    const h = sessionHits(toks[0]), one = autoReady(toks[0], h);
    if (!one) return;
    markHits([{ card: one.c, fx: h.fx, n: 1, cands: rows.filter(r => r.card && r.card.i === one.c.i) }], [], text);
    srAutoAt = Date.now(); srAutoText = text;
  });
  ui.search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // an Enter pressed out of habit right after a 3-digit auto-mark doesn't mark a second copy
    if (Date.now() - srAutoAt < AUTO_GRACE && ui.search.value.trim() === srAutoText) { srAutoAt = 0; return; }
    searchSubmit(ui.search.value);
  });
  const viewBtns = document.querySelectorAll('[data-view]');
  const setView = v => { S.view = v; viewBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v)); render(); };
  viewBtns.forEach(b => b.onclick = () => setView(b.dataset.view));
  viewBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.view === S.view));
  const hideEl = $('#hideDone'); hideEl.checked = !!S.hideDone; hideEl.onchange = () => { S.hideDone = hideEl.checked; render(); };
  ui.sort.value = S.sort; ui.sort.onchange = () => { S.sort = ui.sort.value; render(); };
  ui.load.onchange = async () => {
    const f = [...ui.load.files]; ui.load.value = ''; if (!f.length) return;
    if (input.length && (Object.keys(over).length || Object.keys(pulled).length) && !window.confirm('Replace the current list? Your ticks and changes are cleared.')) return;
    loadFiles(f, false);
  };
  ui.add.onchange = () => { const f = [...ui.add.files]; ui.add.value = ''; if (f.length) loadFiles(f, true); };
  ui.clear.onclick = () => {
    if (!input.length || !window.confirm('Clear this session (cards, ticks, and changes)? Your collection is not touched.')) return;
    input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); qeHist = []; store.set('qehist', qeHist); saveList(); build(); render(); qeShow(null);
  };
  ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); ui.drop.classList.add('on'); }));
  ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) ui.drop.classList.remove('on'); }));
  document.addEventListener('drop', e => { const f = [...(e.dataTransfer && e.dataTransfer.files || [])]; if (!f.length) return; loadFiles(f, input.length > 0 ? !window.confirm('Replace the current list with these files? (Cancel adds them to it instead.)') : false); });
  const SETS = [['#sTop', 'top'], ['#sMetaTop', 'metaTop'], ['#sPlay', 'play'], ['#sMeta', 'meta'], ['#sCap', 'cap'], ['#sSlv', 'slv'], ['#sDbl', 'dbl'], ['#sTl', 'tl']];
  $('#sMode').value = domMode() ? 'dom' : 'play';
  $('#sMode').onchange = () => { S.mode = $('#sMode').value; if (ensureBoxes()) saveColl(true); else store.set('coll', coll); build(); render(); renderColl(); toast(domMode() ? 'Bulk + sleeves' : 'Sorting by play rate (Meta / Junk)'); };
  for (const [id, k] of SETS) {
    const el = $(id); el.value = S[k];
    el.onchange = () => { const v = parseFloat(el.value); S[k] = isFinite(v) && v >= 0 ? v : DEF[k]; el.value = S[k]; build(); render(); };
  }
  $('#resetSet').onclick = () => { Object.assign(S, DEF, { sort: S.sort, view: S.view, hideDone: S.hideDone, qeSet: S.qeSet, sound: S.sound, qeAuto: S.qeAuto, deckMode: S.deckMode, mode: S.mode, capV: 2 }); for (const [id, k] of SETS) $(id).value = S[k]; build(); render(); };

  /* ---- export (same CSV the phone app makes: CardId,Normal,Foil,Name,Set) ---- */
  const csvQ = s => '"' + String(s).replace(/"/g, '""') + '"';
  const setNameOf = id => (DATA && DATA.sets.find(s => s.id === id) || {}).name || id || '';
  // copies: [{id, foil, n}] -> riftbound.gg CSV, one line per card ID
  function rbCsv(copiesList) {
    const m = new Map();
    for (const c of copiesList) {
      const card = byId.get(String(c.id).toUpperCase());
      const e = m.get(c.id) || { id: c.id, normal: 0, foil: 0, name: card ? card.n : c.name || (coll && coll.names && coll.names[c.id]) || c.id, set: card ? card.s : '' };
      if (c.foil) e.foil += c.n; else e.normal += c.n; m.set(c.id, e);
    }
    const list = [...m.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    return ['CardId,Normal,Foil,Name,Set'].concat(list.map(e => [e.id, e.normal, e.foil, csvQ(e.name), csvQ(setNameOf(e.set))].join(','))).join('\n') + '\n';
  }
  const csvFor = d => rbCsv(rows.filter(r => !d || r.dest === d).map(r => ({ id: r.id, foil: r.foil, n: r.n, name: r.name })));
  const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };
  function saveBlob(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type || 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  ui.rbBtn.onclick = () => { if (rows.length) saveBlob(csvFor(null), `riftbound-session-${stamp()}.csv`); };

  /* ---- sounds (same as the phone app's pile cue) ---- */
  let actx = null;
  function tone(f, at, dur, vol, type) {
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function chime(kind) { // 'top' | 'meta' | 'rt' | 'junk' | 'bad' | 'deck' | 'slv' | 'dbl' | 'blip'
    if (!S.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (kind === 'deck') { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.085, i === 3 ? 0.42 : 0.1, 0.2, 'square')); tone(1568, 0.34, 0.42, 0.1, 'triangle'); } // fanfare: a saved deck needs it
      else if (kind === 'slv') { tone(1047, 0, 0.1, 0.24, 'sine'); tone(1568, 0.09, 0.2, 0.24, 'sine'); }
      else if (kind === 'dbl') { tone(1047, 0, 0.09, 0.22, 'sine'); tone(1319, 0.08, 0.09, 0.22, 'sine'); tone(1568, 0.16, 0.24, 0.22, 'sine'); }
      else if (kind === 'blip') { tone(2637, 0, 0.05, 0.12, 'triangle'); tone(3136, 0.06, 0.07, 0.1, 'triangle'); }
      else if (kind === 'top') { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.075, i === 3 ? 0.35 : 0.14, 0.2, 'sine')); tone(4186, 0.225, 0.3, 0.05, 'sine'); }
      else if (kind === 'meta') { tone(1319, 0, 0.12, 0.22, 'triangle'); tone(1760, 0.09, 0.18, 0.22, 'triangle'); }
      else if (kind === 'rt') { tone(784, 0, 0.07, 0.25, 'triangle'); tone(784, 0.1, 0.09, 0.25, 'triangle'); }
      else if (kind === 'bad') tone(330, 0, 0.25, 0.25, 'sawtooth');
      else tone(1175, 0, 0.12, 0.25, 'sine');
    } catch (e) { /* no audio */ }
  }
  // One sound for what was just pulled: a deck need beats everything, then the most valuable sleeve; + a blip if played.
  function chimeRows(list, added) { // added: copies just typed in (quick entry), not pulled
    list = list.filter(Boolean); if (!list.length) return;
    // the fanfare only for copies the deck still needs: the first r.deck.n copies of the row
    const needs = r => r.deck && (list.length > 1 || (added ? r.n : pulledOf(r)) <= r.deck.n);
    if (list.some(needs)) { chime('deck'); return; }
    if (!domMode()) { chime(['top', 'meta', 'rt'].find(d => list.some(r => r.dest === d)) || 'junk'); return; }
    const k = list.some(r => r.dest === 'top') ? 'top' : list.some(r => r.tier === 'dbl') ? 'dbl' : list.some(r => r.tier === 'slv') ? 'slv' : list.every(r => r.dest === 'rt') ? 'rt' : 'plain';
    chime(k);
    if (list.some(r => r.played)) setTimeout(() => chime('blip'), k === 'top' ? 520 : 330);
  }


  /* ==== Collection: where every put-away card is ====
     coll = { v, boxes: [{id, kind: 'top'|'meta'|'misc'|'junk', name}], current: {kind: boxId}, items: {boxId: {'ID|f': n}},
              putaways: [{t, label, adds: [{box, key, n}], session}], nextId, changes (since last Save to file), savedAt } */
  const KIND_BASE = { top: 'Toploaders', misc: 'Misc', meta: 'Meta', junk: 'Junk', dBulk: 'Bulk' };
  for (const d of DOM_DESTS) KIND_BASE[d] = KIND_BASE[d] || d.slice(1);
  // the kinds each mode needs a box for; boxes of the other mode's kinds stay listed while they exist
  const modeKinds = () => domMode() ? ['top', 'misc', ...DOM_DESTS] : ['top', 'misc', 'meta', 'junk'];
  const kinds = () => { const need = modeKinds(), all = domMode() ? ['top', 'misc', ...DOM_DESTS, 'meta', 'junk', ...OLD_DOM] : ['top', 'meta', 'misc', 'junk', ...DOM_DESTS, ...OLD_DOM];
    return all.filter(k => need.includes(k) || coll.boxes.some(b => b.kind === k)); };
  function newColl() {
    const c = { v: 1, boxes: [], current: {}, items: {}, putaways: [], nextId: 1, changes: 0, savedAt: null };
    for (const k of modeKinds()) addBox(c, k);
    return c;
  }
  function ensureBoxes() { // a box for every pile of the sort mode (Fury … Two-color when sorting by domain)
    if (!coll) return 0;
    let n = 0;
    for (const k of modeKinds()) {
      if (coll.current[k] && boxById(coll.current[k])) continue;
      const have = coll.boxes.filter(b => b.kind === k);
      if (have.length) coll.current[k] = have[have.length - 1].id; else { addBox(coll, k); n++; }
    }
    return n;
  }
  function addBox(c, kind) {
    const n = c.boxes.filter(b => b.kind === kind).length + 1;
    const name = (kind === 'top' || kind === 'misc' || DOM_DESTS.includes(kind)) && n === 1 ? KIND_BASE[kind] : `${KIND_BASE[kind]} ${n}`;
    const b = { id: 'b' + c.nextId++, kind, name };
    c.boxes.push(b); c.items[b.id] = {}; c.current[kind] = b.id; return b;
  }
  /* 3.7: the domain boxes (Fury … Two-color) and, when sorting into Bulk, the Meta box are merged into one Bulk box.
     The first domain box becomes "Bulk"; every other merged box's cards move into it, and every reference to an old box
     id (put-away history, deck history, rescans, keep marks) is pointed at Bulk. Returns {boxes, cards} or null. */
  function migrateBulk(c) {
    const old = c.boxes.filter(b => OLD_DOM.includes(b.kind) || (domMode() && b.kind === 'meta'));
    if (!old.length) return null;
    let target = c.boxes.find(b => b.kind === 'dBulk');
    if (!target) { target = old.find(b => OLD_DOM.includes(b.kind)) || old[0]; target.kind = 'dBulk'; target.name = 'Bulk'; }
    c.items[target.id] = c.items[target.id] || {};
    const map = {}, gone = old.filter(b => b !== target);
    for (const b of gone) {
      map[b.id] = target.id;
      for (const [k, n] of Object.entries(c.items[b.id] || {})) c.items[target.id][k] = (c.items[target.id][k] || 0) + n;
      delete c.items[b.id];
    }
    c.boxes = c.boxes.filter(b => !map[b.id]);
    for (const k of OLD_DOM) delete c.current[k];
    if (domMode()) delete c.current.meta;
    c.current.dBulk = target.id;
    const re = /^(b\d+)\|/;
    const walk = o => {
      if (Array.isArray(o)) { o.forEach((v, i) => { if (typeof v === 'string' && map[v]) o[i] = map[v]; else if (v && typeof v === 'object') walk(v); }); return; }
      for (const k of Object.keys(o)) {
        let v = o[k];
        if (typeof v === 'string' && map[v]) v = o[k] = map[v]; else if (v && typeof v === 'object') walk(v);
        const m = k.match(re);
        if (m && map[m[1]]) { const nk = map[m[1]] + k.slice(m[1].length); delete o[k]; o[nk] = typeof v === 'number' && typeof o[nk] === 'number' ? Math.max(o[nk], v) : v; }
      }
    };
    for (const k of Object.keys(c)) if (k !== 'items' && k !== 'current' && c[k] && typeof c[k] === 'object') walk(c[k]);
    return { boxes: old.length, cards: Object.values(c.items[target.id]).reduce((a, n) => a + n, 0), name: target.name };
  }
  let coll = store.get('coll', null) || newColl();
  const boxById = id => coll.boxes.find(b => b.id === id);
  let migrated = migrateBulk(coll);
  if (ensureBoxes() || migrated) store.set('coll', coll);
  const boxCopies = id => Object.values(coll.items[id] || {}).reduce((a, n) => a + n, 0);
  const keyParts = k => { const i = k.lastIndexOf('|'); return { id: k.slice(0, i), foil: k.slice(i + 1) === 'f' }; };
  /* Foil check: a copy saved as foil for a card that has no foil version (or normal for a foil-only card), e.g. typed
     in with Foil on. Listed above the boxes with a one-click fix that flips just that entry; nothing changes on its own. */
  const badFoil = (card, foil) => !!card && (foil ? card.f === 'n' : card.f === 'f');
  function foilIssues() {
    const out = [];
    for (const b of coll.boxes) for (const [k, n] of Object.entries(coll.items[b.id] || {})) {
      const { id, foil } = keyParts(k), card = byId.get(id.toUpperCase());
      if (n > 0 && badFoil(card, foil)) out.push({ b, k, id, foil, n, card });
    }
    return out;
  }
  function fixFoil(bid, k) {
    const items = coll.items[bid], n = items && items[k]; if (!n) return 0;
    const { id, foil } = keyParts(k), nk = `${id}|${foil ? 'n' : 'f'}`;
    delete items[k]; items[nk] = (items[nk] || 0) + n; return n;
  }
  function renderFoil() {
    const el = $('#foilBox'); if (!el) return;
    const l = foilIssues();
    if (!l.length) { el.innerHTML = ''; return; }
    const n = l.reduce((a, x) => a + x.n, 0);
    el.innerHTML = `<div class="bchk fchk"><div class="drow"><b>${n} card${n === 1 ? ' is' : 's are'} saved as ${l.every(x => x.foil) ? 'foil' : 'foil or normal'} but ${n === 1 ? "doesn't" : "don't"} come that way</b>
      <span class="mute">Check the card: a foil with this art may be another set's rune or the alt-art (a) / promo (b) version. Fix changes only the foil mark.</span>
      ${l.length > 1 ? '<button id="ffAll">Fix all</button>' : ''}</div>
      <table class="dtab">${l.map(x => `<tr data-ff="${esc(x.b.id + '|' + x.k)}"><td class="nm"><span class="pc">${esc(x.card.c.split('/')[0])}</span> <b>${esc(x.card.n)}</b>${x.foil ? ' <span class="foil">✦ foil</span>' : ''}${x.n > 1 ? ` ×${x.n}` : ''}</td>
        <td><span class="bx k-${x.b.kind}">${esc(x.b.name)}</span></td><td class="why mute">${x.card.f === 'n' ? 'No foil version' : 'Foil only'}</td>
        <td class="acts"><button data-ff="fix">Make ${x.foil ? 'normal' : 'foil'}</button></td></tr>`).join('')}</table></div>`;
  }
  const boxValue = id => Object.entries(coll.items[id] || {}).reduce((a, [k, n]) => a + (priceOf(keyParts(k).id) || 0) * n, 0);
  function saveColl(changed) {
    fixAllProxies();
    if (changed) coll.changes = (coll.changes || 0) + 1;
    store.set('coll', coll); renderSaveState();
    if (changed && navigator.storage && navigator.storage.persist && !store.get('persistAsked', false)) {
      store.set('persistAsked', true); navigator.storage.persist().catch(() => {}); // asks the browser to never clear this site's storage
    }
  }
  function renderSaveState() {
    const total = coll.boxes.reduce((a, b) => a + boxCopies(b.id), 0);
    $('#collCount').textContent = total ? `· ${total.toLocaleString()}` : '';
    const el = $('#saveState'), note = $('#saveNote');
    const when = coll.savedAt ? new Date(coll.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    if (!total && !coll.savedAt) { el.textContent = ''; el.className = 'saveState'; }
    else if (coll.changes) { el.textContent = `${coll.changes} change${coll.changes === 1 ? '' : 's'} not saved to a file`; el.className = 'saveState warn'; }
    else { el.textContent = `Saved to a file ${when}`; el.className = 'saveState'; }
    if (note) note.innerHTML = 'Your collection (boxes, decks, where every card is) is kept in this browser. <b>Save to file</b> writes one file, <code>rift-collection.json</code>: with Firefox set to ask where to save, pick your Riftbound folder once and choose Replace; Firefox remembers the folder for this page. <b>Open file</b> loads it back.' + (coll.savedAt ? ` Last saved ${esc(when)}.` : ' Not saved to a file yet.');
  }

  /* ---- Put away: every copy in the session goes into the current box of its pile ---- */
  function putAway() {
    if (!rows.length) return;
    const by = {}; let total = 0, untick = 0;
    for (const r of rows) { by[r.dest] = (by[r.dest] || 0) + r.n; total += r.n; if (r.dest !== 'junk') untick += r.n - pulledOf(r); }
    const lines = dests().filter(d => by[d]).map(d => `${by[d]} → ${dName(d)}`).join(', ');
    const rs = rescanStatus(), unscanned = rs.filter(o => o.got < o.want).map(o => `${o.r.deck}: ${o.want - o.got} of ${o.want} cards weren't scanned, so they won't be in your collection.`);
    if (!window.confirm(`Put away ${total} card${total === 1 ? '' : 's'}: ${lines}?` + (untick ? `\n\n${untick} card${untick === 1 ? '' : 's'} to pull ${untick === 1 ? "isn't" : "aren't"} ticked yet.` : '') + (unscanned.length ? '\n\nRescan check: ' + unscanned.join(' ') : '') + '\n\nThis records them in your collection and starts a new session (Undo on the Collection tab can reverse it).')) return;
    const adds = [];
    for (const r of rows) {
      const box = coll.current[KIND[r.dest]], key = `${r.id}|${r.foil ? 'f' : 'n'}`;
      coll.items[box][key] = (coll.items[box][key] || 0) + r.n; adds.push({ box, key, n: r.n });
      if (!r.card) { coll.names = coll.names || {}; coll.names[r.id] = r.name; } // keep names of IDs that aren't in the card list
    }
    coll.putaways.unshift({ t: Date.now(), label: `${total} cards: ${lines}`, adds, session: { input, files, over }, rescans: coll.rescans || [] });
    coll.rescans = []; // the rescanned decks are done once their cards are put away
    coll.putaways = coll.putaways.slice(0, 20);
    saveColl(true);
    input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); qeHist = []; store.set('qehist', qeHist);
    saveList(); build(); render(); renderColl(); qeShow(null);
    toast(`Put away ${total} cards: ${lines}`, 5000);
  }
  function undoPutAway() {
    const e = coll.putaways[0]; if (!e) return;
    if (e.type === 'remove') { // a − 1 in a box
      const m = coll.items[e.box]; if (m) m[e.key] = (m[e.key] || 0) + e.n;
      coll.putaways.shift(); saveColl(true); renderColl(); toast('Undone: ' + e.label); return;
    }
    if (e.type === 'reorg' || e.type === 'dissolve') { // a box check move, a Move to, or a dissolved deck
      if (!window.confirm(`Undo: ${e.label}?`)) return;
      if (e.type === 'dissolve' && !boxById(e.deck.id)) { coll.boxes.splice(e.at >= 0 ? Math.min(e.at, coll.boxes.length) : coll.boxes.length, 0, e.deck); coll.items[e.deck.id] = {}; }
      for (const m of (e.moves || []).slice().reverse()) if (coll.items[m.to] && coll.items[m.from]) moveCopy(m.to, m.k, m.from, Math.min(m.n, coll.items[m.to][m.k] || 0));
      if (e.rescan) coll.rescans = (coll.rescans || []).filter(x => x.id !== e.rescan);
      if (e.type === 'dissolve' && e.moves && putBack && putBack.deck === e.deck.name) { putBack = null; store.set('putBack', null); }
      if (e.items) { // dissolved to rescan (or, before v1.30, into a sort session): the cards come back out of the session
        coll.items[e.deck.id] = Object.assign({}, e.items);
        for (const x of e.toSession || []) { const r = input.find(i => i.id === x.id); if (r) { r.normal = Math.max(0, r.normal - x.normal); r.foil = Math.max(0, r.foil - x.foil); } }
        input = input.filter(i => i.normal || i.foil); files = files.filter(f => f.name !== `${e.deck.name} (dissolved deck)`); saveList(); build();
      }
      coll.putaways.shift(); saveColl(true); render(); renderColl(); toast('Undone: ' + e.label); return;
    }
    if (!window.confirm(`Undo the last put away (${e.label})? The cards come out of their boxes` + (input.length ? '.' : ' and back into the session.'))) return;
    for (const a of e.adds) { const m = coll.items[a.box]; if (!m) continue; m[a.key] = (m[a.key] || 0) - a.n; if (m[a.key] <= 0) delete m[a.key]; }
    coll.putaways.shift();
    if (e.rescans && e.rescans.length) coll.rescans = (coll.rescans || []).concat(e.rescans);
    if (!input.length && e.session) { input = e.session.input || []; files = e.session.files || []; over = e.session.over || {}; pulled = {}; saveList(); build(); }
    saveColl(true); render(); renderColl(); toast('Put away undone');
  }

  /* ---- Collection tab ---- */
  let openBox = store.get('openBox', null);
  const kindOfBox = id => (boxById(id) || {}).kind;
  function renderColl() {
    try { if (mergeRunes()) store.set('coll', coll); } catch (e) {} // a collection kept from before v1.43: file every basic rune as one card
    if (!coll) return;
    renderSaveState();
    $('#undoPut').disabled = !coll.putaways.length;
    $('#undoPut').title = coll.putaways.length ? 'Undo: ' + coll.putaways[0].label : 'Nothing to undo';
    $('#undoPut').textContent = coll.putaways.length ? 'Undo: ' + (coll.putaways[0].label.length > 30 ? coll.putaways[0].label.slice(0, 28).replace(/[\s,→]+$/, '') + '…' : coll.putaways[0].label) : 'Undo';
    let html = '';
    for (const k of kinds()) {
      const list = coll.boxes.filter(b => b.kind === k);
      const cnt = id => { const n = boxCopies(id); return `${n.toLocaleString()} card${n === 1 ? '' : 's'}`; };
      html += `<div class="kcol k-${k}"><div class="kind"><span class="dot" style="background:var(--c)"></span><h3>${KIND_BASE[k]}</h3><button class="nextBox" data-kind="${k}" title="Start ${KIND_BASE[k]} ${list.length + 1}: new ${KIND_BASE[k]} cards go there">+ Next box</button></div><div class="boxList">` +
        list.slice().reverse().map(b => `<button class="box k-${k}${openBox === b.id ? ' sel' : ''}" data-box="${b.id}">${coll.current[k] === b.id ? '<em>New cards go here</em>' : ''}<b>${esc(b.name)}</b><span>${cnt(b.id)} · ${money(boxValue(b.id)) || '$0.00'}</span></button>`).join('') + '</div></div>';
    }
    $('#boxes').innerHTML = html;
    renderFoil(); renderCheck(); renderPutBack(); renderDecks();
    // where-is search, or (v3.3) the Pull out filter
    const q = $('#cSearch').value.trim().toLowerCase();
    if (q) {
      const hits = new Map();
      for (const b of coll.boxes) for (const [k, n] of Object.entries(coll.items[b.id])) {
        const { id, foil } = keyParts(k), card = byId.get(id.toUpperCase()), name = card ? card.n : (coll.names && coll.names[id]) || id;
        if (!name.toLowerCase().includes(q) && !id.toLowerCase().includes(q)) continue;
        const hk = id + (foil ? '|f' : '|n');
        const h = hits.get(hk) || { id, foil, card, name, total: 0, where: [] };
        h.total += n; h.where.push({ b, n }); hits.set(hk, h);
      }
      const list = [...hits.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      $('#cResults').innerHTML = `<div class="res"><h4>${list.length ? `${list.reduce((a, h) => a + h.total, 0)} copies of ${list.length} printing${list.length === 1 ? '' : 's'}` : 'Not in your collection'}</h4>` +
        (list.length ? `<table>${list.slice(0, 200).map(h => `<tr><td class="th">${h.card && h.card.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(h.card))}" data-big="${esc(imgUrl(h.card))}">` : '<span class="noimg"></span>'}</td>
          <td class="nm"><b>${esc(h.name)}</b>${h.foil ? ' <span class="foil">✦ foil</span>' : ''} <small>${basicRune(h.card) && !h.foil ? 'basic rune, any set' : esc(h.card ? h.card.c : h.id)}</small></td>
          <td>${h.where.map(w => `<span class="bx k-${w.b.kind}">${esc(w.b.name)} ×${w.n}</span>`).join('')}</td>
          <td class="pr">${money(priceOf(h.id))}</td>
          <td class="mv">${deckBoxes().length && h.where.some(w => !isDeck(w.b)) ? `<select class="toDeck" data-card="${esc(h.id)}|${h.foil ? 'f' : 'n'}" aria-label="Pull one into a deck"><option value="">Pull into deck…</option>${deckBoxes().map(dk => `<option value="${dk.id}">${esc(dk.name)}</option>`).join('')}</select>` : ''}</td></tr>`).join('')}</table>` : '') + '</div>';
    } else $('#cResults').innerHTML = '';
    // one box's contents
    const b = openBox && boxById(openBox);
    if (!b) { $('#boxView').innerHTML = ''; return; }
    const bySet = (x, y) => (setIdx(x.card) - setIdx(y.card)) || (num(x.card) - num(y.card)) || x.id.localeCompare(y.id) || (y.foil - x.foil);
    const pr = x => x.price == null ? -1 : x.price;
    const BSORT = { set: bySet, pdown: (x, y) => (pr(y) - pr(x)) || bySet(x, y), pup: (x, y) => ((x.price == null) - (y.price == null)) || (pr(x) - pr(y)) || bySet(x, y),
      name: (x, y) => x.name.localeCompare(y.name) || bySet(x, y), qty: (x, y) => (y.n - x.n) || bySet(x, y) };
    const items = Object.entries(coll.items[b.id]).map(([k, n]) => { const { id, foil } = keyParts(k), card = byId.get(id.toUpperCase()); return { k, id, foil, n, card, name: card ? card.n : (coll.names && coll.names[id]) || id, price: priceOf(id) }; })
      .sort(BSORT[S.boxSort] || bySet);
    const others = coll.boxes.filter(o => o.id !== b.id);
    $('#boxView').innerHTML = `<div class="bv k-${b.kind}"><header><h2>${esc(b.name)} <span class="mute">· ${boxCopies(b.id)} card${boxCopies(b.id) === 1 ? '' : 's'} · ${money(boxValue(b.id)) || '$0.00'}</span></h2>
      <input type="text" id="boxName" value="${esc(b.name)}" aria-label="Box name"><button id="boxRename">Rename</button>
      ${coll.current[b.kind] === b.id ? '<span class="mute">New cards go here</span>' : `<button id="boxCurrent">Put new ${KIND_BASE[b.kind]} cards here</button>`}
      ${boxCopies(b.id) ? '' : '<button id="boxDelete">Delete empty box</button>'}<label class="bsort">Sort <select id="boxSort" aria-label="Sort this box">${[['set', 'Set & number'], ['pdown', 'Price: high to low'], ['pup', 'Price: low to high'], ['name', 'Name'], ['qty', 'Copies']].map(([v, l]) => `<option value="${v}"${(S.boxSort || 'set') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label><button id="boxClose">Close</button></header>
      ${items.length ? `<table>${items.map(it => `<tr data-ck="${esc(it.k)}"><td class="th">${it.card && it.card.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(it.card))}" data-big="${esc(imgUrl(it.card))}">` : '<span class="noimg"></span>'}</td>
        <td class="nm"><b>${esc(it.name)}</b>${it.foil ? ' <span class="foil">✦ foil</span>' : ''}${badFoil(it.card, it.foil) ? ` <span class="badf">${it.foil ? 'no foil version' : 'foil only'}</span>` : ''} <small>${basicRune(it.card) && !it.foil ? 'basic rune, any set' : esc(it.card ? it.card.c : it.id) + (it.card ? ' · ' + esc(it.card.r) : '')}</small></td>
        <td class="qty">×${it.n}</td><td class="pr">${money(it.price)}</td>
        <td><button class="rm1" title="Remove one copy from the collection (sold, traded, lost). Undo is at the top of this tab.">− 1</button></td>
        <td class="mv"><select class="mvSel" aria-label="Move to"><option value="">Move to…</option>${others.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></td></tr>`).join('')}</table>` : '<p class="none">Empty box.</p>'}</div>`;
  }
  $('#boxes').addEventListener('click', e => {
    const nb = e.target.closest('.nextBox');
    if (nb) { const k = nb.dataset.kind, b = addBox(coll, k); saveColl(true); render(); renderColl(); toast(`Started ${b.name}: new ${KIND_BASE[k]} cards go there`); return; }
    const bx = e.target.closest('[data-box]');
    if (bx) { openBox = openBox === bx.dataset.box ? null : bx.dataset.box; store.set('openBox', openBox); renderColl(); if (openBox) $('#boxView').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  $('#boxView').addEventListener('click', e => {
    const b = boxById(openBox); if (!b) return;
    const t = e.target;
    if (t.id === 'boxClose') { openBox = null; store.set('openBox', null); renderColl(); }
    else if (t.id === 'boxRename') { const v = $('#boxName').value.trim(); if (v && v !== b.name) { b.name = v; saveColl(true); render(); renderColl(); } }
    else if (t.id === 'boxCurrent') { coll.current[b.kind] = b.id; saveColl(true); render(); renderColl(); }
    else if (t.id === 'boxDelete') { const last = coll.boxes.filter(x => x.kind === b.kind).length === 1;
      if (boxCopies(b.id) || last && modeKinds().includes(b.kind)) { toast("Can't delete the only box of its kind"); return; }
      coll.boxes = coll.boxes.filter(x => x.id !== b.id); delete coll.items[b.id];
      if (coll.current[b.kind] === b.id) { if (last) delete coll.current[b.kind]; else coll.current[b.kind] = coll.boxes.filter(x => x.kind === b.kind).slice(-1)[0].id; }
      openBox = null; saveColl(true); render(); renderColl(); }
    else if (t.classList.contains('rm1')) {
      const k = t.closest('tr').dataset.ck, m = coll.items[b.id]; m[k]--; if (m[k] <= 0) delete m[k];
      const { id, foil } = keyParts(k), label = `Removed 1 ${nameOfId(id)}${foil ? ' (foil)' : ''} from ${b.name}`;
      coll.putaways.unshift({ t: Date.now(), label, type: 'remove', box: b.id, key: k, n: 1 }); coll.putaways = coll.putaways.slice(0, 20);
      saveColl(true); renderColl(); toast(label + ' · Undo is at the top of this tab', 4000);
    }
  });
  $('#boxView').addEventListener('change', e => {
    if (e.target.id === 'boxSort') { S.boxSort = e.target.value; store.set('settings', S); renderColl(); return; }
    const b = boxById(openBox); if (!b || !e.target.classList.contains('mvSel') || !e.target.value) return;
    const k = e.target.closest('tr').dataset.ck, to = e.target.value, n = coll.items[b.id][k];
    coll.items[to][k] = (coll.items[to][k] || 0) + n; delete coll.items[b.id][k];
    coll.putaways.unshift({ t: Date.now(), label: `Moved ${n} ${nameOfId(keyParts(k).id)} from ${b.name} to ${boxById(to).name}`, type: 'reorg', moves: [{ from: b.id, to, k, n }] }); coll.putaways = coll.putaways.slice(0, 20);
    saveColl(true); renderColl(); toast(`Moved ${n} to ${boxById(to).name}`);
  });
  $('#boxView').addEventListener('keydown', e => { if (e.target.id === 'boxName' && e.key === 'Enter') $('#boxRename').click(); });
  for (const id of ['#cResults', '#boxView', '#deckView']) {
    $(id).addEventListener('mouseover', e => { const img = e.target.closest('img[data-big]'); if (!img) { ui.prev.hidden = true; return; } ui.prev.src = img.dataset.big; ui.prev.hidden = false; prevAt(e); });
    $(id).addEventListener('mouseleave', () => { ui.prev.hidden = true; });
  }
  $('#cSearch').oninput = renderColl;
  /* ==== Pull out (3.3; on the Sort tab since 3.7): the cards to take out by hand. Everything else goes into Bulk
     (or Misc) at Put away, so there's no other sorting.
     What: anything to pull out, or only deck needs (★ replaces a proxy or is missing), toploaders, double sleeves
     (incl. Showcase runes), or sleeves. From: this session, the last put away, or the whole collection (decks left out).
     For a card that's only pulled for a deck, just the copies the deck needs are listed (4 Hold 'Em, deck short 1 → 1).
     Order: deck needs first, then by price. Session rows tick the session's own pulled marks (search, Enter, log and
     Undo all work); the other lists keep their own ticks until the list changes. */
  const PULL_WHAT = { any: 'Anything to pull out', deck: '★ Deck needs', top: 'Toploader', dbl: 'Double sleeve', slv: 'Sleeve' };
  const PULL_FROM = { session: 'This session', last: 'Last put away', all: 'Whole collection' };
  const TIER_NAME = { top: 'Toploader', dbl: 'Double sleeve', slv: 'Sleeve' };
  let pullTicks = store.get('pullTicks', { scope: '', done: {} });
  function pullTier(card, foil, p) {
    const d = decide(card, foil);
    if (d.dest === 'top') return 'top';
    if (d.kind === 'rune+') return 'dbl';
    const t = tierOf(p); return t === 'top' ? 'dbl' : t;
  }
  // copies of a pull-out row already pulled
  const pullDone = r => r.rows ? Math.min(r.n, r.rows.reduce((a, x) => a + pulledOf(x), 0))
    : (v => v === true ? r.n : Math.max(0, Math.min(+v || 0, r.n)))(pullTicks.done[r.k]);
  function pullCount() { return rows.filter(r => r.card).reduce((a, r) => a + (pullTier(r.card, r.foil, r.price) ? r.n : r.deck ? Math.min(r.deck.n, r.n) : 0), 0); }
  function pullScope() {
    if (S.pullFrom === 'last') { const e = coll.putaways.find(x => !x.type && x.adds); return { token: e ? 'last:' + e.t : 'last:none', e }; }
    return { token: S.pullFrom };
  }
  function pullOutRows() {
    const out = new Map(), add = (id, foil, n, where, deck, row) => {
      const card = byId.get(String(id).toUpperCase()); if (!card || n <= 0) return;
      const price = priceOf(card.i), tier = pullTier(card, foil, price), k = card.i + (foil ? '|f' : '|n');
      const r = out.get(k) || { k, id: card.i, foil, card, name: card.n, price, tier, n: 0, where: [], deck: null, rows: row ? [] : null };
      r.n += n; if (where) r.where.push({ b: where, n }); if (row) r.rows.push(row);
      if (deck) r.deck = r.deck ? Object.assign({}, r.deck, { n: r.deck.n + deck.n }) : deck;
      out.set(k, r);
    };
    if (S.pullFrom === 'session') {
      for (const r of rows) if (r.card) add(r.id, r.foil, r.n, null, r.deck ? { deck: r.deck.deck, kind: r.deck.kind, n: r.deck.n } : null, r);
    } else {
      const src = [];
      if (S.pullFrom === 'last') { const e = pullScope().e; for (const a of (e ? e.adds : [])) { const b = boxById(a.box); if (b && !isDeck(b) && (coll.items[a.box] || {})[a.key] > 0) src.push({ b, k: a.key, n: Math.min(a.n, coll.items[a.box][a.key]) }); } }
      else for (const b of coll.boxes) if (!isDeck(b)) for (const [k, n] of Object.entries(coll.items[b.id])) src.push({ b, k, n });
      let gaps = new Map(); try { gaps = deckGaps(); } catch (e) {}
      src.sort((x, y) => keyParts(y.k).foil - keyParts(x.k).foil);
      for (const x of src) {
        const { id, foil } = keyParts(x.k), card = byId.get(id.toUpperCase()); let deck = null;
        const l = card && gaps.get(normName(card.n));
        if (l && l.length) { const g = l[0], n = Math.min(g.n, x.n); g.n -= n; if (!g.n) l.shift(); deck = { deck: g.deck, kind: g.kind, n }; }
        add(id, foil, x.n, x.b, deck, null);
      }
    }
    const w = S.pullWhat;
    // r.have = copies there; r.n = copies to pull: all of a sleeve/toploader card, only what a deck needs otherwise
    return [...out.values()].filter(r => w === 'deck' ? r.deck : w === 'any' ? r.deck || r.tier : r.tier === w)
      .map(r => { r.have = r.n; r.n = w === 'deck' || (w === 'any' && !r.tier) ? Math.min(r.deck.n, r.have) : r.have; return r; })
      .sort((a, b) => (!!b.deck - !!a.deck) || ((b.price ?? -1) - (a.price ?? -1)) || a.name.localeCompare(b.name));
  }
  let pullShown = [];
  function pullOutHtml(q) {
    const sc = pullScope();
    if (S.pullFrom !== 'session' && pullTicks.scope !== sc.token) { pullTicks = { scope: sc.token, done: {} }; store.set('pullTicks', pullTicks); }
    let list = pullOutRows();
    const all = list, n = all.reduce((a, r) => a + r.n, 0), nd = all.reduce((a, r) => a + pullDone(r), 0);
    if (q) {
      if (S.pullFrom === 'session') { const m = searchFilter(q), ids = new Set(rows.filter(m).map(r => r.id + '|' + (r.foil ? 'f' : 'n'))); list = list.filter(r => ids.has(r.k)); }
      else list = list.filter(r => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
    }
    if (S.hideDone) list = list.filter(r => pullDone(r) < r.n);
    pullShown = list;
    const empty = S.pullFrom === 'session' ? (rows.length ? 'Nothing to pull out: every card goes straight into Bulk or Misc.' : '')
      : S.pullFrom === 'last' && !sc.e ? 'Nothing put away yet.' : 'Nothing to pull out.';
    if (!all.length) return empty ? `<div class="res pullRes"><h4>${esc(empty)}</h4></div>` : '';
    const tags = r => `${r.deck ? `<span class="tag t-deck" title="${esc(deckNote(r.deck))}">★ ${esc(r.deck.deck)}: ${r.deck.kind === 'proxy' ? 'proxy' : 'missing'}${r.deck.n < r.n ? ` (needs ${r.deck.n})` : ''}</span>` : ''}${r.tier ? `<span class="tag ${r.tier === 'top' ? 't-top' : 'sl-' + r.tier}">${TIER_NAME[r.tier]}</span>` : ''}`;
    return `<div class="res pullRes"><h4>${S.pullWhat === 'any' ? 'Pull out' : esc(PULL_WHAT[S.pullWhat])}: ${n} card${n === 1 ? '' : 's'} · ${money(all.reduce((a, r) => a + (r.price || 0) * r.n, 0)) || '$0.00'}<span class="prog">${nd} of ${n} pulled</span></h4>` +
      (list.length ? `<table>${list.map(r => { const pn = pullDone(r), done = pn >= r.n, part = pn > 0 && !done;
        return `<tr class="${done ? 'done' : ''}${part ? ' part' : ''}" data-pk="${esc(r.k)}" data-n="${r.n}">
        <td class="ck"><input type="checkbox" class="pullOut" aria-label="Pulled out all ${r.n}" ${done ? 'checked' : ''}${part ? ' data-part="1"' : ''}></td>
        <td class="th">${r.card.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(r.card))}" data-big="${esc(imgUrl(r.card))}">` : '<span class="noimg"></span>'}</td>
        <td class="nm"><b>${esc(r.name)}</b>${r.foil ? ' <span class="foil">✦ foil</span>' : ''} <small>${esc(r.card.c)} · ${esc(r.card.r)}</small></td>
        <td class="qty">${r.n > 1 ? `<span class="step"><button class="pm" data-s="-1" aria-label="One fewer pulled"${pn ? '' : ' disabled'}>−</button><b>${pn}/${r.n}</b><button class="pm" data-s="1" aria-label="One more pulled"${done ? ' disabled' : ''}>+</button></span>` : '×1'}${r.have > r.n ? `<small class="mute of" title="Only ${r.n} of the ${r.have} copies need pulling out; leave the rest with the bulk">of ${r.have}</small>` : ''}</td>
        <td class="tg">${tags(r)} <small class="mute">${esc(playInfo(r.card).label)}</small></td>
        <td class="pr">${money(r.price) || '<span class="mute">—</span>'}</td>
        <td>${r.where.length ? r.where.map(w => `<span class="bx k-${w.b.kind}">${esc(w.b.name)} ×${w.n}</span>`).join('') : ''}</td></tr>`; }).join('')}</table>`
        : `<p class="none">${q ? 'No matches.' : 'All pulled.'}</p>`) + '</div>';
  }
  function setPullDone(r, next) {
    next = Math.max(0, Math.min(r.n, next));
    if (r.rows) { let left = next; tick(r.rows.map(x => { const to = Math.min(left, x.n); left -= to; return { r: x, to }; })); return; }
    if (next) pullTicks.done[r.k] = next; else delete pullTicks.done[r.k];
    store.set('pullTicks', pullTicks); render();
  }
  if (!PULL_FROM[S.pullFrom]) S.pullFrom = 'session';
  if (!PULL_WHAT[S.pullWhat]) S.pullWhat = 'any';
  $('#pullWhat').innerHTML = Object.entries(PULL_WHAT).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#pullFrom').innerHTML = Object.entries(PULL_FROM).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#pullWhat').value = S.pullWhat; $('#pullFrom').value = S.pullFrom;
  $('#pullWhat').onchange = () => { S.pullWhat = $('#pullWhat').value; store.set('settings', S); render(); };
  $('#pullFrom').onchange = () => { S.pullFrom = $('#pullFrom').value; store.set('settings', S); render(); };
  // Like the box lists: clicking the row pulls one more copy (after the last one it goes back to none),
  // − / + step one copy, the checkbox is all or none.
  ui.groups.addEventListener('click', e => {
    const t = e.target, tr = t.closest('tr[data-pk]'); if (!tr) return;
    const r = pullShown.find(x => x.k === tr.dataset.pk); if (!r) return;
    const now = pullDone(r), pm = t.closest('.pm');
    if (pm) setPullDone(r, now + +pm.dataset.s);
    else if (t.closest('a, button, select')) return;
    else if (t.classList.contains('pullOut')) setPullDone(r, t.checked ? r.n : 0);
    else setPullDone(r, now >= r.n ? 0 : now + 1);
  });
  $('#undoPut').onclick = undoPutAway;
  ui.putBtn.onclick = putAway;
  // files: the whole collection as JSON (Firefox can't write to a file on its own, so Save downloads a copy)
  $('#saveBtn').onclick = () => {
    coll.changes = 0; coll.savedAt = Date.now(); store.set('coll', coll);
    saveBlob(JSON.stringify({ app: 'rift-box-collection', version: 1, saved: new Date().toISOString(), coll }, null, 1), 'rift-collection.json', 'application/json');
    renderSaveState(); toast('Collection saved to a file');
  };
  $('#openIn').onchange = async () => {
    const f = $('#openIn').files[0]; $('#openIn').value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.app !== 'rift-box-collection' || !d.coll || !Array.isArray(d.coll.boxes)) throw new Error("isn't a collection file from this page");
      const total = d.coll.boxes.reduce((a, b) => a + Object.values(d.coll.items[b.id] || {}).reduce((x, n) => x + n, 0), 0);
      const lost = coll.changes ? `\n\nThis browser has ${coll.changes} change${coll.changes === 1 ? '' : 's'} not saved to a file; they'll be replaced.` : '';
      if (!window.confirm(`Replace the collection in this browser with ${f.name} (${d.coll.boxes.length} boxes, ${total} cards, saved ${new Date(d.saved).toLocaleString()}${d.from === 'phone' ? ' on the phone' : ''})?${lost}`)) return;
      coll = d.coll; coll.changes = 0; coll.savedAt = Date.parse(d.saved) || Date.now(); openBox = null;
      const mg = migrateBulk(coll); if (mg) coll.changes = 1; ensureBoxes();
      fixAllProxies(); store.set('coll', coll); build(); render(); renderColl();
      toast(mg ? `Opened ${f.name} · merged ${mg.boxes} boxes into ${mg.name} (${mg.cards} cards). Save to file when you're happy with it.` : `Opened ${f.name}`, mg ? 7000 : 2500);
    } catch (err) { toast(f.name + ' ' + err.message, 6000); }
  };
  function collCopies() { const out = []; for (const b of coll.boxes) for (const [k, n] of Object.entries(coll.items[b.id])) { const { id, foil } = keyParts(k); out.push({ id, foil, n, box: b }); } return out; }
  $('#cRbBtn').onclick = () => {
    if ($('#cRbWhat').value === 'last') {
      const e = coll.putaways.find(x => !x.type && x.adds); if (!e) { toast('Nothing put away yet'); return; }
      saveBlob(rbCsv(e.adds.map(a => Object.assign(keyParts(a.key), { n: a.n }))), `riftbound-putaway-${stamp()}.csv`);
    } else saveBlob(rbCsv(collCopies()), `riftbound-collection-${stamp()}.csv`);
  };
  $('#whereBtn').onclick = () => {
    const list = collCopies().sort((a, b) => a.box.name.localeCompare(b.box.name, 'en', { numeric: true }) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    const lines = ['Box,CardId,Name,Set,Foil,Copies,Price'].concat(list.map(c => { const card = byId.get(c.id.toUpperCase()), p = priceOf(c.id); return [csvQ(c.box.name), c.id, csvQ(card ? card.n : (coll.names && coll.names[c.id]) || c.id), csvQ(setNameOf(card ? card.s : '')), c.foil ? 'yes' : 'no', c.n, p != null ? p.toFixed(2) : ''].join(','); }));
    saveBlob(lines.join('\n') + '\n', `rift-where-${stamp()}.csv`);
  };
  /* ==== Box check: cards that belong in a different box now ====
     Prices and play rates change (and cards get banned): every copy in a box (not in a deck) is run through the same
     rules as the sorter; a copy whose pile differs from its box's kind is listed. "Keep here" remembers a choice
     (coll.keep['boxId|ID|f']). "Move them all" moves each into the newest box of its new kind (one entry in Undo last
     put away). Needs play rates and prices loaded, or it stays quiet. */
  function boxCheck() {
    if ((!domMode() && (!USAGE || !USAGE.cur)) || !PRICES || !DATA) return null;
    const out = [], keep = coll.keep || {};
    for (const b of coll.boxes) {
      if (b.kind === 'deck') continue;
      for (const [k, n] of Object.entries(coll.items[b.id])) {
        const { id, foil } = keyParts(k), card = byId.get(id.toUpperCase()); if (!card || n <= 0 || keep[b.id + '|' + k]) continue;
        const d = decide(card, foil), to = KIND[d.dest]; if (to === b.kind || !coll.current[to]) continue;
        const why = domMode() ? (b.kind === 'meta' || b.kind === 'junk' ? 'Goes in Bulk' : to === 'top' || b.kind === 'top' ? 'Price changed' : DOM_DESTS.includes(b.kind) && DOM_DESTS.includes(to) ? 'Domain corrected' : 'Rules changed')
          : /Banned/.test(d.label) ? 'Banned' : to === 'meta' ? 'Now played' : b.kind === 'meta' && to === 'junk' ? 'Out of the meta' : to === 'top' || b.kind === 'top' ? 'Price changed' : 'Rules changed';
        out.push({ box: b, k, id, foil, n, card, to, why, detail: d.why, price: priceOf(id), tier: d.tier });
      }
    }
    return out;
  }
  let showCheck = false;
  function renderCheck() {
    const el = $('#checkBox'); if (!el) return;
    const l = boxCheck();
    const n = l ? l.reduce((a, x) => a + x.n, 0) : 0;
    $('#collCheck').textContent = n ? `· ${n} to re-sort` : '';
    if (!l) { el.innerHTML = ''; return; }
    if (!n) { el.innerHTML = '<div class="bchk0">✓ Box check: every card is in the right box for today\'s prices and play rates.</div>'; return; }
    const by = new Map(); for (const x of l) { if (!by.has(x.box.id)) by.set(x.box.id, []); by.get(x.box.id).push(x); }
    const cnt = {}; for (const x of l) cnt[x.why] = (cnt[x.why] || 0) + x.n;
    const sl = l.filter(x => x.tier === 'slv' || x.tier === 'dbl').reduce((a, x) => a + x.n, 0);
    el.innerHTML = `<div class="bchk"><div class="drow"><b>${n} card${n === 1 ? ' belongs' : 's belong'} in a different box now</b>${sl ? `<span class="mute">${sl} to sleeve (tagged)</span>` : ''}<span class="mute">${Object.entries(cnt).map(([w, c]) => `${c} ${w.toLowerCase()}`).join(' · ')}</span>
      <button id="chkShow" aria-pressed="${showCheck}">${showCheck ? 'Hide' : 'Show'}</button>${showCheck ? '<button id="chkPrint">Print</button><button class="primary" id="chkMove">Move them all</button>' : ''}</div>
      ${showCheck ? [...by].map(([bid, xs]) => { const b = boxById(bid); xs.sort((p, q) => (setIdx(p.card) - setIdx(q.card)) || (num(p.card) - num(q.card)));
        return `<div class="pbox k-${b.kind}"><h5>From ${esc(b.name)} <span class="mute">· ${xs.reduce((a, x) => a + x.n, 0)}</span></h5><table class="dtab">${xs.map(x => `<tr data-ck="${esc(bid + '|' + x.k)}"><td class="nm"><span class="pc">${esc(x.card.c.split('/')[0])}</span> <b>${esc(x.card.n)}</b>${x.foil ? ' <span class="foil">✦</span>' : ''}${x.n > 1 ? ` ×${x.n}` : ''}</td>
          <td class="stc"><span class="bx k-${x.to}">→ ${esc((boxById(coll.current[x.to]) || {}).name || KIND_BASE[x.to])}</span></td><td class="why"><b>${esc(x.why)}</b> ${tierTag(x)}<span class="mute">${esc(x.detail)}</span></td><td class="pr">${money(x.price)}</td>
          <td class="acts"><button data-ck="move" title="Move it now">Move</button><button data-ck="keep" title="Leave it in ${esc(b.name)}; don't list it again">Keep here</button></td></tr>`).join('')}</table></div>`; }).join('') : ''}</div>`;
  }
  function checkMove(list, label) {
    const moves = [];
    for (const x of list) { const to = coll.current[x.to]; if (!to) continue; moveCopy(x.box.id, x.k, to, x.n); moves.push({ from: x.box.id, to, k: x.k, n: x.n }); }
    if (!moves.length) return;
    coll.putaways.unshift({ t: Date.now(), label, type: 'reorg', moves }); coll.putaways = coll.putaways.slice(0, 20);
    saveColl(true); renderColl();
    const by = new Map(); for (const m of moves) { const k = `${boxById(m.from).name} → ${boxById(m.to).name}`; by.set(k, (by.get(k) || 0) + m.n); }
    toast('Moved ' + [...by].map(([k, n]) => `${n}: ${k}`).join(', '), 5000);
  }
  $('#foilBox').addEventListener('click', e => {
    let n = 0;
    if (e.target.id === 'ffAll') for (const x of foilIssues()) n += fixFoil(x.b.id, x.k);
    else if (e.target.dataset.ff === 'fix') { const tr = e.target.closest('tr[data-ff]'), v = tr.dataset.ff, i = v.indexOf('|'); n = fixFoil(v.slice(0, i), v.slice(i + 1)); }
    if (!n) return;
    saveColl(true); renderColl(); toast(`Fixed the foil mark on ${n} card${n === 1 ? '' : 's'}`);
  });
  $('#checkBox').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'chkShow') { showCheck = !showCheck; renderCheck(); return; }
    const l = boxCheck() || [];
    if (b.id === 'chkMove') { const n = l.reduce((a, x) => a + x.n, 0); if (window.confirm(`Move ${n} card${n === 1 ? '' : 's'} into their new boxes? (Undo can reverse it.)`)) checkMove(l, `Box check: moved ${n} cards`); return; }
    if (b.id === 'chkPrint') {
      const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups for this page to print'); return; }
      const by = new Map(); for (const x of l) { if (!by.has(x.box.name)) by.set(x.box.name, []); by.get(x.box.name).push(x); }
      w.document.write(`<!DOCTYPE html><title>Box check</title><style>body{font:13px/1.45 -apple-system,system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px}h5{font-size:14px;margin:14px 0 4px;border-bottom:1px solid #999}ul{list-style:none;margin:0;padding:0}li{padding:2px 0 2px 20px;position:relative}li::before{content:"";position:absolute;left:0;top:5px;width:10px;height:10px;border:1.5px solid #333;border-radius:2px}code{font-size:11.5px;color:#444}i{color:#666}</style><h1>Box check: cards to move</h1>` +
        [...by].map(([bn, xs]) => `<h5>From ${esc(bn)}</h5><ul>${xs.map(x => `<li><code>${esc(x.card.c.split('/')[0])}</code> ${esc(x.card.n)}${x.foil ? ' ✦' : ''}${x.n > 1 ? ' ×' + x.n : ''} → <b>${esc((boxById(coll.current[x.to]) || {}).name || '')}</b>${x.tier === 'dbl' ? ' <b>· perfect fit + penny sleeve</b>' : x.tier === 'slv' ? ' <b>· perfect fit</b>' : ''} <i>${esc(x.why)}</i></li>`).join('')}</ul>`).join(''));
      w.document.close(); w.focus(); setTimeout(() => w.print(), 200); return;
    }
    const tr = b.closest('tr'); if (!tr) return;
    const x = l.find(y => y.box.id + '|' + y.k === tr.dataset.ck); if (!x) return;
    if (b.dataset.ck === 'move') checkMove([x], `Box check: ${x.card.n} → ${(boxById(coll.current[x.to]) || {}).name}`);
    else if (b.dataset.ck === 'keep') { coll.keep = coll.keep || {}; coll.keep[x.box.id + '|' + x.k] = Date.now(); saveColl(true); renderCheck(); toast(`${x.card.n} stays in ${x.box.name}`); }
  });

  /* ==== Decks: a built deck is a place in the collection, like a box ====
     A deck box is {id, kind: 'deck', name, list: {listKey: {name, n, id, side}}, hist: [...]}; coll.items[deck.id] holds
     the real copies in it ('ID|f': n), the same as a box (main deck and sideboard together, like the deck box itself).
     listKey = normName(card name) for the main deck, + '#side' for the sideboard. Any printing counts toward a name; the
     copies of a name in the deck fill the main deck first, then the sideboard.
     Adding cards (numpad, name, pasted list, CSV, or Where is…) works in one of three modes:
       pull = move copies out of the boxes (Meta, Junk, Misc, Toploaders; the exact printing typed first, then normal
              before foil, cheapest first); other decks only when no box has one (the pick list says which deck),
       new  = add copies that were never in a box (a precon), list = list only. */
  const isDeck = b => !!b && b.kind === 'deck';
  const storeBoxes = () => coll.boxes.filter(b => !isDeck(b));
  const deckBoxes = () => coll.boxes.filter(isDeck);
  const PULL_ORDER = { meta: 0, junk: 1, misc: 2, top: 3, deck: 9 };
  const DECK_MODES = { pull: 'Pull from my boxes', new: 'New cards', list: 'List only' };
  let openDeck = store.get('openDeck', null), deckSide = false, dissolveAsk = false, showPick = false, showMiss = false, showProxyAll = false, showProxy = false, showBk = false, showXp = false;
  const cardOf = id => byId.get(String(id).toUpperCase());
  const nameOfId = id => { const c = cardOf(id); return c ? c.n : (coll.names && coll.names[id]) || id; };
  const baseKey = k => k.replace(/#side$/, '');
  const groupOf = card => !card ? 'main' : card.t === 'B' ? 'bf' : (/ Rune$/.test(card.n) || /-R\d\d/.test(card.i)) ? 'rune' : 'main';
  const DGROUPS = { main: 'Main deck', bf: 'Battlefields', rune: 'Runes', side: 'Sideboard', extra: 'In the deck, not on the list' };
  function newDeck() {
    const n = deckBoxes().length + 1, b = { id: 'b' + coll.nextId++, kind: 'deck', name: 'Deck ' + n, list: {}, hist: [] };
    coll.boxes.push(b); coll.items[b.id] = {}; return b;
  }
  // every copy in the collection, by card name: [{box, k, id, foil, n, price}]
  function nameIndex() {
    const m = new Map();
    for (const b of coll.boxes) for (const [k, n0] of Object.entries(coll.items[b.id] || {})) {
      const n = n0 - (isDeck(b) ? backerOf(b, k) : 0);
      if (n <= 0) continue;
      const { id, foil } = keyParts(k), key = normName(nameOfId(id));
      if (!m.has(key)) m.set(key, []);
      m.get(key).push({ box: b, k, id, foil, n, price: priceOf(id) });
    }
    return m;
  }
  const printingsOf = name => (byName.get(normName(name)) || []).slice().sort((a, b) => setIdx(a) - setIdx(b) || num(a) - num(b) || a.i.localeCompare(b.i));
  const cheapestOf = name => { let best = null; for (const c of printingsOf(name)) { const p = priceOf(c.i); if (p == null) continue; if (!best || p < best.p) best = { c, p }; } return best; };
  const setNameOf2 = c => (DATA.sets.find(x => x.id === c.s) || {}).name || c.s;
  const baseCard = name => { const l = (byName.get(normName(name)) || []).slice().sort((a, b) => (a.r === 'Showcase') - (b.r === 'Showcase') || setIdx(a) - setIdx(b) || num(a) - num(b)); return l[0] || null; };
  function moveCopy(from, k, to, n) {
    const a = coll.items[from], b = coll.items[to];
    a[k] -= n; if (a[k] <= 0) delete a[k];
    b[k] = (b[k] || 0) + n;
  }
  /* Proxy backers: the bulk card behind each proxy in its sleeve sits in the deck box too, marked in deck.backer =
     {key: n}. Marked copies never count as deck cards (not on the list, not "extra", not in the deck CSV, never pulled
     into another deck). No one-to-one match: a deck wants as many backers as proxies. */
  const backerOf = (d, k) => (d && d.backer && d.backer[k]) || 0;
  const backerN = d => Object.values((d && d.backer) || {}).reduce((a, n) => a + n, 0);
  /* Shared backers: decks with the same deck.bkShare list (deck ids, on each member) use their backers as one pile, so a
     backer can sit behind a proxy in any of them and → Junk takes any card from the group. Copies stay recorded in the
     deck boxes so each deck's count stays right; when the card you took out is recorded under another deck of the group,
     one of this deck's backers is recorded under that deck instead. A deck with no bkShare has its own backers. */
  const shareOf = d => { if (!d) return []; const g = Array.isArray(d.bkShare) ? d.bkShare.map(boxById).filter(isDeck) : []; return g.length > 1 && g.includes(d) ? g : [d]; };
  function setShare(ids) { ids = [...new Set(ids)]; for (const id of ids) { const x = boxById(id); if (!isDeck(x)) continue; if (ids.length > 1) x.bkShare = ids.slice(); else delete x.bkShare; } }
  function fixShares() { // drop deleted decks; a deck whose group lists it no more stands alone
    for (let pass = 0; pass < 2; pass++) for (const d of coll.boxes) if (isDeck(d) && d.bkShare) {
      const ok = d.bkShare.filter(id => { const x = boxById(id); return isDeck(x) && (x === d || (Array.isArray(x.bkShare) && x.bkShare.includes(d.id))); });
      if (ok.length > 1 && ok.includes(d.id)) d.bkShare = ok; else delete d.bkShare;
    }
  }
  function toggleShare(d, xid) {
    const g = shareOf(d).map(b => b.id), x = boxById(xid); if (!isDeck(x) || x === d) return;
    if (g.includes(xid)) { setShare(g.filter(id => id !== xid)); delete x.bkShare; lastDeckMsg = `${x.name} keeps its own backers now`; }
    else { setShare(shareOf(x).map(b => b.id).filter(id => id !== xid)); setShare([...g, xid]); lastDeckMsg = `${x.name} shares backers with ${d.name} now`; }
    saveColl(true); renderColl(); toast(lastDeckMsg);
  }
  const realItems = d => Object.entries(coll.items[d.id] || {}).map(([k, c]) => [k, c - backerOf(d, k)]).filter(([, c]) => c > 0);
  function fixBackers(d) { // a marked copy that left the deck (moved, dissolved) isn't a backer any more
    if (!d.backer) return;
    const it = coll.items[d.id] || {};
    for (const k of Object.keys(d.backer)) { const n = Math.min(d.backer[k], it[k] || 0); if (n > 0) d.backer[k] = n; else delete d.backer[k]; }
    if (!Object.keys(d.backer).length) delete d.backer;
  }
  const inDeckOf = (deck, key) => realItems(deck).filter(([k]) => normName(nameOfId(keyParts(k).id)) === key);
  const inDeckN = (deck, key) => inDeckOf(deck, key).reduce((a, [, c]) => a + c, 0);
  const listTotal = (deck, key) => ((deck.list[key] || {}).n || 0) + ((deck.list[key + '#side'] || {}).n || 0);
  /* Proxies: stand-ins for cards a deck doesn't have yet (printed or written cards in the sleeve). They aren't cards in the
     collection; a deck just counts them per card name: deck.proxy = {nameKey: n}. A deck never has more real copies plus
     proxies than its list asks for, so when a real copy comes in (pulled, + I have it, new cards, moved in on the phone)
     a proxy goes away, and deck.proxyOut remembers which proxies to take out of the sleeves. Proxied slots are filled
     from your boxes only, never from another deck. */
  const proxyN = (deck, key) => ((deck.proxy || {})[key]) || 0;
  const proxyTotal = deck => Object.values(deck.proxy || {}).reduce((a, n) => a + n, 0);
  const proxyOutTotal = deck => Object.values(deck.proxyOut || {}).reduce((a, n) => a + n, 0);
  let proxyNews = [];
  function fixProxies(deck) {
    if (!deck.proxy) return;
    for (const [key, n] of Object.entries(deck.proxy)) {
      const room = Math.max(0, listTotal(deck, key) - inDeckN(deck, key));
      if (n <= room) { if (n <= 0) delete deck.proxy[key]; continue; }
      const out = n - room;
      if (room) deck.proxy[key] = room; else delete deck.proxy[key];
      // a proxy that a real card replaced goes on the take-out list; one dropped because the list got shorter does too
      deck.proxyOut = deck.proxyOut || {}; deck.proxyOut[key] = (deck.proxyOut[key] || 0) + out;
      proxyNews.push(`${deck.name}: take out ${out} prox${out === 1 ? 'y' : 'ies'} for ${nameOfKey(deck, key)}`);
    }
  }
  /* Basic runes (the plain Common Fury/Calm/Mind/Body/Chaos/Order Rune of every set, normal finish) are one card: every
     copy is kept under the Origins printing (OGN-007 Fury … OGN-214 Order), so boxes, decks, Where is… and pulls count
     them together. Foil runes and Showcase runes (a/b/c) keep their own printings. */
  const RUNE_CANON = { Fury: 'OGN-007', Calm: 'OGN-042', Mind: 'OGN-089', Body: 'OGN-126', Chaos: 'OGN-166', Order: 'OGN-214' };
  const basicRune = c => !!(c && c.r === 'Common' && / Rune$/.test(c.n) && RUNE_CANON[c.d]);
  const canonKey = k => { if (typeof k !== 'string' || k.indexOf('|') < 0) return k; const { id, foil } = keyParts(k); if (foil) return k; const c = byId.get(id.toUpperCase()); return basicRune(c) && RUNE_CANON[c.d] !== c.i ? RUNE_CANON[c.d] + '|n' : k; };
  function mergeRunes() { // returns how many copies were re-filed
    if (!coll || !byId.size) return 0;
    let n = 0;
    for (const b of coll.boxes) { const it = coll.items[b.id] || {}; for (const k of Object.keys(it)) { const c = canonKey(k); if (c !== k) { it[c] = (it[c] || 0) + it[k]; n += it[k]; delete it[k]; } } }
    if (!n) return 0;
    const fix = o => { if (o && o.k) o.k = canonKey(o.k); if (o && o.key) o.key = canonKey(o.key); };
    for (const d of coll.boxes) for (const h of d.hist || []) for (const m of h.moves || []) fix(m); // so Undo finds them
    for (const e of coll.putaways || []) { for (const a of e.adds || []) fix(a); for (const m of e.moves || []) fix(m); fix(e); }
    if (coll.keep) coll.keep = Object.fromEntries(Object.entries(coll.keep).map(([k, t]) => { const i = k.indexOf('|'); return [k.slice(0, i + 1) + canonKey(k.slice(i + 1)), t]; }));
    return n;
  }
  function fixAllProxies() {
    if (!coll) return;
    ensureBoxes();
    mergeRunes();
    const old = coll.boxes.find(b => b.kind === 'backer'); // an early v1.40 test kept backers in their own box: move them into their decks
    if (old) {
      const it = coll.items[old.id] || {};
      for (const d of coll.boxes) if (isDeck(d)) for (const [k, n] of Object.entries(d.backer || {})) { const m = Math.min(n, it[k] || 0); if (m) moveCopy(old.id, k, d.id, m); }
      for (const [k, n] of Object.entries(it)) if (n > 0) moveCopy(old.id, k, homeBox(keyParts(k).id, keyParts(k).foil), n);
      coll.boxes = coll.boxes.filter(b => b !== old); delete coll.items[old.id];
    }
    for (const d of coll.boxes) if (isDeck(d)) { fixProxies(d); fixBackers(d); }
    fixShares();
    if (proxyNews.length) { const t = proxyNews.join(' · '); proxyNews = []; setTimeout(() => toast(t, 6000), 0); }
  }
  const nameOfKey = (deck, key) => ((deck.list[key] || deck.list[key + '#side'] || {}).name) || (byName.get(key) ? byName.get(key)[0].n : key);
  // proxy every copy of the list you can't pull from a box (missing, or only in another deck)
  function proxyRest(deck) {
    const idx = nameIndex(), before = JSON.stringify(deck.proxy || {}); let n = 0;
    deck.proxy = deck.proxy || {};
    for (const key of [...new Set(Object.keys(deck.list).map(baseKey))]) {
      const short = Math.max(0, listTotal(deck, key) - inDeckN(deck, key));
      const inBoxes = (idx.get(key) || []).filter(x => !isDeck(x.box)).reduce((a, x) => a + x.n, 0);
      const want = Math.max(0, short - inBoxes), add = want - proxyN(deck, key);
      if (add > 0) { deck.proxy[key] = want; n += add; }
    }
    if (!n) { toast('Nothing to proxy: every card on the list is in this deck or in a box'); return 0; }
    deckHist(deck, `Proxy the rest (${n})`, [], [], [], JSON.parse(before));
    return n;
  }
  // order to take copies from: the exact printing asked for first, then boxes (Meta, Junk, Misc, Toploaders), normal
  // before foil, cheapest first; other decks last
  function pullOrder(deck, key, pref) {
    const cands = (nameIndex().get(key) || []).filter(x => x.box.id !== deck.id);
    const score = x => [isDeck(x.box) ? 1 : 0, pref && pref.id && x.id === pref.id && (pref.foil == null || x.foil === pref.foil) ? 0 : pref && pref.id && x.id === pref.id ? 1 : 2,
      PULL_ORDER[x.box.kind] ?? 9, pref && pref.foil ? (x.foil ? 0 : 1) : (x.foil ? 1 : 0), x.price ?? 0];
    return cands.sort((a, b) => { const p = score(a), q = score(b); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] - q[i]; return 0; });
  }
  // take up to n copies of a name into the deck; returns moves [{from, to, k, n}]
  function pullCopies(deck, key, n, pref, boxesOnly) {
    const moves = [];
    for (const x of pullOrder(deck, key, pref)) {
      if (boxesOnly && isDeck(x.box)) continue;
      if (n <= 0) break;
      const k = Math.min(n, x.n); moveCopy(x.box.id, x.k, deck.id, k); moves.push({ from: x.box.id, to: deck.id, k: x.k, n: k }); n -= k;
    }
    return moves;
  }
  // fill up to `want` copies: from the boxes first; another deck only for copies that aren't proxied (a proxied slot waits
  // for a copy in a box, so building one deck never makes another one short)
  function fillCopies(deck, key, want, pref) {
    if (want <= 0) return [];
    const moves = pullCopies(deck, key, want, pref, true);
    const got = moves.reduce((a, m) => a + m.n, 0), short = Math.max(0, listTotal(deck, key) - inDeckN(deck, key));
    const fromDecks = Math.min(want - got, Math.max(0, short - proxyN(deck, key)));
    if (fromDecks > 0) moves.push(...pullCopies(deck, key, fromDecks, pref));
    return moves;
  }
  // put one copy back where the sorter would send it (current box of that pile)
  function homeBox(id, foil) {
    const card = cardOf(id), d = card ? decide(card, foil).dest : 'junk';
    return coll.current[KIND[d]] || storeBoxes()[0].id;
  }
  function returnCopies(deck, key, n, to) { // n copies of a name out of the deck (cheapest normal copies first), to a box or home
    const moves = [];
    const l = inDeckOf(deck, key).map(([k, c]) => ({ k, c, ...keyParts(k), price: priceOf(keyParts(k).id) ?? 0 }));
    l.sort((a, b) => (a.foil - b.foil) || a.price - b.price);
    for (const x of l) { if (n <= 0) break; const k = Math.min(n, x.c), t = to || homeBox(x.id, x.foil); moveCopy(deck.id, x.k, t, k); moves.push({ from: deck.id, to: t, k: x.k, n: k }); n -= k; }
    return moves;
  }
  function deckHist(deck, label, moves, adds, list, pxBefore) {
    deck.hist = deck.hist || [];
    deck.hist.unshift({ t: Date.now(), label, moves, adds, list, px: pxBefore || Object.assign({}, deck.proxy || {}), pxo: Object.assign({}, deck.proxyOut || {}), bk: Object.assign({}, deck.backer || {}) });
    deck.hist = deck.hist.slice(0, 30);
  }
  const cardLine = (k, n) => `${nameOfId(keyParts(k).id)}${keyParts(k).foil ? ' ✦' : ''}${n > 1 ? ' ×' + n : ''}`;
  function movesSummary(moves) { // "Meta 1: Cleave ×2" one line per box the cards came from
    const by = new Map();
    for (const m of moves) { const b = boxById(m.from); if (!b) continue; const label = isDeck(b) ? `${b.name} (deck)` : b.name; if (!by.has(label)) by.set(label, []); by.get(label).push(cardLine(m.k, m.n)); }
    return [...by].map(([b, l]) => `${b}: ${l.join(', ')}`).join('\n');
  }
  const shortPull = moves => { const n = moves.reduce((a, m) => a + m.n, 0), b = [...new Set(moves.map(m => (boxById(m.from) || {}).name).filter(Boolean))]; return `Pulled ${n} from ${b.join(', ')}`; };
  const fromDecks = moves => [...new Set(moves.filter(m => isDeck(boxById(m.from))).map(m => boxById(m.from).name))];
  // entries: [{name, card, id, foil (null = no preference), n, side}]
  function addToDeck(deck, entries, mode, label) {
    const moves = [], adds = [], list = [], miss = []; let pulled = 0, added = 0;
    for (const e of entries) {
      if (!e.n) continue;
      const card = e.card || (e.id && cardOf(e.id)) || baseCard(e.name);
      const name = card ? card.n : e.name, key = normName(name), lk = key + (e.side ? '#side' : '');
      // Pull / New cards fill copies the list already asks for (main or sideboard) before the list grows, so a card you
      // bought for a proxied slot replaces the proxy instead of becoming an extra copy. List only always adds to the list.
      const open = mode === 'list' ? 0 : Math.max(0, listTotal(deck, key) - inDeckN(deck, key)), grow = Math.max(0, e.n - open);
      if (grow) { const L = deck.list[lk] || (deck.list[lk] = { name, n: 0, id: card ? card.i : null, side: !!e.side }); L.n += grow; list.push({ key: lk, d: grow }); }
      if (mode === 'pull') {
        const need = listTotal(deck, key) - inDeckN(deck, key), want = Math.min(Math.max(need, 0), e.n);
        const mv = want > 0 ? fillCopies(deck, key, want, { id: e.id || (e.card && e.card.i), foil: e.foil }) : [];
        const got = mv.reduce((a, m) => a + m.n, 0); moves.push(...mv); pulled += got;
        if (got < want) miss.push(`${name}${want - got > 1 ? ' ×' + (want - got) : ''}`);
      } else if (mode === 'new') {
        if (!card) { miss.push(name); continue; }
        const foil = card.f === 'f' ? true : card.f === 'n' ? false : !!e.foil, k = `${card.i}|${foil ? 'f' : 'n'}`;
        coll.items[deck.id][k] = (coll.items[deck.id][k] || 0) + e.n; adds.push({ k, n: e.n }); added += e.n;
      }
    }
    if (!list.length && !moves.length && !adds.length && !miss.length) return null;
    deckHist(deck, label, moves, adds, list);
    saveColl(true);
    const missTxt = miss.length ? (mode === 'new' ? 'Unknown: ' : "Not in your boxes or other decks: ") + miss.join(', ') : '';
    const fd = fromDecks(moves), fdTxt = fd.length ? `Taken from ${fd.join(', ')}, which ${fd.length === 1 ? 'is' : 'are'} now short` : '';
    const head = mode === 'pull' ? (pulled ? `Pulled ${pulled} card${pulled === 1 ? '' : 's'}. Get them from:` : '') : mode === 'new' ? `Added ${added} new card${added === 1 ? '' : 's'}` : `Added ${list.reduce((a, l) => a + l.d, 0)} to the list`;
    lastDeckMsg = [head, mode === 'pull' && pulled ? movesSummary(moves) : '', fdTxt, missTxt].filter(Boolean).join('\n') || 'Added to the list';
    toast([mode === 'pull' ? (pulled ? (moves.length <= 2 ? `Pulled ${movesSummary(moves).replace(/\n/g, ' · ')}` : shortPull(moves)) : '') : head, fdTxt, missTxt].filter(Boolean).join(' · ') || 'Added to the list', miss.length || fd.length ? 5000 : 3000);
    chime(miss.length && !pulled && !added && mode !== 'list' ? 'bad' : moves.some(m => boxById(m.from) && boxById(m.from).kind === 'top') ? 'top' : 'meta');
    return { moves, miss };
  }
  let lastDeckMsg = '', dkText = '', dkPasteText = ''; // text kept in the add box / paste box across redraws (unread lines)
  function undoDeck(deck) {
    const h = (deck.hist || []).shift(); if (!h) { toast('Nothing to undo in this deck'); return; }
    for (const m of (h.moves || []).slice().reverse()) if (coll.items[m.to] && coll.items[m.from]) moveCopy(m.to, m.k, m.from, Math.min(m.n, coll.items[m.to][m.k] || 0));
    for (const a of h.adds || []) { const it = coll.items[deck.id]; it[a.k] = (it[a.k] || 0) - a.n; if (it[a.k] <= 0) delete it[a.k]; }
    for (const l of h.list || []) { // was = the list entry before the change (null: it didn't exist); otherwise take the added amount off
      if ('was' in l) { if (l.was) deck.list[l.key] = Object.assign({}, l.was); else delete deck.list[l.key]; }
      else { const L = deck.list[l.key]; if (L) { L.n -= l.d; if (L.n <= 0) delete deck.list[l.key]; } }
    }
    for (const o of h.other || []) { const od = boxById(o.deck); if (!isDeck(od)) continue; if (o.was) od.list[o.key] = Object.assign({}, o.was); else delete od.list[o.key]; }
    if (h.px) deck.proxy = Object.assign({}, h.px);
    if (h.pxo) deck.proxyOut = Object.assign({}, h.pxo);
    if (h.bk) { if (Object.keys(h.bk).length) deck.backer = Object.assign({}, h.bk); else delete deck.backer; }
    for (const [id, bk] of Object.entries(h.bko || {})) { const x = boxById(id); if (!isDeck(x)) continue; if (Object.keys(bk).length) x.backer = Object.assign({}, bk); else delete x.backer; } // shared backers: the other deck's record
    lastDeckMsg = 'Undone: ' + h.label; saveColl(true); renderColl(); toast(lastDeckMsg);
  }
  // what's still to pull for the whole list, without moving anything: [{key, n, from: [{box, k, n}]}] + missing
  function pickPlan(deck) {
    const plan = [], miss = [], idx = nameIndex();
    const bases = [...new Set(Object.keys(deck.list).map(baseKey))];
    for (const key of bases) {
      let need = listTotal(deck, key) - inDeckN(deck, key); if (need <= 0) continue;
      const L = deck.list[key] || deck.list[key + '#side'], order = pullOrder(deck, key, { id: L.id });
      for (const x of order) { if (need <= 0 || isDeck(x.box)) continue; const k = Math.min(need, x.n); plan.push({ box: x.box, k: x.k, n: k }); need -= k; }
      let deckOk = Math.max(0, need - proxyN(deck, key)); // proxied copies aren't taken from other decks
      for (const x of order) { if (deckOk <= 0) break; if (!isDeck(x.box)) continue; const k = Math.min(deckOk, x.n); plan.push({ box: x.box, k: x.k, n: k }); need -= k; deckOk -= k; }
      if (need > 0) miss.push({ name: L.name, n: need, card: (L.id && cardOf(L.id)) || baseCard(L.name), proxied: Math.min(need, proxyN(deck, key)) });
    }
    return { plan, miss, idx };
  }
  function pullAll(deck) {
    const moves = [];
    for (const key of [...new Set(Object.keys(deck.list).map(baseKey))]) {
      const need = listTotal(deck, key) - inDeckN(deck, key), L = deck.list[key] || deck.list[key + '#side'];
      if (need > 0) moves.push(...fillCopies(deck, key, need, { id: L.id }));
    }
    if (!moves.length) { toast(proxyTotal(deck) ? 'Nothing to pull: the rest are proxied or missing' : 'Nothing to pull: the rest are missing'); chime('bad'); return; }
    deckHist(deck, 'Pull all', moves, [], []); saveColl(true);
    const fd = fromDecks(moves);
    lastDeckMsg = `Pulled ${moves.reduce((a, m) => a + m.n, 0)} cards. Get them from:\n${movesSummary(moves)}` + (fd.length ? `\nTaken from ${fd.join(', ')}, which ${fd.length === 1 ? 'is' : 'are'} now short` : '');
    toast(shortPull(moves), 4000); chime('meta'); showPick = false; renderColl();
  }
  function takeApart(deck, quiet) {
    const moves = [];
    for (const [k, n] of realItems(deck)) { const { id, foil } = keyParts(k), to = homeBox(id, foil); moveCopy(deck.id, k, to, n); moves.push({ from: deck.id, to, k, n }); } // backers stay with the proxies
    if (!moves.length) { if (!quiet) toast('The deck is already empty'); return moves; }
    deckHist(deck, 'Take apart', moves, [], []); saveColl(true);
    const by = new Map(); for (const m of moves) { const b = boxById(m.to); by.set(b.name, (by.get(b.name) || 0) + m.n); }
    lastDeckMsg = `Took ${deck.name} apart: ${moves.reduce((a, m) => a + m.n, 0)} cards back in their boxes (` + [...by].map(([b, n]) => `${n} → ${b}`).join(', ') + ').';
    if (!quiet) { lastDeckMsg += ' The list is kept.'; toast(lastDeckMsg, 5000); renderColl(); }
    return moves;
  }
  // Dissolve: the deck goes away. 'home' = every card into the box the sorter picks; 'scan' = the cards leave the
  // collection and become a sort session (Sort tab), as if you'd scanned them, so you can sort and Put away again.
  // Dissolve: the deck goes away.
  //  'home' = every card into the box the sorter picks; a put-back list (by box, printable) shows where each goes.
  //  'scan' = the cards leave the collection now; you rescan them with the scanner (its pile cue says where each goes),
  //           load that CSV on the Sort tab, and the rescan check there shows any card of the deck not scanned yet.
  function dissolve(deck, how) {
    const n = boxCopies(deck.id), at = coll.boxes.indexOf(deck), copy = JSON.parse(JSON.stringify(deck)), px = proxyTotal(deck);
    if (px) setTimeout(() => toast(`${deck.name} had ${px} prox${px === 1 ? 'y' : 'ies'}: take them out of the sleeves`, 6000), 5200);
    if (how === 'home') {
      const moves = takeApart(deck, true);
      coll.putaways.unshift({ t: Date.now(), label: `Dissolved ${deck.name}: ${n} cards back in their boxes`, type: 'dissolve', deck: copy, at, moves });
      coll.putaways = coll.putaways.slice(0, 20);
      coll.boxes = coll.boxes.filter(x => x.id !== deck.id); delete coll.items[deck.id];
      if (moves.length) {
        putBack = { deck: deck.name, t: Date.now(), moves: moves.map(m => ({ to: boxById(m.to).name, kind: boxById(m.to).kind, k: m.k, n: m.n })) }; store.set('putBack', putBack);
        toast(`Dissolved ${deck.name}: the put-back list shows which box each card goes in`, 5000);
      } else { coll.putaways[0].label = `Removed the list ${deck.name}`; toast(`Removed the list ${deck.name} (Undo brings it back)`, 4000); }
    } else {
      const items = Object.assign({}, coll.items[deck.id]), rid = 'r' + Date.now();
      coll.rescans = (coll.rescans || []).concat([{ id: rid, deck: deck.name, t: Date.now(), items }]);
      coll.putaways.unshift({ t: Date.now(), label: `Dissolved ${deck.name} to rescan (${n} cards)`, type: 'dissolve', deck: copy, at, items, rescan: rid });
      coll.putaways = coll.putaways.slice(0, 20);
      coll.boxes = coll.boxes.filter(x => x.id !== deck.id); delete coll.items[deck.id];
      toast(`Dissolved ${deck.name}: scan its ${n} cards with the scanner, then load the CSV on the Sort tab. It checks every card got scanned.`, 7000);
    }
    openDeck = null; store.set('openDeck', null); dissolveAsk = false; saveColl(true); render(); renderColl();
    if (how === 'scan' && n) showTab('sort');
  }

  /* ---- put-back list after dissolving a deck into its boxes ---- */
  let putBack = store.get('putBack', null);
  function putBackHtml(pb) {
    const by = new Map(); for (const m of pb.moves) { if (!by.has(m.to)) by.set(m.to, { kind: m.kind, l: [] }); by.get(m.to).l.push(m); }
    const sortL = l => l.sort((x, y) => { const a = cardOf(keyParts(x.k).id), b = cardOf(keyParts(y.k).id); return (setIdx(a) - setIdx(b)) || (num(a) - num(b)) || x.k.localeCompare(y.k); });
    return [...by].map(([bn, g]) => `<div class="pbox k-${g.kind}"><h5>${esc(bn)} <span class="mute">· ${g.l.reduce((a, m) => a + m.n, 0)}</span></h5><ul>${sortL(g.l).map(m => { const { id, foil } = keyParts(m.k), c = cardOf(id); return `<li><span class="pc">${esc(c ? c.c.split('/')[0] : id)}</span> ${esc(nameOfId(id))}${foil ? ' <span class="foil">✦ foil</span>' : ''}${m.n > 1 ? ` <b>×${m.n}</b>` : ''}</li>`; }).join('')}</ul></div>`).join('');
  }
  function renderPutBack() {
    const el = $('#putBackBox'); if (!el) return;
    if (!putBack || !putBack.moves.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="pick pb"><div class="drow"><b>Put back: ${esc(putBack.deck)}</b><span class="mute">${putBack.moves.reduce((a, m) => a + m.n, 0)} cards, by box, in card-number order.</span><button id="pbPrint">Print</button><button id="pbDone">Done</button></div>${putBackHtml(putBack)}</div>`;
  }
  $('#putBackBox').addEventListener('click', e => {
    if (e.target.id === 'pbDone') { putBack = null; store.set('putBack', null); renderPutBack(); }
    if (e.target.id === 'pbPrint') {
      const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups for this page to print'); return; }
      w.document.write(`<!DOCTYPE html><title>Put back ${esc(putBack.deck)}</title><style>body{font:13px/1.45 -apple-system,system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 12px}h5{font-size:14px;margin:14px 0 4px;border-bottom:1px solid #999;padding-bottom:2px}.mute{color:#666;font-weight:400}ul{margin:0;padding:0;list-style:none;columns:2;column-gap:24px}li{padding:2px 0 2px 20px;position:relative;break-inside:avoid}li::before{content:"";position:absolute;left:0;top:5px;width:10px;height:10px;border:1.5px solid #333;border-radius:2px}.pc{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:#444}.foil{color:#8a5a00}</style><h1>Put back: ${esc(putBack.deck)}</h1>${putBackHtml(putBack)}`);
      w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
    }
  });

  /* ---- rescan check (Sort tab): the session against the cards of decks dissolved to rescan ----
     Matches by printing first, then by card name (a different printing scanned), so the counts add up even when the
     scanner reads an alt art or the foil switch was set differently. Several pending rescans share the session. */
  function rescanStatus() {
    const pend = coll.rescans || []; if (!pend.length) return [];
    const pool = new Map(); // ID -> {n, f} left in the session
    for (const e of input) { const id = String(e.id).toUpperCase(); const p = pool.get(id) || { n: 0, f: 0 }; p.n += e.normal; p.f += e.foil; pool.set(id, p); }
    const out = [];
    for (const r of pend) {
      let want = 0, got = 0; const miss = [], other = [], foilDiff = [];
      const need = new Map(); for (const [k, c] of Object.entries(r.items)) { const { id, foil } = keyParts(k), u = id.toUpperCase(); const x = need.get(u) || { id, n: 0, f: 0 }; if (foil) x.f += c; else x.n += c; need.set(u, x); want += c; }
      for (const [u, x] of need) { // same printing: foil and normal both count, a foil-switch difference is noted
        const p = pool.get(u); if (!p) continue;
        for (const [a, b] of [['n', 'n'], ['f', 'f'], ['n', 'f'], ['f', 'n']]) { const k = Math.min(x[a], p[b]); if (!k) continue; x[a] -= k; p[b] -= k; got += k; if (a !== b) foilDiff.push({ id: x.id, n: k, want: a === 'f' }); }
      }
      for (const [u, x] of need) { // a different printing of the same card
        let left = x.n + x.f; if (!left) continue;
        const nm = normName(nameOfId(x.id));
        for (const [pid, p] of pool) { if (left <= 0) break; if (normName(nameOfId(pid)) !== nm || !(p.n + p.f)) continue; const k = Math.min(left, p.n + p.f); const kn = Math.min(k, p.n); p.n -= kn; p.f -= k - kn; left -= k; got += k; other.push({ id: x.id, as: pid, n: k }); }
        if (left > 0) { const f = Math.min(x.f, left); miss.push({ id: x.id, n: left - f, f }); }
      }
      out.push({ r, want, got, miss: miss.filter(m => m.n || m.f), other, foilDiff });
    }
    const extra = [...pool.values()].reduce((a, p) => a + p.n + p.f, 0);
    out.forEach(o => { o.extra = extra; });
    return out;
  }
  function renderRescan() {
    const el = $('#rescanBox'); if (!el) return;
    const st = rescanStatus(); if (!st.length) { el.innerHTML = ''; return; }
    el.innerHTML = st.map(o => {
      const done = o.got >= o.want, missN = o.miss.reduce((a, m) => a + m.n + m.f, 0);
      return `<div class="rescan ${done ? 'ok' : ''}" data-rid="${o.r.id}"><div class="drow"><b>Rescan check · ${esc(o.r.deck)}</b><span class="rbar"><i style="width:${Math.round(100 * o.got / Math.max(1, o.want))}%"></i></span><b>${o.got} of ${o.want} scanned</b>
        ${!input.length ? '<span class="mute">Scan the cards with the scanner, then Load its CSV above.</span>' : done ? '<span class="okt">✓ Every card from the deck is here. Put away when you\'re done.</span>' : ''}
        <span class="grow"></span>${missN ? '<button data-rs="addall" title="Add the cards that weren\'t scanned to this session (only if you have them)">Add missing to session</button>' : ''}<button data-rs="restore" title="Cancel: the deck goes back into your collection as it was">Put the deck back</button><button data-rs="drop" title="Stop checking this deck">Stop checking</button></div>
        ${missN && input.length ? `<div class="rsl"><span class="st miss">Not scanned ${missN}</span> ${o.miss.map(m => `<span class="rsc">${esc(nameOfId(m.id))} <small>${esc((cardOf(m.id) || {}).c ? cardOf(m.id).c.split('/')[0] : m.id)}${m.f ? ` ✦${m.f > 1 || m.n ? '×' + m.f : ''}` : ''}${m.n > 1 || (m.n && m.f) ? ` ×${m.n}` : ''}</small><button data-rs="add1" data-id="${esc(m.id)}" data-f="${m.f && !m.n ? 1 : 0}" title="Add one to the session">+</button></span>`).join('')}</div>` : ''}
        ${o.other.length ? `<div class="rsl mute">Scanned as another printing: ${o.other.map(x => `${esc(nameOfId(x.id))} (${esc(x.id)} → ${esc(x.as)}${x.n > 1 ? ' ×' + x.n : ''})`).join(', ')}</div>` : ''}
        ${o.foilDiff.length ? `<div class="rsl mute">Foil switch differs from the deck: ${o.foilDiff.map(x => `${esc(nameOfId(x.id))} (deck had ${x.want ? 'foil' : 'normal'}${x.n > 1 ? ' ×' + x.n : ''})`).join(', ')}</div>` : ''}
        ${o.extra && input.length ? `<div class="rsl mute">${o.extra} other card${o.extra === 1 ? ' in this session isn\'t' : 's in this session aren\'t'} from ${st.length > 1 ? 'these decks' : 'the deck'} (that's fine if you scanned more).</div>` : ''}</div>`;
    }).join('');
  }
  $('#rescanBox').addEventListener('click', e => {
    const b = e.target.closest('[data-rs]'); if (!b) return;
    const rid = b.closest('[data-rid]').dataset.rid, r = (coll.rescans || []).find(x => x.id === rid); if (!r) return;
    const o = rescanStatus().find(x => x.r.id === rid);
    const addIn = l => { input = merge(input, l); if (!files.some(f => f.name === 'Added by the rescan check')) files = files.concat([{ name: 'Added by the rescan check', copies: 0 }]); const f = files.find(f => f.name === 'Added by the rescan check'); f.copies += l.reduce((a, x) => a + x.normal + x.foil, 0); saveList(); build(); render(); };
    if (b.dataset.rs === 'add1') { const id = b.dataset.id; addIn([{ id, name: nameOfId(id), normal: b.dataset.f === '1' ? 0 : 1, foil: b.dataset.f === '1' ? 1 : 0 }]); toast(`Added ${nameOfId(id)}`); }
    else if (b.dataset.rs === 'addall') { if (!o) return; addIn(o.miss.map(m => ({ id: m.id, name: nameOfId(m.id), normal: m.n, foil: m.f }))); toast(`Added ${o.miss.reduce((a, m) => a + m.n + m.f, 0)} cards to the session`); }
    else if (b.dataset.rs === 'drop') { if (!window.confirm(`Stop checking ${r.deck}? The deck stays out of your collection; cards you don't scan won't be in it.`)) return; coll.rescans = coll.rescans.filter(x => x.id !== rid); saveColl(true); render(); }
    else if (b.dataset.rs === 'restore') {
      const i = coll.putaways.findIndex(x => x.rescan === rid), e2 = coll.putaways[i];
      if (!e2) { toast("Can't find that deck any more"); return; }
      if (!window.confirm(`Put ${r.deck} back in your collection as it was? (Cards you already scanned stay in this session: remove them or clear the session.)`)) return;
      if (!boxById(e2.deck.id)) coll.boxes.splice(Math.min(e2.at >= 0 ? e2.at : coll.boxes.length, coll.boxes.length), 0, e2.deck);
      coll.items[e2.deck.id] = Object.assign({}, e2.items); coll.rescans = coll.rescans.filter(x => x.id !== rid); coll.putaways.splice(i, 1);
      saveColl(true); render(); renderColl(); toast(`${r.deck} is back in your collection`);
    }
  });

  /* ---- reading deck lists ---- */
  // "3 Cleave", "3x Cleave", "Cleave x3", "3 Cleave (OGN) 4", "3 OGN-004", "OGN-004"; a "Sideboard" header puts what
  // follows in the sideboard, any other header ("Runes:", "Main Deck") switches back; comments skipped
  function idFromText(t) {
    const m = t.match(/\b([A-Z]{3})-((?:R|SP|T)?\d{1,3}[a-c]?(?:-STAR)?)\b/i) || t.match(/\(([A-Z]{3})\)\s*#?((?:R|SP|T)?\d{1,3}[a-c]?)\b/i);
    if (!m) return null;
    const set = m[1].toUpperCase(), p = m[2].match(/^(R|SP|T)?(\d+)([a-c]?)(-STAR)?$/i); if (!p) return null;
    const pre = (p[1] || '').toUpperCase(), suf = p[3] || '', star = p[4] ? '-STAR' : '';
    for (const w of [3, 2, 1, 0]) { const c = cardOf(`${set}-${pre}${w ? p[2].padStart(w, '0') : p[2]}${suf}${star}`); if (c) return c; }
    return null;
  }
  function parseDeckText(text, startSide) {
    const out = [], bad = []; let side = !!startSide, champNext = false, champ = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.replace(/\t/g, ' ').trim();
      if (!line || /^(\/\/|#)/.test(line)) continue;
      if (/^side\s*-?\s*(board|deck)\b/i.test(line) && !/^\d/.test(line)) { side = true; continue; }
      if (/:\s*(\(\d+\))?$/.test(line) || /^(main\s*deck|deck|legend|champion|chosen champion|runes?|battlefields?)\s*(\(\d+\))?$/i.test(line)) {
        side = false; champNext = /^(chosen\s+)?champion\b/i.test(line); continue; // the card under "Champion:" is the chosen champion
      }
      let n = 1, rest = line, counted = false, m;
      if ((m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/i))) { n = +m[1]; rest = m[2]; counted = true; }
      else if ((m = line.match(/^(.+?)\s+[x×](\d+)$/i))) { rest = m[1]; n = +m[2]; counted = true; }
      let card = idFromText(rest); const byIdHit = !!card;
      if (!card) { const nm = rest.replace(/\s*\([^)]*\)\s*\S*$/, '').replace(/\s+[A-Z]{3}-[A-Z]{0,2}\d+\S*$/i, ''); if (byName.get(normName(nm))) card = baseCard(nm);
        else { // signature spells: lists say "Icathian Rain", the card is "Icathian Rain - Kai'Sa"
          const q = normName(nm) + ' ', m = q.length > 4 ? [...byName.keys()].filter(k => k.startsWith(q)) : [];
          if (m.length === 1) card = baseCard(byName.get(m[0])[0].n);
        } }
      if (card) { out.push({ card, name: card.n, id: byIdHit ? card.i : null, foil: null, n, side }); if (champNext && !champ && !side) champ = normName(card.n); champNext = false; }
      else if (counted || /\d/.test(rest)) bad.push(line);
    }
    return { out, bad, champ };
  }

  /* ---- deck tiles and the open deck ---- */
  function deckStats(deck, idx) {
    let want = 0, have = 0, pull = 0, miss = 0, bare = 0, prox = 0, gap = 0;
    for (const key of [...new Set(Object.keys(deck.list).map(baseKey))]) {
      const tot = listTotal(deck, key), inD = inDeckN(deck, key), short = Math.max(0, tot - inD), px = Math.min(short, proxyN(deck, key));
      const all = (idx.get(key) || []).filter(x => x.box.id !== deck.id);
      const inBoxes = all.filter(x => !isDeck(x.box)).reduce((a, x) => a + x.n, 0), inDecks = all.filter(x => isDeck(x.box)).reduce((a, x) => a + x.n, 0);
      const fromBox = Math.min(short, inBoxes), fromDeck = Math.min(Math.max(0, short - fromBox - px), inDecks);
      const missK = short - fromBox - fromDeck;
      want += tot; have += Math.min(inD, tot); pull += fromBox + fromDeck; miss += missK; bare += Math.max(0, missK - px);
      prox += px; gap += Math.max(0, short - px); // gap: slots with neither a real card nor a proxy
    }
    const bk = backerN(deck);
    return { want, have, pull, miss, bare, prox, gap, out: proxyOutTotal(deck), cards: boxCopies(deck.id) - bk, bk, bkNeed: Math.max(0, proxyTotal(deck) - bk), bkSpare: Math.max(0, bk - proxyTotal(deck)) };
  }
  /* ---- Proxy backers (see backerOf above) ----
     Pull backers takes them from the bulk boxes (the domain boxes, or Junk when sorting by play rate): normal commons and uncommons worth $0.10 or less, no battlefields,
     runes or tokens, never a card on any deck list; banned ones first, then cards no other deck uses, whole stacks first.
     When real cards replace proxies, the deck has spare backers: you take out the proxy and the backer behind it and
     tap → Junk on that backer (any of them; there's no one-to-one match). */
  const BACKER_MAX = 0.10;
  const DOM_COL = { Fury: '#e5534b', Calm: '#3fb950', Mind: '#4c9aff', Body: '#f0883e', Chaos: '#a371f7', Order: '#e3b341', Colorless: '#8b949e' };
  function backerPlan(d) {
    let need = proxyTotal(d) - backerN(d); if (need <= 0) return { plan: [], short: 0 };
    const listed = new Set(), owner = new Map();
    for (const x of deckBoxes()) { for (const lk of Object.keys(x.list || {})) listed.add(baseKey(lk)); for (const k of Object.keys(x.backer || {})) if (!owner.has(k) || x.id === d.id) owner.set(k, x.id); }
    const pool = [];
    for (const b of coll.boxes) {
      if (b.kind !== 'junk' && !DOM_DESTS.includes(b.kind)) continue;
      for (const [k, n] of Object.entries(coll.items[b.id] || {})) {
        const { id, foil } = keyParts(k), card = cardOf(id), p = priceOf(id);
        if (n <= 0 || foil || !card || card.t === 'B' || card.k === 'L' || /-[RT]\d/i.test(id) || !/^(Common|Uncommon)$/.test(card.r) || p == null || p > BACKER_MAX || listed.has(normName(card.n))) continue;
        pool.push({ box: b, k, id, n, card, banned: bannedSet.has(normName(card.n)), played: playInfo(card).played ? 1 : 0, own: owner.get(k) === d.id ? 0 : owner.has(k) ? 2 : 1 });
      }
    }
    pool.sort((x, y) => (x.own - y.own) || (y.banned - x.banned) || (x.played - y.played) || (y.n - x.n) || (setIdx(x.card) - setIdx(y.card)) || (num(x.card) - num(y.card)));
    const plan = [];
    for (const p of pool) { if (need <= 0) break; const n = Math.min(need, p.n); plan.push(Object.assign({}, p, { n })); need -= n; }
    return { plan, short: need };
  }
  function pullBackers(d) {
    const { plan } = backerPlan(d); if (!plan.length) return;
    const before = Object.assign({}, d.backer || {}), moves = [];
    d.backer = d.backer || {};
    for (const p of plan) { moveCopy(p.box.id, p.k, d.id, p.n); d.backer[p.k] = (d.backer[p.k] || 0) + p.n; moves.push({ from: p.box.id, to: d.id, k: p.k, n: p.n }); }
    const n = moves.reduce((a, m) => a + m.n, 0);
    deckHist(d, `Pulled ${n} backers`, moves, [], []); d.hist[0].bk = before;
    lastDeckMsg = `${n} backers are in ${d.name} now, one behind each proxy.`; saveColl(true); renderColl(); toast(lastDeckMsg); chime('junk');
  }
  function backerHome(d, k) { // one backer out of the deck, back to its box (with shared backers: any card of the group)
    const holder = backerOf(d, k) ? d : shareOf(d).find(x => backerOf(x, k)); if (!holder) return;
    const before = Object.assign({}, d.backer || {}), hb = Object.assign({}, holder.backer || {}), { id } = keyParts(k), to = homeBox(id, false);
    const moves = [{ from: holder.id, to, k, n: 1 }];
    moveCopy(holder.id, k, to, 1); holder.backer[k]--; if (holder.backer[k] <= 0) delete holder.backer[k];
    if (holder !== d) { // the copy came out of this deck, so one of this deck's backers is recorded under the other deck now
      const j = Object.entries(d.backer || {}).sort((a, b) => b[1] - a[1])[0];
      if (j) { moveCopy(d.id, j[0], holder.id, 1); d.backer[j[0]]--; if (d.backer[j[0]] <= 0) delete d.backer[j[0]]; holder.backer = holder.backer || {}; holder.backer[j[0]] = (holder.backer[j[0]] || 0) + 1; moves.push({ from: d.id, to: holder.id, k: j[0], n: 1 }); }
    }
    for (const x of [d, holder]) if (x.backer && !Object.keys(x.backer).length) delete x.backer;
    deckHist(d, `Backer back: ${nameOfId(id)}`, moves, [], []); d.hist[0].bk = before; if (holder !== d) d.hist[0].bko = { [holder.id]: hb };
    lastDeckMsg = `${nameOfId(id)} → ${(boxById(to) || {}).name}`; saveColl(true); renderColl(); toast(lastDeckMsg);
  }
  const domTag = c => { const dm = (c && c.d) || 'Colorless'; return `<span class="dom" style="--d:${DOM_COL[dm] || DOM_COL.Colorless}">${esc(dm)}</span>`; };
  const bkCard = (c, id, n, sub, btn) => `<div class="bk">${c && c.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(c))}" data-big="${esc(imgUrl(c))}">` : '<span class="noimg"></span>'}<div class="bkt"><b>${esc(c ? c.n : id)}</b> <span class="qn">×${n}</span><br><span class="pc">${esc(c ? c.c.split('/')[0] : id)}</span> · ${domTag(c)}${sub ? `<br><span class="mute">${sub}</span>` : ''}</div>${btn || ''}</div>`;
  function backerPanel(d, s) {
    const { plan, short } = backerPlan(d), pullN = plan.reduce((a, p) => a + p.n, 0), px = proxyTotal(d);
    let h = `<div class="pick bkl"><div class="drow"><b>Backers</b><span class="mute">A bulk card behind each proxy in its sleeve: ${s.bk} backer${s.bk === 1 ? '' : 's'} for ${px} prox${px === 1 ? 'y' : 'ies'}. They count as part of this deck's box, not as deck cards.</span>${pullN ? '<button id="bkPrint">Print</button>' : ''}</div>`;
    if (pullN) h += `<h4>Pull ${pullN} from ${domMode() ? 'your bulk boxes' : 'Junk'}</h4><div class="bkg">${plan.map(p => bkCard(p.card, p.id, p.n, `${esc(p.box.name)}${p.banned ? ' · banned' : ''}`)).join('')}</div><div class="drow"><button id="bkPull" class="primary">I pulled them (${pullN})</button></div>`;
    if (short > 0) h += `<p class="bkshort">Not enough bulk in your ${domMode() ? 'domain' : 'Junk'} boxes for ${short} more.</p>`;
    if (s.bkSpare) h += `<p class="bkspare"><b>${s.bkSpare} spare backer${s.bkSpare === 1 ? '' : 's'}:</b> real cards replaced proxies. Tap <b>→ box</b> on the backer${s.bkSpare === 1 ? '' : 's'} you took out.</p>`;
    const grp = shareOf(d), shared = grp.length > 1, others = deckBoxes().filter(x => x !== d && (proxyTotal(x) || backerN(x) || shareOf(x).length > 1));
    if (others.length) h += `<div class="bkshare"><span class="mute">Share backers with</span>${others.map(x => `<button class="bkShareT" data-deck2="${x.id}" aria-pressed="${grp.includes(x)}" title="${grp.includes(x) ? 'Give ' + esc(x.name) + ' its own backers again' : 'Backers can be in either deck'}">${esc(x.name)}</button>`).join('')}</div>`;
    const pile = {}; for (const x of grp) for (const [k, n] of Object.entries(x.backer || {})) pile[k] = (pile[k] || 0) + n;
    const pileN = Object.values(pile).reduce((a, n) => a + n, 0);
    if (shared && pileN) h += `<h4>Shared backers: ${esc(grp.map(x => x.name).join(' / '))} <span class="mute">· ${pileN} in all, ${s.bk} in this deck · any of them can be in any of these decks</span></h4><div class="bkg sm">${Object.entries(pile).sort((a, b) => b[1] - a[1]).map(([k, n]) => {
      const id = keyParts(k).id, to = boxById(homeBox(id, false)); return bkCard(cardOf(id), id, n, '', `<button class="bkHome" data-bk="${esc(k)}" title="You took this one out of ${esc(d.name)}: one copy back to ${esc(to ? to.name : 'its box')}">→ ${esc(to ? to.name : 'box')}</button>`); }).join('')}</div>`;
    else if (s.bk) h += `<h4>In this deck</h4><div class="bkg sm">${Object.entries(d.backer).sort((a, b) => b[1] - a[1]).map(([k, n]) => { const id = keyParts(k).id, to = boxById(homeBox(id, false)); return bkCard(cardOf(id), id, n, '', `<button class="bkHome" data-bk="${esc(k)}" title="One copy back to ${esc(to ? to.name : 'its box')}">→ ${esc(to ? to.name : 'box')}</button>`); }).join('')}</div>`;
    return h + '</div>';
  }
  function backerPrint(d) {
    const { plan } = backerPlan(d);
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups for this page to print'); return; }
    w.document.write(`<!DOCTYPE html><title>Backers: ${esc(d.name)}</title><style>body{font:13px/1.45 Verdana,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 12px}.mute{color:#666}ul{margin:0;padding:0;list-style:none;columns:2;column-gap:24px}li{padding:2px 0 2px 20px;position:relative;break-inside:avoid}li::before{content:"";position:absolute;left:0;top:5px;width:10px;height:10px;border:1.5px solid #333;border-radius:2px}.sw{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pc{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:#444}</style><h1>Backers for ${esc(d.name)}</h1><ul>`
      + plan.map(p => `<li><span class="sw" style="background:${DOM_COL[p.card.d] || '#999'}"></span><span class="pc">${esc(p.card.c.split('/')[0])}</span> ${esc(p.card.n)}${p.n > 1 ? ` <b>×${p.n}</b>` : ''} <span class="mute">${esc(p.card.d || '')} · ${esc(p.box.name)}</span></li>`).join('') + '</ul>');
    w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
  }

  function renderDecks() {
    const el = $('#decks'); if (!el) return;
    const idx = nameIndex();
    const allPx = deckBoxes().reduce((a, d) => a + proxyTotal(d), 0);
    el.innerHTML = `<div class="dhead"><h3>Decks</h3><button id="newDeck">+ New deck</button>${allPx ? `<button id="proxyAll" aria-pressed="${showProxyAll}" title="Every proxy in every deck: what to buy">Proxy list (${allPx})</button>` : ''}</div>${showProxyAll && allPx ? proxyAllHtml() : ''}<div class="dlist">` +
      (deckBoxes().length ? deckBoxes().map(d => { const s = deckStats(d, idx);
        return `<button class="box k-deck${openDeck === d.id ? ' sel' : ''}" data-deck="${d.id}"><b>${esc(d.name)}</b><span>${s.cards} card${s.cards === 1 ? '' : 's'}${s.want ? ` · list ${s.have}/${s.want}` : ''} · ${money(boxValue(d.id)) || '$0.00'}</span>${s.pull ? `<span class="dp">${s.pull} to pull</span>` : ''}${s.bare ? `<span class="dm">${s.bare} missing</span>` : ''}${s.prox ? `<span class="dx">${s.prox} prox${s.prox === 1 ? 'y' : 'ies'}</span>` : ''}${s.out ? `<span class="dm">${s.out} prox${s.out === 1 ? 'y' : 'ies'} to take out</span>` : ''}${s.bkNeed ? `<span class="dp">${s.bkNeed} backer${s.bkNeed === 1 ? '' : 's'} to pull</span>` : ''}${s.bkSpare ? `<span class="dm">${s.bkSpare} backer${s.bkSpare === 1 ? '' : 's'} to put back</span>` : ''}</button>`; }).join('')
        : '<p class="none">No decks yet. A deck holds real cards: adding one pulls it out of its box, so <b>Where is…</b> shows the deck.</p>') + '</div>';
    renderDeckView(idx);
  }
  // the pick list: what's left to pull, one section per box, in card-number order (for walking the boxes)
  function pickHtml(deck) {
    const { plan, miss } = pickPlan(deck);
    if (!plan.length && !miss.length) return '<p class="none">Nothing left to pull: the deck matches its list.</p>';
    const by = new Map();
    for (const p of plan) { if (!by.has(p.box.id)) by.set(p.box.id, []); by.get(p.box.id).push(p); }
    const boxes = [...by.keys()].map(boxById).sort((a, b) => (isDeck(a) - isDeck(b)) || (PULL_ORDER[a.kind] - PULL_ORDER[b.kind]) || a.name.localeCompare(b.name, 'en', { numeric: true }));
    const line = p => { const { id, foil } = keyParts(p.k), c = cardOf(id); return `<li><span class="pc">${esc(c ? c.c.split('/')[0] : id)}</span> ${esc(nameOfId(id))}${foil ? ' <span class="foil">✦ foil</span>' : ''}${p.n > 1 ? ` <b>×${p.n}</b>` : ''}</li>`; };
    const sortP = l => l.sort((x, y) => { const a = cardOf(keyParts(x.k).id), b = cardOf(keyParts(y.k).id); return (setIdx(a) - setIdx(b)) || (num(a) - num(b)) || x.k.localeCompare(y.k); });
    return boxes.map(b => `<div class="pbox k-${b.kind}"><h5>${esc(b.name)}${isDeck(b) ? ' <span class="mute">(another deck: it will be short)</span>' : ''} <span class="mute">· ${by.get(b.id).reduce((a, p) => a + p.n, 0)}</span></h5><ul>${sortP(by.get(b.id)).map(line).join('')}</ul></div>`).join('')
      + (miss.length ? `<div class="pbox miss"><h5>Not in your collection <span class="mute">· ${miss.reduce((a, m) => a + m.n, 0)}</span></h5><ul>${miss.map(m => `<li><span class="pc">${esc(m.card ? m.card.c.split('/')[0] : '')}</span> ${esc(m.name)}${m.n > 1 ? ` <b>×${m.n}</b>` : ''}</li>`).join('')}</ul></div>` : '');
  }
  // what you'd have to get: cards you don't own at all, and cards you only have in other decks; cheapest printing priced.
  // Sideboard: the deck fills its main deck first, so missing copies come off the sideboard first.
  function missRows(deck) {
    const { plan, miss } = pickPlan(deck);
    const inDecks = new Map(); for (const p of plan) if (isDeck(p.box)) { const nm = nameOfId(keyParts(p.k).id); const x = inDecks.get(nm) || { n: 0, decks: new Set() }; x.n += p.n; x.decks.add(p.box.name); inDecks.set(nm, x); }
    const missN = new Map(miss.map(m => [normName(m.name), m.n]));
    const sideOf = name => ((deck.list[normName(name) + '#side'] || {}).n || 0);
    const row = (name, n, extra, side) => {
      const ch = cheapestOf(name), c = ch ? ch.c : baseCard(name), others = printingsOf(name).filter(x => !ch || x.i !== ch.c.i);
      return { name, n, side, c, p: ch ? ch.p : null, tot: ch ? ch.p * n : null, others, extra };
    };
    const A = miss.map(m => Object.assign(row(m.name, m.n, null, Math.min(sideOf(m.name), m.n)), { px: m.proxied || 0 })).sort((a, b) => (b.tot ?? 0) - (a.tot ?? 0));
    const B = [...inDecks].map(([nm, x]) => { const sm = Math.min(sideOf(nm), missN.get(normName(nm)) || 0); return row(nm, x.n, [...x.decks].join(', '), Math.min(sideOf(nm) - sm, x.n)); }).sort((a, b) => (b.tot ?? 0) - (a.tot ?? 0));
    return { A, B };
  }
  // TCGplayer Mass Entry: "2 Ezreal, Prodigy [SFD]"; names use a comma, alt arts end in "(Alternate Art)". Special
  // printings whose TCGplayer names aren't known (SP, signed, overnumbered) are skipped for the cheapest plain/alt-art one.
  const plainPrint = c => { const m = c.i.match(/^([A-Z]{3})-(\d{3})(a?)$/); if (!m) return false; const st = DATA.sets.find(x => x.id === m[1]); return !st || +m[2] <= st.max; };
  const tcgName = c => c.n.replace(/ - /, ', ') + (/\d{3}a$/.test(c.i) ? ' (Alternate Art)' : '');
  function tcgPick(name) {
    let best = null; for (const c of printingsOf(name)) { if (!plainPrint(c) && !/-R\d\d$/.test(c.i)) continue; const p = priceOf(c.i); if (p == null) continue; if (!best || p < best.p) best = { c, p }; }
    return best ? best.c : (printingsOf(name).find(plainPrint) || baseCard(name));
  }
  // which rows go into the TCGplayer copy: per section (A = don't own, B = only in other decks) and card, the main-deck
  // copies (m) and the sideboard copies (s) separately. Not owned starts ticked, other-deck cards start unticked.
  let missSel = { deck: null, map: new Map() };
  function selOf(deck, sect, key) {
    if (missSel.deck !== deck.id) missSel = { deck: deck.id, map: new Map() };
    const k = sect + '|' + key; if (!missSel.map.has(k)) missSel.map.set(k, { m: sect === 'A', s: sect === 'A' });
    return missSel.map.get(k);
  }
  function selCount(deck, sect, r) { const o = selOf(deck, sect, normName(r.name)); return (o.m ? r.n - r.side : 0) + (o.s ? r.side : 0); }
  function tcgText(deck, withDecks) { // withDecks: true = everything, false = cards you don't own, undefined = the ticked rows
    const { A, B } = missRows(deck), lines = new Map();
    const add = (r, n) => { if (n <= 0) return; const c = tcgPick(r.name); if (!c) return; const k = `${tcgName(c)} [${c.s}]`; lines.set(k, (lines.get(k) || 0) + n); };
    for (const r of A) add(r, withDecks === undefined ? selCount(deck, 'A', r) : r.n);
    for (const r of B) add(r, withDecks === undefined ? selCount(deck, 'B', r) : withDecks ? r.n : 0);
    return [...lines].map(([k, n]) => `${n} ${k}`).join('\n');
  }
  function selTotals(deck) {
    const { A, B } = missRows(deck); let n = 0, t = 0;
    for (const [sect, l] of [['A', A], ['B', B]]) for (const r of l) { const k = selCount(deck, sect, r); n += k; if (r.p != null) t += r.p * k; }
    return { n, t };
  }
  function refreshTcg(deck) { const ta = $('#tcgText'); if (!ta) return; ta.value = tcgText(deck); const st = selTotals(deck); $('#tcgSel').textContent = `Selected: ${st.n} card${st.n === 1 ? '' : 's'} · ${money(st.t) || '$0.00'}`; $('#tcgCopy').disabled = !st.n; }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) {} ta.remove(); return ok; }
  }
  function missHtml(deck, forPrint) {
    const { A, B } = missRows(deck);
    if (!A.length && !B.length) return '<p class="none">Nothing missing: you own every card on the list (outside your other decks too).</p>';
    const sum = l => l.reduce((a, r) => a + (r.tot || 0), 0), cnt = l => l.reduce((a, r) => a + r.n, 0);
    const sb = r => r.side ? (r.side >= r.n ? ' <span class="sbtag">Sideboard</span>' : ` <span class="sbtag">${r.side} sideboard</span>`) : '';
    const ck = (sect, r) => { if (forPrint) return ''; const key = normName(r.name), o = selOf(deck, sect, key), mn = r.n - r.side;
      const box = (part, n, label, on) => `<label class="by ${part === 's' ? 'bys' : ''}" title="Include ${n} ${label} cop${n === 1 ? 'y' : 'ies'} in the TCGplayer copy"><input type="checkbox" data-ms="${sect}|${esc(key)}|${part}" ${on ? 'checked' : ''}>${n} ${label}</label>`;
      return `<td class="cp">${mn ? box('m', mn, 'main', o.m) : '<span class="by nil"></span>'}${r.side ? box('s', r.side, 'sideboard', o.s) : ''}</td>`; };
    const tr = (r, sect) => `<tr>${forPrint ? `<td class="q">${r.n}×${r.side ? ` <small>(${r.side >= r.n ? 'sideboard' : r.side + ' sideboard'})</small>` : ''}</td>` : ck(sect, r)}<td class="nm"><b>${esc(r.name)}</b>${r.extra ? ` <small>in ${esc(r.extra)}</small>` : ''}${r.px ? ` <span class="pxtag">${r.px >= r.n ? 'proxied' : r.px + ' proxied'}</span>` : ''}</td>
      <td class="cd">${r.c ? `<span class="pc">${esc(r.c.c.split('/')[0])}</span> ${esc(setNameOf2(r.c))} · ${esc(r.c.r)}${r.c.f === 'f' ? ' · foil' : ''}` : ''}</td>
      <td class="pr">${r.p != null ? money(r.p) : '—'}</td><td class="pr"><b>${r.tot != null ? money(r.tot) : '—'}</b></td>
      <td class="oth" title="${esc(r.others.map(o => `${o.c.split('/')[0]} ${setNameOf2(o)} ${o.r}${priceOf(o.i) != null ? ' ' + money(priceOf(o.i)) : ''}`).join('\n'))}">${r.others.slice(0, 3).map(o => `${esc(o.c.split('/')[0])}${priceOf(o.i) != null ? ' ' + money(priceOf(o.i)) : ''}`).join(', ')}${r.others.length > 3 ? ` <span class="more">+${r.others.length - 3} more</span>` : ''}</td></tr>`;
    const head = `<tr>${forPrint ? '<th>Need</th>' : '<th title="Tick what to put in the TCGplayer copy below">Buy</th>'}<th>Card</th><th>Cheapest printing</th><th>Each</th><th>Total</th><th>Other printings</th></tr>`;
    const sbN = l => l.reduce((a, r) => a + r.side, 0), sbTxt = l => sbN(l) ? ` · ${sbN(l)} sideboard` : '';
    return (A.length ? `<h5>Not in your collection <span class="mute">· ${cnt(A)} cards${sbTxt(A)} · ${money(sum(A))}</span></h5><table class="mtab">${head}${A.map(r => tr(r, 'A')).join('')}</table>` : '')
      + (B.length ? `<h5>Only in your other decks <span class="mute">· ${cnt(B)} cards${sbTxt(B)} · ${money(sum(B))} to buy instead of taking them</span></h5><table class="mtab">${head}${B.map(r => tr(r, 'B')).join('')}</table>` : '')
      + `<p class="mtot">To buy everything above: <b>${money(sum(A) + sum(B))}</b>${A.length && B.length ? ` · just the cards you don't own: <b>${money(sum(A))}</b>` : ''} <span class="mute">(market prices, cheapest printing; a dash means no price)</span></p>`
      + (forPrint ? '' : `<div class="tcg"><div class="drow"><b>TCGplayer Mass Entry</b><button class="primary" id="tcgCopy">Copy selected</button><span id="tcgSel" class="mute"></span>
          <span class="grow"></span>${A.concat(B).some(r => r.side) ? '<span class="mute">Sideboard:</span><button data-sel="s1">all</button><button data-sel="s0">none</button>' : ''}${B.length ? '<span class="mute">Other decks:</span><button data-sel="b1">all</button><button data-sel="b0">none</button>' : ''}<button data-sel="reset">Reset</button></div>
        <textarea id="tcgText" rows="${Math.min(12, Math.max(3, A.length + B.length + 1))}" readonly>${esc(tcgText(deck))}</textarea>
        <p class="mute tcgh">On TCGplayer: Buy → Mass Entry, paste, add to cart, then run the Cart Optimizer (lowest price, or fewest packages for free shipping). Lines are "quantity Name [set]"; any card can be swapped to another printing in the cart.</p></div>`);
  }
  function printMiss(deck) {
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups for this page to print'); return; }
    w.document.write(`<!DOCTYPE html><title>${esc(deck.name)} missing cards</title><style>body{font:13px/1.45 -apple-system,system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 12px}h5{font-size:14px;margin:16px 0 4px}.mute{color:#666;font-weight:400}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:3px 6px;text-align:left;vertical-align:top}th{font-size:11.5px;color:#555}.pr{text-align:right;white-space:nowrap}.pc{font-family:ui-monospace,Menlo,monospace;font-size:11.5px}.oth{font-size:11.5px;color:#555}small{color:#666}</style><h1>${esc(deck.name)}: missing cards</h1>${missHtml(deck, true)}`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
  }
  function printPick(deck) {
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups for this page to print'); return; }
    w.document.write(`<!DOCTYPE html><title>${esc(deck.name)} pick list</title><style>body{font:13px/1.45 -apple-system,system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 12px}h5{font-size:14px;margin:14px 0 4px;border-bottom:1px solid #999;padding-bottom:2px}.mute{color:#666;font-weight:400}ul{margin:0;padding:0;list-style:none;columns:2;column-gap:24px}li{padding:2px 0 2px 20px;position:relative;break-inside:avoid}li::before{content:"";position:absolute;left:0;top:5px;width:10px;height:10px;border:1.5px solid #333;border-radius:2px}.pc{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:#444}.foil{color:#8a5a00}</style><h1>${esc(deck.name)}: cards to pull</h1>${pickHtml(deck)}`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
  }
  // proxies as rows: [{deck, key, name, n, c (cheapest printing), p}]
  function proxyRows(decks) {
    const rows = [];
    for (const d of decks) for (const [key, n] of Object.entries(d.proxy || {})) {
      if (n <= 0) continue; const name = nameOfKey(d, key), ch = cheapestOf(name);
      rows.push({ deck: d, key, name, n, c: ch ? ch.c : baseCard(name), p: ch ? ch.p : null });
    }
    return rows.sort((a, b) => a.deck.name.localeCompare(b.deck.name) || a.name.localeCompare(b.name));
  }
  function proxyText(decks) { // "Irelia\n2 Vex, Apathetic\n…", one block per deck
    return decks.filter(d => proxyTotal(d)).map(d => `${d.name} (${proxyTotal(d)} proxies)\n` + proxyRows([d]).map(r => `${r.n} ${r.name.replace(/ - /, ', ')}`).join('\n')).join('\n\n');
  }
  function proxyTcgText(decks) { // one Mass Entry list for all of them (same card in two decks = one line)
    const lines = new Map();
    for (const r of proxyRows(decks)) { const c = tcgPick(r.name); if (!c) continue; const k = `${tcgName(c)} [${c.s}]`; lines.set(k, (lines.get(k) || 0) + r.n); }
    return [...lines].map(([k, n]) => `${n} ${k}`).join('\n');
  }
  function proxyTableHtml(decks) {
    const rows = proxyRows(decks); if (!rows.length) return '<p class="none">No proxies.</p>';
    const tot = rows.reduce((a, r) => a + (r.p || 0) * r.n, 0), multi = decks.length > 1;
    return `<table class="mtab ptab"><tr>${multi ? '<th>Deck</th>' : ''}<th>Proxies</th><th>Card</th><th>Cheapest printing</th><th>Each</th><th>Total</th></tr>${rows.map(r => `<tr>${multi ? `<td>${esc(r.deck.name)}</td>` : ''}<td class="q"><b>${r.n}</b></td><td class="nm"><b>${esc(r.name)}</b></td><td class="cd">${r.c ? `<span class="pc">${esc(r.c.c.split('/')[0])}</span> ${esc(setNameOf2(r.c))} · ${esc(r.c.r)}` : ''}</td><td class="pr">${r.p != null ? money(r.p) : '—'}</td><td class="pr"><b>${r.p != null ? money(r.p * r.n) : '—'}</b></td></tr>`).join('')}</table><p class="mtot">${rows.reduce((a, r) => a + r.n, 0)} proxies · to buy them all: <b>${money(tot)}</b> <span class="mute">(market prices, cheapest printing)</span></p>`;
  }
  function proxyAllHtml() {
    const decks = deckBoxes().filter(d => proxyTotal(d));
    return `<div class="pick pxl"><div class="drow"><b>Proxy list: every deck</b><span class="mute">${decks.map(d => `${esc(d.name)} ${proxyTotal(d)}`).join(' · ')}</span><button id="pxAllCopy">Copy list</button><button id="pxAllTcg" class="primary">Copy all for TCGplayer</button></div>${proxyTableHtml(decks)}</div>`;
  }
  function renderDeckView(idx) {
    const v = $('#deckView'), d = openDeck && boxById(openDeck);
    if (!isDeck(d)) { v.innerHTML = ''; return; }
    idx = idx || nameIndex();
    const s = deckStats(d, idx), mode = S.deckMode || 'pull';
    const rows = { main: [], bf: [], rune: [], side: [], extra: [] };
    const others = deckBoxes().filter(x => x.id !== d.id);
    for (const [lk, L] of Object.entries(d.list)) {
      const key = baseKey(lk), side = lk !== key, inD = inDeckOf(d, key), inAll = inD.reduce((a, [, c]) => a + c, 0), mainN = (d.list[key] || {}).n || 0;
      const inN = side ? Math.min(L.n, Math.max(0, inAll - mainN)) : Math.min(inAll, L.n), extraN = side ? 0 : Math.max(0, inAll - mainN - ((d.list[key + '#side'] || {}).n || 0));
      const card = (L.id && cardOf(L.id)) || baseCard(L.name), all = idx.get(key) || [];
      const avail = all.filter(x => !isDeck(x.box)), other = all.filter(x => isDeck(x.box) && x.box.id !== d.id);
      rows[side ? 'side' : groupOf(card)].push({ lk, key, side, L, card, inD, inN, extraN, avail, other });
    }
    const listed = new Set(Object.keys(d.list).map(baseKey)), ex = new Map();
    for (const [k, c] of realItems(d)) { const key = normName(nameOfId(keyParts(k).id)); if (listed.has(key)) continue; if (!ex.has(key)) ex.set(key, []); ex.get(key).push([k, c]); }
    for (const [key, inD] of ex) { const id = keyParts(inD[0][0]).id; rows.extra.push({ lk: key, key, L: { name: nameOfId(id), n: 0 }, card: cardOf(id), inD, inN: inD.reduce((a, [, c]) => a + c, 0), extraN: 0, avail: [], other: [], extra: true }); }
    const where = l => { const by = new Map(); for (const x of l) by.set(x.box.name, (by.get(x.box.name) || 0) + x.n); return [...by].map(([b, n]) => `${b} ×${n}`).join(', '); };
    // a short for a name is shared by the main and side rows: fill the main row first
    const shortOf = r => { if (r.extra) return 0; return Math.max(0, r.L.n - r.inN); };
    const row = r => {
      const short = shortOf(r), availN = r.avail.reduce((a, x) => a + x.n, 0), otherN = r.other.reduce((a, x) => a + x.n, 0);
      // proxies cover the main row first, like real copies
      const pxAll = r.extra ? 0 : proxyN(d, r.key), mainShort = r.side ? Math.max(0, ((d.list[r.key] || {}).n || 0) - Math.min(inDeckN(d, r.key), (d.list[r.key] || {}).n || 0)) : 0;
      const px = r.extra ? 0 : r.side ? Math.min(short, Math.max(0, pxAll - mainShort)) : Math.min(short, pxAll);
      const canBox = Math.min(short, availN), canDeck = Math.min(Math.max(0, short - canBox - px), otherN), miss = Math.max(0, short - canBox - canDeck - px);
      const printings = r.inD.map(([k, c]) => { const p = keyParts(k), cd = cardOf(p.id); return `${esc(cd ? cd.c.split('/')[0] : p.id)}${p.foil ? ' ✦' : ''}${c > 1 ? ' ×' + c : ''}`; }).join(', ');
      const allP = printingsOf(r.L.name), allTxt = allP.length > 1 ? `<span class="allp" title="${esc(allP.map(c => `${c.c.split('/')[0]} ${setNameOf2(c)} ${c.r}${priceOf(c.i) != null ? ' ' + money(priceOf(c.i)) : ''}`).join('\n'))}">Any of: ${allP.slice(0, 4).map(c => esc(c.c.split('/')[0])).join(', ')}${allP.length > 4 ? ` +${allP.length - 4}` : ''}</span>` : '';
      const status = r.extra ? '<span class="st ex">Not on the list</span>'
        : short === 0 ? `<span class="st ok">✓${r.extraN ? ` +${r.extraN} extra` : ''}</span>`
        : [px ? `<span class="st prox" title="${canBox ? `A real copy is in ${esc(where(r.avail))}: Pull swaps it in for the proxy` : 'A proxy stands in until you get the card'}">Proxy ${px}${canBox ? ` · real in ${esc([...new Set(r.avail.map(x => x.box.name))].join(', '))}` : ''}</span>` : '',
           canBox > 0 && !px ? `<span class="st pull" title="Copies there: ${esc(where(r.avail))}">Pull ${canBox} · ${esc([...new Set(r.avail.map(x => x.box.name))].join(', '))}</span>` : canBox > px ? `<span class="st pull">Pull ${canBox - px} more</span>` : '',
           canDeck ? `<span class="st pull deckp" title="Copies there: ${esc(where(r.other))}">${canDeck} only in ${esc([...new Set(r.other.map(x => x.box.name))].join(', '))}</span>` : '', miss ? `<span class="st miss">Missing ${miss}</span>` : ''].join(' ');
      const mv = r.inN || r.extra ? `<select class="dkMove" aria-label="Move a copy"><option value="">Move 1…</option><option value="home">Back to its box</option>${others.map(o => `<option value="${o.id}">To ${esc(o.name)}</option>`).join('')}</select>` : '';
      return `<tr data-key="${esc(r.lk)}"><td class="th">${r.card && r.card.m ? `<img loading="lazy" alt="" ${IMG_ERR} src="${esc(imgUrl(r.card))}" data-big="${esc(imgUrl(r.card))}">` : '<span class="noimg"></span>'}</td>
        <td class="qty">${r.extra ? `<b>${r.inN}</b>` : `<b>${r.inN}</b>/${r.L.n}`}</td>
        <td class="nm"><b>${esc(r.L.name)}</b> <small>${printings ? 'In it: ' + printings : (r.card ? esc(r.card.c.split('/')[0]) : '')}</small>${allTxt}</td>
        <td class="stc">${status}</td>
        <td class="pr">${money(r.card ? priceOf(r.card.i) : null)}</td>
        <td class="acts">${r.extra ? `<button data-act="keep" title="Add it to the deck list">Add to list</button>${mv}<span class="nilw"></span>`
          : `<button data-act="pull" class="${canBox || canDeck ? '' : 'nil'}" title="Move the copies into this deck${canDeck && !canBox ? ' (from the other deck)' : ''}${px && canBox ? '; real cards replace proxies' : ''}">Pull</button><button data-act="proxy" class="${short || pxAll ? (px ? 'on' : '') : 'nil'}" title="${px ? 'Remove the proxies for this card' : 'Proxy the copies this deck is short (until you get them)'}">${px ? 'Unproxy' : 'Proxy'}</button><button data-act="have" class="${miss ? '' : 'nil'}" title="I have this card, it just was never put in a box: add it as a new card">+ I have it</button><button data-act="swap" title="${r.side ? 'Move one to the main deck' : 'Move one to the sideboard'}">${r.side ? '→ Main' : '→ Side'}</button>${mv || '<select class="dkMove nil" tabindex="-1" aria-hidden="true"><option>Move 1…</option></select>'}<button data-act="minus" title="One fewer in the list (a copy goes back to its box)">−</button><button data-act="plus" title="One more in the list (pulled from a box if there is one)">+</button><button data-act="rm" title="Take it off the list; copies go back to their boxes">✕</button>`}</td></tr>`;
    };
    const sum = g => rows[g].reduce((a, r) => a + (r.extra ? r.inN : r.L.n), 0);
    const tables = Object.keys(DGROUPS).filter(g => rows[g].length).map(g => `<h4 class="dg">${DGROUPS[g]} <span class="mute">${sum(g)}</span></h4><table class="dtab">${rows[g].map(row).join('')}</table>`).join('');
    v.innerHTML = `<div class="bv k-deck dv"><header><h2>${esc(d.name)} <span class="mute">· ${s.cards} card${s.cards === 1 ? '' : 's'} in it${s.want ? ` · list ${s.have}/${s.want}` : ''}${s.pull ? ` · <span class="dp">${s.pull} to pull</span>` : ''}${s.bare ? ` · <span class="dm">${s.bare} missing</span>` : ''}${s.prox ? ` · <span class="dx">${s.prox} prox${s.prox === 1 ? 'y' : 'ies'}</span>` : ''}${s.bk ? ` · ${s.bk} backer${s.bk === 1 ? '' : 's'}` : ''} · ${money(boxValue(d.id)) || '$0.00'}</span></h2>
        <input type="text" id="deckName" value="${esc(d.name)}" aria-label="Deck name"><button id="deckRename">Rename</button><button id="deckClose">Close</button></header>
      <div class="dadd">
        <div class="drow"><div class="seg" role="group" aria-label="Adding a card">${Object.entries(DECK_MODES).map(([k, l]) => `<button data-mode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>
          <div class="seg" role="group" aria-label="Main deck or sideboard"><button data-side="0" aria-pressed="${!deckSide}">Main deck</button><button data-side="1" aria-pressed="${deckSide}">Sideboard</button></div>
          <span class="mute dmh">${mode === 'pull' ? 'Moves the card out of its box into this deck.' : mode === 'new' ? 'For cards never put in a box (a precon): adds them to the collection, in this deck.' : 'Only the list: shows what to pull or get.'}</span></div>
        <div class="drow"><input type="text" id="dkIn" autocomplete="off" spellcheck="false" placeholder="Card number or name, then Enter${deckSide ? ' (sideboard)' : ''}"><div class="setStrip mini" id="dkSets" role="group" aria-label="Set for card numbers"></div></div>
        <div class="hits" id="dkHits"></div>
        <details class="dpaste"><summary>Paste a deck list or load a CSV</summary>
          <textarea id="dkPaste" rows="7" placeholder="One card per line, e.g.&#10;3 Cleave&#10;3x Pouty Poro&#10;1 OGN-247&#10;6 Fury Rune&#10;Sideboard:&#10;2 Gust Monk&#10;Headers like &quot;Runes:&quot; are skipped; cards after &quot;Sideboard&quot; go in the sideboard."></textarea>
          <div class="drow"><button class="primary" id="dkPasteBtn">Add these cards</button><label class="btn">Load CSV<input type="file" id="dkCsv" accept=".csv,text/csv"></label><span class="mute">The mode above decides whether they're pulled, new, or list only.</span></div>
        </details>
        <div class="drow dbtns"><button id="deckPick" ${s.pull || s.miss ? '' : 'disabled'} aria-pressed="${showPick}">Pick list by box</button><button id="deckPull" ${s.pull ? '' : 'disabled'}>Pull all${s.pull ? ` (${s.pull})` : ''}</button><button id="deckUndo" ${d.hist && d.hist.length ? '' : 'disabled'} title="${d.hist && d.hist[0] ? esc('Undo: ' + d.hist[0].label) : ''}">Undo</button>
          <button id="deckXp" class="xpBtn" ${Object.keys(d.list || {}).length ? '' : 'disabled'} aria-pressed="${showXp}" title="The deck list as text to copy, share, or save (Piltover Archive layout or with headings)">Export list</button><button id="deckRb" title="The cards in this deck, for riftbound.gg">riftbound.gg CSV</button><button id="deckCheck" title="Type or paste the cards physically in this deck and see what's missing">Check this deck</button><button id="deckMissShow" aria-pressed="${showMiss}" title="What you'd need to get: cheapest printing, set, rarity, price, total">Missing cards</button><button id="deckProxyRest" ${s.gap ? '' : 'disabled'} title="Proxy every copy you can't pull from a box (missing, or only in another deck). Real cards replace them later.">Proxy the rest</button><button id="deckProxyShow" ${s.prox ? '' : 'disabled'} aria-pressed="${showProxy}" title="This deck's proxies, to copy or buy">Proxies${s.prox ? ` (${s.prox})` : ''}</button>${s.prox || s.bk ? `<button id="deckBk" aria-pressed="${showBk}" class="${s.bkNeed || s.bkSpare ? 'bkdue' : ''}" title="The bulk cards behind this deck's proxies">Backers${s.bk || s.bkNeed ? ` (${s.bk}/${s.bk + s.bkNeed - s.bkSpare})` : ''}</button>` : ''}<button id="deckMiss" ${s.miss ? '' : 'disabled'} title="Cards on the list you don't own, as a riftbound.gg CSV (a want list)">Missing list CSV</button>
          <button id="deckApart" ${s.cards ? '' : 'disabled'} title="Every card goes back to the box the sorter picks; the deck and its list stay">Take apart</button><button id="deckDissolve" title="${s.cards ? 'The deck goes away: put its cards where they belong, or rescan them' : 'Nothing is in this deck, so the list just goes away (Undo brings it back)'}">${s.cards ? 'Dissolve…' : 'Remove list'}</button></div>
        ${dissolveAsk ? `<div class="dask"><b>Dissolve ${esc(d.name)}?</b> <span class="mute">${s.cards} card${s.cards === 1 ? '' : 's'}; the deck and its list are removed (Undo at the top of the tab brings it back).</span>
          <div class="drow"><button class="primary" id="dsScan" title="The deck leaves your collection now. Scan its cards with the scanner (the pile cue says where each goes), load the CSV on the Sort tab: it checks every card got scanned, then Put away.">Rescan with the scanner</button><button id="dsHome" title="Every card moves to the box the sorter picks; you get a put-back list by box to print">Put every card where it belongs</button><button id="dsNo">Cancel</button></div></div>` : ''}
        ${showXp && Object.keys(d.list || {}).length ? `<div class="pick xpw"><div class="drow"><b>Export ${esc(d.name)}</b><span class="mute">Copy it, share it, or save it as a text file.</span><button id="xpClose">Close</button></div>${DeckCheck.exportPanel(d, S.xpFmt || 'head', { share: !!navigator.share, rows: 16 })}</div>` : ''}
        ${showBk || s.bkNeed || s.bkSpare ? backerPanel(d, s) : ''}
        ${s.out ? `<div class="pxout"><div class="drow"><b>Take these proxies out</b><span class="mute">Real cards replaced them. Take out each one's backer too, then tap <b>→ box</b> on it under Backers.</span><button id="pxOutDone" class="primary">Done</button></div><ul>${Object.entries(d.proxyOut).map(([k, n]) => `<li>${esc(nameOfKey(d, k))}${n > 1 ? ` <b>×${n}</b>` : ''}</li>`).join('')}</ul></div>` : ''}
        ${showProxy && s.prox ? `<div class="pick pxl"><div class="drow"><b>Proxies in ${esc(d.name)}</b><span class="mute">${s.prox} card${s.prox === 1 ? '' : 's'} standing in until you get them. Pull swaps a real card in once it's in a box.</span><button id="pxCopy">Copy list</button><button id="pxTcg" class="primary">Copy for TCGplayer</button></div>${proxyTableHtml([d])}</div>` : ''}
        ${showMiss ? `<div class="pick miss"><div class="drow"><b>Missing cards</b><span class="mute">Priced at the cheapest printing of each card.</span><button id="missPrint">Print</button></div><p class="mhelp">Each row shows how many you still need, split into <b>main</b> deck and <b>sideboard</b> copies. Ticked boxes go into the TCGplayer copy at the bottom; untick what you don't want to buy.</p>${missHtml(d)}</div>` : ''}
        ${showPick ? `<div class="pick"><div class="drow"><b>Pick list</b><span class="mute">What's still to pull, by box, in card-number order. Nothing moves until you press Pull all.</span><button id="pickPrint">Print</button></div>${pickHtml(d)}</div>` : ''}
        ${lastDeckMsg ? `<p class="dmsg">${esc(lastDeckMsg)}</p>` : ''}
      </div>
      ${tables || '<p class="none">Empty deck. Type card numbers or names above, paste a list, or load a CSV.</p>'}</div>`;
    if (showMiss) refreshTcg(d);
    if (dkText) $('#dkIn').value = dkText;
    if (dkPasteText) { $('#dkPaste').value = dkPasteText; $('.dpaste').open = true; }
    renderSets(); if (dkText) renderDkHits();
  }
  // chips for the deck add box: numbers = that number in the set; words = card names (owned copies first)
  function renderDkHits() {
    const el = $('#dkHits'); if (!el) return;
    const t = $('#dkIn').value.trim(), toks = toksOf(t), tok = toks[toks.length - 1], idx = nameIndex(), d = boxById(openDeck);
    const own = key => (idx.get(key) || []).filter(x => !d || x.box.id !== d.id);
    let items = [];
    if (tok && /\d/.test(tok)) { const h = numHits(tok, S.qeSet); if (h) items = h.list.map(x => ({ c: x.c, code: hitCode(x), sub: hitLabel(x) })); }
    else if (t.length >= 2) {
      const q = normName(t), cnt = k => own(k).reduce((a, x) => a + x.n, 0);
      const names = [...byName.keys()].filter(k => k.includes(q)).sort((a, b) => (cnt(b) > 0) - (cnt(a) > 0) || (b.startsWith(q) - a.startsWith(q)) || a.localeCompare(b)).slice(0, 12);
      for (const k of names) { const c = baseCard(byName.get(k)[0].n); if (c) items.push({ c, code: c.c.split('/')[0], sub: '' }); }
    }
    el.innerHTML = items.slice(0, 14).map(x => { const w = own(normName(x.c.n)), o = w.reduce((a, y) => a + y.n, 0);
      const where = [...new Set(w.map(y => y.box.name + (isDeck(y.box) ? ' (deck)' : '')))].join(', ');
      return `<button data-dk="${esc(x.c.i)}" title="${esc(where ? 'In ' + where : 'Not in your collection')}"><span class="d" style="background:${o ? 'var(--ok)' : 'var(--line)'}"></span><b>${esc(x.code)}</b>${esc(x.c.n)} <small>${[x.sub, o ? `own ${o}${where ? ' · ' + where : ''}` : 'not owned'].filter(Boolean).map(esc).join(' · ')}</small></button>`; }).join('')
      || (t ? `<div class="none">No card matches "${esc(t)}".</div>` : '');
  }
  function dkSubmit() {
    const d = boxById(openDeck); if (!isDeck(d)) return;
    const t = $('#dkIn').value.trim(), mode = S.deckMode || 'pull';
    if (t === '-') { dkText = ''; undoDeck(d); return; }
    if (!t) return;
    if (/\d/.test(t) || /^\s*\/\d\s*$/.test(t)) {
      const { out, errs, set } = qeParse(t); if (set !== S.qeSet) setQeSet(set, true);
      if (out.length) addToDeck(d, out.map(x => ({ card: x.card, name: x.card.n, id: x.card.i, foil: x.fx ? true : null, n: x.n, side: deckSide })), mode, t);
      dkText = errs.join(' ');
      if (errs.length) { toast(`Not found in ${S.qeSet}: ${errs.join(', ')}`); chime('bad'); }
      renderColl(); $('#dkIn').focus(); return;
    }
    const q = normName(t), exact = byName.get(q);
    const names = exact ? [q] : [...byName.keys()].filter(k => k.includes(q));
    if (names.length !== 1) { toast(names.length ? `${names.length} cards match: click one of the suggestions` : 'No card with that name'); chime('bad'); return; }
    const c = baseCard(byName.get(names[0])[0].n);
    addToDeck(d, [{ card: c, name: c.n, id: null, foil: null, n: 1, side: deckSide }], mode, c.n); dkText = ''; renderColl(); $('#dkIn').focus();
  }
  $('#tabColl').addEventListener('click', e => {
    if (e.target.id === 'proxyAll') { showProxyAll = !showProxyAll; renderColl(); return; }
    if (e.target.id === 'pxAllCopy') { const t = proxyText(deckBoxes()); copyText(t).then(ok => toast(ok ? 'Copied the proxy list (all decks)' : 'Copy failed')); return; }
    if (e.target.id === 'pxAllTcg') { const t = proxyTcgText(deckBoxes()); copyText(t).then(ok => toast(ok ? `Copied ${t.split('\n').length} lines for TCGplayer Mass Entry (all decks)` : 'Copy failed')); return; }
    if (e.target.id === 'newDeck') { const d = newDeck(); openDeck = d.id; store.set('openDeck', openDeck); lastDeckMsg = ''; dkText = ''; dkPasteText = ''; dissolveAsk = false; showPick = false; saveColl(true); renderColl(); setTimeout(() => { const n = $('#deckName'); if (n) { n.focus(); n.select(); } }, 0); return; }
    const tile = e.target.closest('[data-deck]');
    if (tile) { openDeck = openDeck === tile.dataset.deck ? null : tile.dataset.deck; store.set('openDeck', openDeck); lastDeckMsg = ''; dkText = ''; dkPasteText = ''; dissolveAsk = false; showPick = false; renderColl(); if (openDeck) $('#deckView').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const d = boxById(openDeck); if (!isDeck(d) || !e.target.closest('#deckView')) return;
    const b = e.target.closest('button'); if (!b) return;
    const mode = S.deckMode || 'pull';
    if (b.dataset.mode) { S.deckMode = b.dataset.mode; store.set('settings', S); renderColl(); $('#dkIn').focus(); return; }
    if (b.dataset.side) { deckSide = b.dataset.side === '1'; renderColl(); $('#dkIn').focus(); return; }
    if (b.dataset.dk) { const c = cardOf(b.dataset.dk); const tok = toksOf($('#dkIn').value).pop() || ''; addToDeck(d, [{ card: c, name: c.n, id: c.i, foil: /^\+|\+$/.test(tok) ? true : null, n: 1, side: deckSide }], mode, c.n); dkText = ''; renderColl(); $('#dkIn').focus(); return; }
    if (b.dataset.s) return; // set buttons: handled by the set strip
    if (b.dataset.xfmt) { S.xpFmt = b.dataset.xfmt; store.set('settings', S); renderColl(); return; }
    const id = b.id, tr = b.closest('tr'), lk = tr && tr.dataset.key, key = lk && baseKey(lk), L = lk && d.list[lk];
    if (id === 'deckClose') { openDeck = null; store.set('openDeck', null); renderColl(); }
    else if (id === 'deckRename') { const v = $('#deckName').value.trim(); if (v && v !== d.name) { d.name = v; saveColl(true); renderColl(); } }
    else if (id === 'deckPull') pullAll(d);
    else if (id === 'deckPick') { showPick = !showPick; renderColl(); }
    else if (id === 'pickPrint') printPick(d);
    else if (id === 'deckMissShow') { showMiss = !showMiss; renderColl(); }
    else if (id === 'deckXp' || id === 'xpClose') { showXp = id === 'deckXp' ? !showXp : false; renderColl(); if (showXp) { const p = $('#deckView .xpw'); if (p) p.scrollIntoView({ block: 'nearest' }); } }
    else if (id === 'xpCopy') { copyText(DeckCheck.exportText(d, S.xpFmt || 'head')).then(ok => toast(ok ? `Copied ${d.name}'s list` : "Couldn't copy: select the text and copy it")); }
    else if (id === 'xpShare') { navigator.share({ title: d.name, text: DeckCheck.exportText(d, S.xpFmt || 'head') }).catch(() => {}); }
    else if (id === 'xpTxt') saveBlob(DeckCheck.exportText(d, S.xpFmt || 'head'), `${d.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'deck'}-list.txt`, 'text/plain');
    else if (id === 'deckProxyRest') { const n = proxyRest(d); if (n) { lastDeckMsg = `Proxied ${n} card${n === 1 ? '' : 's'} you don't have in a box. Pull fills the rest from your boxes.`; toast(lastDeckMsg); saveColl(true); } renderColl(); }
    else if (id === 'deckProxyShow') { showProxy = !showProxy; renderColl(); }
    else if (id === 'pxOutDone') { d.proxyOut = {}; saveColl(true); renderColl(); }
    else if (id === 'deckBk') { showBk = !showBk; renderColl(); }
    else if (id === 'deckCheck') dcStart(Object.assign(DeckCheck.fromDeck(d), { src: 'coll' }), true);
    else if (id === 'bkPull') pullBackers(d);
    else if (id === 'bkPrint') backerPrint(d);
    else if (b.classList.contains('bkHome')) backerHome(d, b.dataset.bk);
    else if (b.classList.contains('bkShareT')) toggleShare(d, b.dataset.deck2);
    else if (id === 'pxCopy') { const t = proxyText([d]); copyText(t).then(ok => toast(ok ? 'Copied the proxy list' : 'Copy failed')); }
    else if (id === 'pxTcg') { const t = proxyTcgText([d]); copyText(t).then(ok => toast(ok ? `Copied ${t.split('\n').length} lines for TCGplayer Mass Entry` : 'Copy failed')); }
    else if (id === 'missPrint') printMiss(d);
    else if (id === 'tcgCopy') { const t = tcgText(d); if (!t) { toast('Nothing ticked'); return; } $('#tcgText').value = t; copyText(t).then(ok => toast(ok ? `Copied ${t.split('\n').length} line${t.includes('\n') ? 's' : ''} for TCGplayer Mass Entry` : 'Copy failed: select the text in the box and copy it')); }
    else if (b.dataset.sel) { // quick selection: sideboard all/none, other decks all/none, reset
      const { A, B } = missRows(d), v = b.dataset.sel;
      if (v === 'reset') missSel = { deck: d.id, map: new Map() };
      else for (const [sect, l] of [['A', A], ['B', B]]) for (const r of l) { const o = selOf(d, sect, normName(r.name));
        if (v === 's1' || v === 's0') { if (r.side) o.s = v === 's1'; }
        else if (sect === 'B') { o.m = v === 'b1'; o.s = v === 'b1'; } }
      document.querySelectorAll('#deckView [data-ms]').forEach(x => { const [sect, key, part] = x.dataset.ms.split('|'); x.checked = selOf(d, sect, key)[part]; });
      refreshTcg(d);
    }
    else if (id === 'deckUndo') undoDeck(d);
    else if (id === 'deckApart') { if (window.confirm(`Take ${d.name} apart? Its ${boxCopies(d.id)} cards go back to their boxes (the deck and its list stay, so you can pull them again).`)) takeApart(d); }
    else if (id === 'deckDissolve') { // a list-only deck (no cards in it) just goes away; Undo brings it back
      if (!boxCopies(d.id)) { dissolve(d, 'home'); return; }
      dissolveAsk = !dissolveAsk; renderColl();
    }
    else if (id === 'dsNo') { dissolveAsk = false; renderColl(); }
    else if (id === 'dsHome') dissolve(d, 'home');
    else if (id === 'dsScan') dissolve(d, 'scan');
    else if (id === 'deckRb') { const l = realItems(d).map(([k, n]) => Object.assign(keyParts(k), { n })); if (!l.length) { toast('The deck is empty'); return; } saveBlob(rbCsv(l), `riftbound-deck-${d.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${stamp()}.csv`); }
    else if (id === 'deckMiss') {
      const { miss } = pickPlan(d), l = miss.map(m => { const c = (cheapestOf(m.name) || {}).c || m.card; return c ? { id: c.i, foil: c.f === 'f', n: m.n } : null; }).filter(Boolean);
      if (!l.length) { toast('Nothing missing'); return; }
      saveBlob(rbCsv(l), `riftbound-missing-${d.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${stamp()}.csv`);
    }
    else if (id === 'dkPasteBtn') {
      const { out, bad, champ } = parseDeckText($('#dkPaste').value, deckSide);
      if (!out.length) { toast(bad.length ? `Couldn't read: ${bad.slice(0, 4).join(' · ')}` : 'Paste a deck list first'); chime('bad'); return; }
      if (champ) d.champ = champ; // the list named its chosen champion: Export uses it
      addToDeck(d, out, mode, `Pasted list (${out.reduce((a, x) => a + x.n, 0)} cards)`);
      if (bad.length) lastDeckMsg += `\nCouldn't read ${bad.length} line${bad.length === 1 ? '' : 's'} (left in the box): ${bad.slice(0, 6).join(' · ')}`;
      dkPasteText = bad.join('\n'); renderColl();
    }
    else if (tr && b.dataset.act && (L || ['keep'].includes(b.dataset.act))) {
      const act = b.dataset.act; let moves = [], list = [];
      const was = L ? Object.assign({}, L) : null;
      if (act === 'pull') moves = fillCopies(d, key, Math.max(0, listTotal(d, key) - inDeckN(d, key)), { id: L.id });
      else if (act === 'proxy') { const before = Object.assign({}, d.proxy || {}), short = Math.max(0, listTotal(d, key) - inDeckN(d, key)); d.proxy = d.proxy || {};
        if (proxyN(d, key)) { delete d.proxy[key]; lastDeckMsg = `${L.name}: proxies removed (take them out of the sleeves)`; } else if (short) { d.proxy[key] = short; lastDeckMsg = `${L.name}: ${short} prox${short === 1 ? 'y' : 'ies'}`; } else return;
        deckHist(d, `Proxy: ${L.name}`, [], [], [], before); toast(lastDeckMsg); saveColl(true); renderColl(); return; }
      else if (act === 'have') { const c = (L.id && cardOf(L.id)) || baseCard(L.name); if (!c || listTotal(d, key) <= inDeckN(d, key)) return; const k = `${c.i}|${c.f === 'f' ? 'f' : 'n'}`; coll.items[d.id][k] = (coll.items[d.id][k] || 0) + 1; deckHist(d, `New: ${c.n}`, [], [{ k, n: 1 }], []); lastDeckMsg = `Added ${c.n} as a new card`; saveColl(true); renderColl(); return; }
      else if (act === 'plus') { L.n++; list = [{ key: lk, d: 1 }]; if (mode === 'pull') moves = fillCopies(d, key, Math.max(0, listTotal(d, key) - inDeckN(d, key)), { id: L.id }); }
      else if (act === 'minus') { L.n--; list = [{ key: lk, was }]; if (L.n <= 0) delete d.list[lk]; const over = inDeckN(d, key) - listTotal(d, key); if (over > 0) moves = returnCopies(d, key, over); }
      else if (act === 'rm') { delete d.list[lk]; list = [{ key: lk, was }]; const over = inDeckN(d, key) - listTotal(d, key); if (over > 0) moves = returnCopies(d, key, over); }
      else if (act === 'swap') { // one copy between main deck and sideboard (list only: the cards stay in the deck box)
        const to = L.side ? key : key + '#side', T = d.list[to];
        list = [{ key: lk, was }, { key: to, was: T ? Object.assign({}, T) : null }];
        L.n--; if (L.n <= 0) delete d.list[lk];
        if (T) T.n++; else d.list[to] = { name: L.name, n: 1, id: L.id, side: !L.side };
      }
      else if (act === 'keep') { const inN = inDeckN(d, key), id0 = keyParts(inDeckOf(d, key)[0][0]).id; d.list[key] = { name: nameOfId(id0), n: inN, id: id0, side: false }; list = [{ key, was: null }]; }
      else return;
      const what = (was || d.list[lk] || {}).name || key;
      deckHist(d, `${{ pull: 'Pull', plus: '+1', minus: '−1', rm: 'Remove', keep: 'Add to list', swap: was && was.side ? 'To main' : 'To sideboard' }[act]}: ${what}`, moves, [], list);
      const back = moves.filter(m => m.from === d.id), got = moves.filter(m => m.to === d.id);
      lastDeckMsg = got.length ? `Pulled ${movesSummary(got)}` + (fromDecks(got).length ? `\nTaken from ${fromDecks(got).join(', ')}, which is now short` : '') : back.length ? 'Put back: ' + back.map(m => `${cardLine(m.k, m.n)} → ${boxById(m.to).name}`).join(', ') : act === 'plus' && mode === 'pull' && listTotal(d, key) > inDeckN(d, key) ? `${L.name}: none left to pull` : '';
      if (lastDeckMsg) toast(lastDeckMsg.replace(/\n/g, ' · '), 4000);
      saveColl(true); renderColl();
    }
  });
  $('#tabColl').addEventListener('input', e => {
    if (e.target.id === 'dkIn') { dkText = e.target.value; renderDkHits(); dkAuto(); }
    if (e.target.id === 'dkPaste') dkPasteText = e.target.value;
  });
  let dkAutoAt = 0;
  function dkAuto() { // 3 digits and only one card with that number: add it, like Quick entry
    const toks = toksOf($('#dkIn').value); if (!autoOn() || toks.length !== 1) return;
    const h = numHits(toks[0], S.qeSet), one = autoReady(toks[0], h); if (!one) return;
    const d = boxById(openDeck); if (!isDeck(d)) return;
    if (h.set !== S.qeSet) setQeSet(h.set, true);
    addToDeck(d, [{ card: one.c, name: one.c.n, id: one.c.i, foil: h.fx ? true : null, n: 1, side: deckSide }], S.deckMode || 'pull', one.c.n);
    dkText = ''; dkAutoAt = Date.now(); renderColl(); $('#dkIn').focus();
  }
  $('#tabColl').addEventListener('keydown', e => {
    if (e.target.id === 'dkIn' && e.key === 'Enter') { e.preventDefault(); if (!$('#dkIn').value.trim() && Date.now() - dkAutoAt < AUTO_GRACE) return; dkSubmit(); }
    if (e.target.id === 'deckName' && e.key === 'Enter') $('#deckRename').click();
  });
  $('#tabColl').addEventListener('change', async e => {
    if (e.target.id === 'xpChamp') { const d = boxById(openDeck); if (isDeck(d)) { d.champ = e.target.value; saveColl(true); renderColl(); } return; }
    if (e.target.id === 'dkCsv') {
      const f = e.target.files[0]; e.target.value = ''; const d = boxById(openDeck); if (!f || !isDeck(d)) return;
      try {
        const l = parseFile(f.name, await f.text()), out = [];
        for (const x of l) { const c = cardOf(x.id); if (!c) continue; if (x.normal) out.push({ card: c, name: c.n, id: c.i, foil: false, n: x.normal, side: deckSide }); if (x.foil) out.push({ card: c, name: c.n, id: c.i, foil: true, n: x.foil, side: deckSide }); }
        if (!out.length) throw new Error('has no cards I know');
        addToDeck(d, out, S.deckMode || 'pull', `${f.name} (${out.reduce((a, x) => a + x.n, 0)} cards)`); renderColl();
      } catch (err) { toast(f.name + ' ' + err.message, 6000); }
    }
    if (e.target.dataset && e.target.dataset.ms) { const d = boxById(openDeck); if (!isDeck(d)) return; const [sect, key, part] = e.target.dataset.ms.split('|'); selOf(d, sect, key)[part] = e.target.checked; refreshTcg(d); return; }
    if (e.target.classList.contains('dkMove') && e.target.value) { // one copy out of this deck: home, or into another deck (its list too)
      const d = boxById(openDeck), lk = e.target.closest('tr').dataset.key, key = baseKey(lk), to = e.target.value; e.target.value = '';
      if (!isDeck(d) || !inDeckN(d, key)) return;
      const L = d.list[lk], was = L ? Object.assign({}, L) : null, list = [], other = [];
      if (L && listTotal(d, key) >= inDeckN(d, key)) { L.n--; if (L.n <= 0) delete d.list[lk]; list.push({ key: lk, was }); }
      let moves;
      if (to === 'home') moves = returnCopies(d, key, 1);
      else {
        const od = boxById(to); if (!isDeck(od)) return;
        moves = returnCopies(d, key, 1, od.id);
        const T = od.list[key]; other.push({ deck: od.id, key, was: T ? Object.assign({}, T) : null });
        if (T) T.n++; else { const id0 = keyParts(moves[0].k).id; od.list[key] = { name: nameOfId(id0), n: 1, id: id0, side: false }; }
      }
      deckHist(d, `Move: ${nameOfId(keyParts(moves[0].k).id)} → ${boxById(moves[0].to).name}`, moves, [], list); d.hist[0].other = other;
      lastDeckMsg = `Moved ${cardLine(moves[0].k, 1)} → ${boxById(moves[0].to).name}`; toast(lastDeckMsg); saveColl(true); renderColl();
    }
    if (e.target.classList.contains('toDeck') && e.target.value) {
      const d = boxById(e.target.value), [id, f] = e.target.dataset.card.split('|'), c = cardOf(id); e.target.value = '';
      if (!isDeck(d) || !c) return;
      addToDeck(d, [{ card: c, name: c.n, id: c.i, foil: f === 'f', n: 1, side: false }], 'pull', c.n); renderColl();
    }
  });
  $('#deckView').addEventListener('mouseover', e => { const img = e.target.closest('img[data-big]'); if (!img) { ui.prev.hidden = true; return; } ui.prev.src = img.dataset.big; ui.prev.hidden = false; prevAt(e); });
  function prevAt(e) { // beside the pointer, on whichever side has room, so it never covers what you're looking at
    const p = ui.prev, w = 300, h = p.naturalWidth > p.naturalHeight ? w * 744 / 1039 : w * 1039 / 744, gap = 28;
    let x = e.clientX + gap; if (x + w > innerWidth - 8) x = Math.max(8, e.clientX - gap - w);
    const y = Math.min(Math.max(8, e.clientY - h / 2), Math.max(8, innerHeight - h - 8));
    p.style.left = x + 'px'; p.style.top = y + 'px';
  }
  document.addEventListener('mousemove', e => { if (!ui.prev.hidden) prevAt(e); }, { passive: true });
  $('#deckView').addEventListener('mouseleave', () => { ui.prev.hidden = true; });

  // closing or reloading the page with unsaved changes: the browser asks first
  window.addEventListener('beforeunload', e => { if (coll && coll.changes) { e.preventDefault(); e.returnValue = ''; } });
  // tabs
  function showTab(t) {
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
    $('#tabSort').hidden = t !== 'sort'; $('#tabColl').hidden = t !== 'coll'; store.set('tab', t);
    if (t === 'coll') renderColl(); else setTimeout(() => ui.qeIn.focus(), 0);
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));

  /* ==== Quick entry: type card numbers on the computer (numpad-friendly) ====
     Numpad: "247" = current set #247; "247+" or "+247" = foil; "247*3" = three copies; "30." = alt art 030a;
     "307/" = signed; "/6" = switch to set 6 in the menu; "-" = undo the last card; Enter on an empty box = one more
     of the last card. Keyboard forms also work: "247f", "247x3", "7a", "307s", "t1"/"r3"/"sp2" (token, rune,
     special), "sfd" (switch set), "sfd216" (card from another set). Several cards can go in one line, separated by
     spaces or commas. */
  ui.qeSet = $('#qeSet'); ui.qeIn = $('#qeIn');
  let qeHist = store.get('qehist', []); // [{id, foil, n, t, dest}] newest first, for Undo last and the little log
  function qeParse(text) {
    const out = [], errs = [];
    let set = S.qeSet;
    for (const raw of text.trim().split(/[\s,;]+/).filter(Boolean)) {
      const tk = raw.toLowerCase();
      const cnt = tk.match(/^[x*](\d+)$/);
      if (cnt) { if (out.length) { out[out.length - 1].n = Math.max(1, +cnt[1]); out[out.length - 1].raw += raw; } else errs.push(raw); continue; }
      if (/^[a-z]{3}$/.test(tk) && SET_ORDER.includes(tk.toUpperCase())) { set = tk.toUpperCase(); continue; }
      const sn = tk.match(/^\/(\d)$/); // "/6" = the 6th set in the menu
      if (sn) { const k = SET_ORDER[+sn[1] - 1]; if (k) set = k; else errs.push(raw); continue; }
      const m = tk.match(/^(?:([a-z]{3})-?)?(f|\+)?(sp|t|r)?(\d{1,3})(a|\.|b|c|s|\*(?!\d)|\/(?!\d))?(?:\/\d+)?(f|\+)?(?:[x*](\d+))?$/);
      if (!m) { errs.push(raw); continue; }
      const st = m[1] ? m[1].toUpperCase() : set;
      if (m[1] && !SET_ORDER.includes(st)) { errs.push(raw); continue; }
      if (m[1]) set = st;
      const pfx = (m[3] || '').toUpperCase(), suf = m[5] ? (m[5] === 'a' || m[5] === '.' ? 'A' : m[5] === 'b' || m[5] === 'c' ? m[5].toUpperCase() : '*') : '';
      let card = null;
      for (const w of [3, 2, 1]) { card = byCode.get(`${st}-${pfx}${m[4].padStart(w, '0')}${suf}`); if (card) break; }
      if (!card) { errs.push(raw); continue; }
      const fx = !!(m[2] || m[6]); // foil typed with + or f
      const foil = card.f === 'f' ? true : card.f === 'n' ? false : fx || $('#qeFoil').checked;
      out.push({ card, foil, fx, n: m[7] ? Math.max(1, +m[7]) : 1, raw, set: st, own: !!m[1] });
    }
    return { out, errs, set };
  }
  function qeAdd(list) {
    if (!list.length) return;
    input = merge(input, list.map(x => ({ id: x.card.i, normal: x.foil ? 0 : x.n, foil: x.foil ? x.n : 0 })));
    const typed = files.find(f => f.name === 'Typed in'); const add = list.reduce((a, x) => a + x.n, 0);
    if (typed) typed.copies += add; else files.push({ name: 'Typed in', copies: add });
    saveList(); build(); render();
    for (const x of list) {
      const r = rows.filter(y => y.id === x.card.i && y.foil === x.foil).pop();
      qeHist.unshift({ id: x.card.i, foil: x.foil, n: x.n, t: Date.now(), dest: r ? r.dest : 'junk' });
    }
    qeHist = qeHist.slice(0, 200); store.set('qehist', qeHist);
    const last = list[list.length - 1]; qeShow(last.card, last.foil, last.n);
  }
  function qeShow(card, foil, n, err) {
    const img = $('#qeImg'), ph = $('#qePh'), pile = $('#qePile'), nm = $('#qeName'), meta = $('#qeMeta');
    const box = $('#qeShow');
    if (err) { box.classList.add('blank'); nm.textContent = err; nm.className = 'qeName err'; pile.hidden = true; meta.textContent = ''; chime('bad'); renderQeLog(); return; }
    if (!card) { box.classList.add('blank'); img.hidden = true; pile.hidden = true; nm.textContent = ''; meta.textContent = 'The card, its pile, and its box show here.'; renderQeLog(); return; }
    box.classList.remove('blank');
    const r = rows.filter(y => y.id === card.i && y.foil === foil).pop(), d = r ? r.dest : 'junk';
    if (card.m && DATA.img) { img.onerror = () => { img.onerror = () => { img.hidden = true; }; img.src = imgFull(card); }; img.src = /^img\//.test(card.m) ? card.m : DATA.img + card.m + '?w=480&fm=webp&q=75'; img.hidden = false; ph.hidden = true; } else { img.hidden = true; ph.hidden = false; ph.textContent = card.n; }
    pile.className = 'pile pile-' + d; pile.hidden = false;
    const p0 = priceOf(card.i), $0 = p0 != null ? money(p0) : 'No price';
    if (domMode() && r && !r.deck && r.dest !== 'rt') { // v2.6: price and playability only; the card's colour tells you the box
      const pl = /^Meta/.test(r.label) ? 'meta' : r.played ? 'played' : 'bulk';
      pile.className = 'pile pile-' + (pl === 'meta' ? 'pmeta' : pl) + (r.dest === 'top' ? ' tl' : '');
      $('#qePileName').textContent = $0;
      $('#qePileBox').textContent = [r.label || 'No play data', r.dest === 'top' ? 'Toploader' : r.tier === 'dbl' ? 'Double sleeve' : r.tier === 'slv' ? 'Sleeve' : ''].filter(Boolean).join(' · ');
    } else if (r && r.deck) {
      pile.className = 'pile pile-deck'; $('#qePileName').textContent = '★ ' + $0; $('#qePileBox').textContent = deckNote(r.deck) + ' · ' + r.deck.deck;
    } else {
      $('#qePileName').textContent = PILE[d]; $('#qePileBox').textContent = '→ ' + dName(d) + (r && r.tier === 'dbl' ? ' · double sleeve' : r && r.tier === 'slv' ? ' · sleeve' : '');
    }
    nm.className = 'qeName'; nm.textContent = `${card.n}${foil ? ' ✦' : ''}${n > 1 ? ' ×' + n : ''}`;
    const p = priceOf(card.i);
    meta.textContent = `${card.c} · ${card.r}${p != null ? ' · ' + money(p) : ''}${r ? ' · ' + r.why : ''}`;
    if (r) chimeRows([r], true); else chime(d); renderQeLog();
  }
  function renderQeLog() {
    $('#qeUndo').disabled = !qeHist.length;
    $('#qeLog').innerHTML = qeHist.slice(0, 8).map(h => { const c = byId.get(h.id.toUpperCase()); return `<li><span class="d d-${h.dest}"></span><span>${esc(c ? c.n : h.id)}${h.foil ? ' ✦' : ''}${h.n > 1 ? ' ×' + h.n : ''}</span><small>${esc(c ? c.c : h.id)}${domMode() && c && priceOf(c.i) != null ? ' · ' + money(priceOf(c.i)) : ' → ' + esc(dName(h.dest))}</small></li>`; }).join('');
  }
  function qeRemoveLast() { // take the last typed entry back out of the session (no messages)
    const h = qeHist.shift(); if (!h) return null;
    const e = input.find(x => x.id === h.id);
    if (e) { if (h.foil) e.foil = Math.max(0, e.foil - h.n); else e.normal = Math.max(0, e.normal - h.n); if (!e.normal && !e.foil) input = input.filter(x => x !== e); }
    const typed = files.find(f => f.name === 'Typed in'); if (typed) { typed.copies -= h.n; if (typed.copies <= 0) files = files.filter(f => f !== typed); }
    store.set('qehist', qeHist); saveList(); build(); render();
    return h;
  }
  function qeUndo() {
    const h = qeRemoveLast(); if (!h) return;
    const c = byId.get(h.id.toUpperCase()); toast(`Removed ${c ? c.n : h.id}${h.n > 1 ? ' ×' + h.n : ''}`);
    const prev = qeHist[0]; prev ? qeShow(byId.get(prev.id.toUpperCase()), prev.foil, prev.n) : qeShow(null);
    ui.qeIn.focus();
  }
  // "+" or "*3" right after a card: redo it as foil / with that many copies
  function qeRedoLast(foil, n) {
    const h = qeHist[0]; if (!h) { qeShow(null, false, 1, 'Type a card first, then + or *3'); return; }
    const card = byId.get(h.id.toUpperCase());
    if (foil === true && card.f === 'n') { qeShow(null, false, 1, `${card.n} has no foil version`); return; }
    qeRemoveLast();
    qeAdd([{ card, foil: foil == null ? h.foil : foil, n: n || h.n }]);
  }
  function qeSubmit(text) {
    const t = text.trim();
    if (t === '-') { ui.qeIn.value = ''; qeUndo(); renderQeHits(); return; }
    if (t === '+') { ui.qeIn.value = ''; qeRedoLast(true); renderQeHits(); return; }
    const cnt = t.match(/^[x*](\d+)$/i);
    if (cnt) { ui.qeIn.value = ''; qeRedoLast(null, Math.max(1, +cnt[1])); renderQeHits(); return; }
    if (!t) { const h = qeHist[0]; if (h) qeAdd([{ card: byId.get(h.id.toUpperCase()), foil: h.foil, n: 1 }]); return; }
    const { out, errs, set } = qeParse(text);
    if (set !== S.qeSet) setQeSet(set, true);
    if (out.length) qeAdd(out);
    if (errs.length) { qeShow(null, false, 1, `Not found in /${SET_ORDER.indexOf(S.qeSet) + 1} ${SET_NAMES[S.qeSet] || S.qeSet}: ${errs.join(', ')}`); ui.qeIn.value = errs.join(' '); ui.qeIn.select(); }
    else { ui.qeIn.value = ''; if (!out.length) toast('Set: /' + (SET_ORDER.indexOf(S.qeSet) + 1) + ' ' + S.qeSet + ' · ' + (SET_NAMES[S.qeSet] || S.qeSet)); }
    renderQeHits();
  }
  // chips under Quick entry: every card with the number typed so far (click = add that exact card)
  function renderQeHits() {
    const el = $('#qeHits'), toks = toksOf(ui.qeIn.value), tok = toks[toks.length - 1];
    const h = tok ? numHits(tok, (qeParse(toks.slice(0, -1).join(' ')).set) || S.qeSet) : null;
    if (!h) { el.innerHTML = ''; return; }
    const allFoil = $('#qeFoil').checked;
    el.innerHTML = h.list.length ? h.list.slice(0, 14).map(x => { const p = priceOf(x.c.i), d = decide(x.c, x.c.f === 'f' || (x.c.f !== 'n' && (h.fx || allFoil))).dest;
      return `<button data-qa="${esc(x.c.i)}" title="${esc(x.c.c)}"><span class="d d-${d}"></span><b>${esc(hitCode(x))}</b>${esc(x.c.n)} <small>${[hitLabel(x), x.c.f === 'f' ? 'foil only' : '', p != null ? money(p) : ''].filter(Boolean).map(esc).join(' · ')}</small></button>`; }).join('')
      : `<div class="none">No ${esc(h.set)} card numbered ${esc(h.digits)}${h.typedSuf ? ' with that version' : ''}.</div>`;
  }
  $('#qeHits').addEventListener('click', e => {
    const b = e.target.closest('[data-qa]'); if (!b) return;
    const card = byId.get(b.dataset.qa.toUpperCase()); if (!card) return;
    const toks = toksOf(ui.qeIn.value), tok = toks[toks.length - 1] || '', h = numHits(tok, S.qeSet) || { fx: false };
    const m = tok.match(/[x*](\d+)$/i), n = m ? Math.max(1, +m[1]) : 1;
    // anything typed before the last token still goes in
    const before = toks.slice(0, -1).join(' ');
    if (before) { const r = qeParse(before); if (r.out.length) qeAdd(r.out); }
    const foil = card.f === 'f' ? true : card.f === 'n' ? false : h.fx || $('#qeFoil').checked;
    qeAdd([{ card, foil, n }]); ui.qeIn.value = ''; renderQeHits(); ui.qeIn.focus();
  });
  let qeAutoAt = 0;
  ui.qeIn.addEventListener('input', () => {
    renderQeHits();
    const toks = toksOf(ui.qeIn.value);
    if (!autoOn() || toks.length !== 1) return;
    const h = numHits(toks[0], S.qeSet), one = autoReady(toks[0], h);
    if (!one) return;
    if (h.set !== S.qeSet) setQeSet(h.set, true);
    const card = one.c, foil = card.f === 'f' ? true : card.f === 'n' ? false : h.fx || $('#qeFoil').checked;
    qeAdd([{ card, foil, n: 1 }]); ui.qeIn.value = ''; renderQeHits(); qeAutoAt = Date.now();
  });
  ui.qeIn.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // an Enter pressed out of habit right after a 3-digit auto-add doesn't add a second copy
    if (!ui.qeIn.value.trim() && Date.now() - qeAutoAt < AUTO_GRACE) { qeAutoAt = 0; return; }
    qeSubmit(ui.qeIn.value);
  });
  ui.qeIn.addEventListener('paste', () => setTimeout(() => { if (/\n/.test(ui.qeIn.value)) ui.qeIn.value = ui.qeIn.value.replace(/\s+/g, ' '); }, 0));
  $('#qeUndo').onclick = qeUndo;
  $('#qeAuto').checked = S.qeAuto !== false; $('#qeAuto').onchange = () => { S.qeAuto = $('#qeAuto').checked; store.set('settings', S); };
  $('#qeFoil').addEventListener('change', renderQeHits);
  $('#qeSound').checked = !!S.sound; $('#qeSound').onchange = () => { S.sound = $('#qeSound').checked; store.set('settings', S); };

  /* ---- version: same number as the phone app; a newer one on the site shows a reload button ---- */
  // read from sort.html's  sort.js?v=…  (bumped every release for the cache anyway), so the label can't fall behind
  const SORT_VERSION = ((document.querySelector('script[src*="sort.js?v="]') || {}).src || '').split('v=')[1] || '?';
  const verEl = $('#sortVer'), updEl = $('#sortUpd');
  const hardReload = e => { if (e) e.preventDefault(); location.replace(location.pathname + '?u=' + Date.now()); };
  verEl.textContent = 'v' + SORT_VERSION; verEl.onclick = () => hardReload(); updEl.onclick = hardReload;
  if (location.search.includes('u=')) history.replaceState(null, '', location.pathname);
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  async function checkUpdate() {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const v = String((await r.json()).version || '');
      if (v && newer(v, SORT_VERSION)) { updEl.textContent = 'Reload for v' + v; updEl.hidden = false; }
    } catch (e) { /* offline */ }
  }
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });

  /* ---- boot ---- */

  /* ---- Deck check (v1.44; deckcheck.js has the matching, shared with the phone scanner).
     Pick a deck (or paste a decklist), then type or paste the cards that are physically in the deck. Shows what's
     missing, what proxies cover, and extras. Nothing here changes the collection. ---- */
  let dcS = store.get('deckcheck', null), dcShow = store.get('deckcheckOpen', false), dcPasteTxt = store.get('deckcheckPaste', ''), dcBadL = [], dcManyBad = [];
  if (!dcS || !dcS.list || !Array.isArray(dcS.scans)) dcS = null;
  DeckCheck.injectCss();
  const dcSave = () => { store.set('deckcheck', dcS); store.set('deckcheckOpen', dcShow); };
  function dcStart(list, scroll) { dcS = { list, scans: [], hist: [] }; dcShow = true; dcBadL = []; dcManyBad = []; dcSave(); renderDc(); if (scroll) $('#dcBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => { const i = $('#dcIn'); if (i) i.focus(); }, 50); }
  function dcAddIds(ids, label) { if (!ids.length) return; dcS.scans.push(...ids); dcS.hist = (dcS.hist || []).concat([ids.length]).slice(-200); dcSave(); renderDc(); if (label) toast(label); }
  function renderDc() {
    const box = $('#dcBox'); if (!box) return;
    $('#dcBtn').setAttribute('aria-pressed', !!dcShow);
    if (!dcShow) { box.innerHTML = ''; return; }
    if (!DeckCheck.ready()) { box.innerHTML = '<div class="dcp">Loading the card list…</div>'; return; }
    if (!dcS) {
      const decks = coll ? deckBoxes().filter(d => d.list && Object.keys(d.list).length) : [];
      box.innerHTML = `<div class="dcp"><h3>Deck check<span class="sp"></span><button id="dcClose">Close</button></h3>
        <p class="note">Pick a deck, then type or paste the cards that are in it. You'll see what's missing. Nothing here changes your collection.</p>
        <div class="dcrow">${decks.length ? decks.map(d => `<button data-dcdeck="${d.id}">${esc(d.name)}</button>`).join('') : '<span class="note">No decks with a list yet.</span>'}</div>
        <h4 class="dch">Or paste a decklist</h4><textarea id="dcPaste" spellcheck="false" placeholder="1 Kai'Sa, Daughter of the Void&#10;3 Hextech Ray&#10;Sideboard:&#10;2 Noxus Saboteur">${esc(dcPasteTxt)}</textarea>
        ${dcBadL.length ? `<p class="dcbad">Couldn't read ${dcBadL.length} line${dcBadL.length === 1 ? '' : 's'}: ${esc(dcBadL.slice(0, 8).join(' · '))}</p>` : ''}
        <div class="dcrow"><input type="text" id="dcPasteName" placeholder="Name (optional)"><button class="primary" id="dcPasteGo">Check this list</button></div></div>`;
      return;
    }
    const res = DeckCheck.compute(dcS.list, dcS.scans), n = dcS.scans.length;
    box.innerHTML = `<div class="dcp"><h3>Deck check: ${esc(dcS.list.name)}<span class="sp"></span><button id="dcUndo" ${(dcS.hist || []).length ? '' : 'disabled'}>Undo</button><button id="dcCopy">Copy missing</button><button id="dcClear" ${n ? '' : 'disabled'}>Clear</button><button id="dcOther">Other deck</button><button id="dcClose">Close</button></h3>
      <div class="dcrow"><input type="search" id="dcIn" list="dcNames" placeholder="Type a code or name and press Enter (OGN-039, 3 Defy, Hextech Ray)" autocomplete="off"><button id="dcAdd">Add</button></div>
      <details ${dcManyBad.length ? 'open' : ''}><summary class="note">Paste many at once (one per line or separated by commas)</summary><textarea id="dcMany" spellcheck="false" placeholder="Scuttle Crab, Hunker Down, 3 Defy, Orianna, Exquisite, …"></textarea>
        ${dcManyBad.length ? `<p class="dcbad">Couldn't read: ${esc(dcManyBad.slice(0, 10).join(' · '))}${dcManyBad.length > 10 ? ' …' : ''}</p>` : ''}<div class="dcrow"><button class="primary" id="dcManyGo">Add these</button></div></details>
      <p class="note">${n} card${n === 1 ? '' : 's'} entered · ${dcS.list.src === 'paste' ? 'pasted list' : 'list from the collection'} · any printing counts.</p>
      ${DeckCheck.render(dcS.list, res, c => imgUrl(c))}</div>`;
    let dl = document.getElementById('dcNames');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'dcNames'; dl.innerHTML = [...new Set(DATA.cards.map(c => c.n))].sort().map(x => `<option value="${esc(x)}"></option>`).join(''); document.body.appendChild(dl); }
  }
  function dcAddTyped() {
    const inp = $('#dcIn'); if (!inp || !inp.value.trim()) return;
    const r = DeckCheck.parseMany(inp.value);
    if (!r.ids.length) { toast(`No card matches “${inp.value.trim()}”`); return; }
    const c = DeckCheck.cardById(r.ids[0]), st = DeckCheck.status(dcS.list, dcS.scans.concat(r.ids), c);
    dcAddIds(r.ids, `${r.ids.length > 1 ? r.ids.length + '× ' : ''}${c.n}: ${st.text}${st.count ? ' (' + st.count + ')' : ''}`);
    chime(st.kind === 'need' || st.kind === 'done' ? 'meta' : 'bad');
    const i = $('#dcIn'); if (i) { i.value = ''; i.focus(); }
  }
  $('#dcBtn').onclick = () => { dcShow = !dcShow; dcSave(); renderDc(); if (dcShow) $('#dcBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $('#dcBox').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dcdeck) { const d = boxById(b.dataset.dcdeck); if (isDeck(d)) dcStart(Object.assign(DeckCheck.fromDeck(d), { src: 'coll' })); return; }
    switch (b.id) {
      case 'dcClose': dcShow = false; dcSave(); renderDc(); return;
      case 'dcPasteGo': { dcPasteTxt = $('#dcPaste').value; store.set('deckcheckPaste', dcPasteTxt); const p = DeckCheck.parse(dcPasteTxt); dcBadL = p.bad;
        if (!p.entries.length) { toast('No cards found in that list'); renderDc(); return; }
        const bad = p.bad; dcStart({ name: $('#dcPasteName').value.trim() || 'Pasted list', entries: p.entries, proxy: {}, src: 'paste' }); if (bad.length) toast(`Couldn't read ${bad.length} line${bad.length === 1 ? '' : 's'}; checking the rest`); return; }
      case 'dcAdd': dcAddTyped(); return;
      case 'dcManyGo': { const r = DeckCheck.parseMany($('#dcMany').value); dcManyBad = r.bad; if (!r.ids.length) { toast('No cards found'); renderDc(); return; } dcAddIds(r.ids, `Added ${r.ids.length} card${r.ids.length === 1 ? '' : 's'}${r.bad.length ? `; couldn't read ${r.bad.length}` : ''}`); return; }
      case 'dcUndo': { const k = (dcS.hist || []).pop(); if (k) dcS.scans.splice(-k, k); dcSave(); renderDc(); return; }
      case 'dcClear': if (confirm(`Clear the ${dcS.scans.length} cards entered for ${dcS.list.name}?`)) { dcS.scans = []; dcS.hist = []; dcManyBad = []; dcSave(); renderDc(); } return;
      case 'dcOther': if (!dcS.scans.length || confirm(`Pick another deck? The ${dcS.scans.length} cards entered for ${dcS.list.name} are cleared.`)) { dcS = null; dcSave(); renderDc(); } return;
      case 'dcCopy': navigator.clipboard.writeText(DeckCheck.missingText(dcS.list, DeckCheck.compute(dcS.list, dcS.scans))).then(() => toast('Copied the missing list'), () => toast("Couldn't copy")); return;
    }
  });
  $('#dcBox').addEventListener('keydown', e => { if (e.target.id === 'dcIn' && e.key === 'Enter') { e.preventDefault(); dcAddTyped(); } });

  async function boot() {
    try {
      DATA = await (await fetch('cards.json', { cache: 'no-cache' })).json();
      for (const c of DATA.cards) { byId.set(c.i.toUpperCase(), c); const k = normName(c.n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(c); }
      DeckCheck.setCards(DATA.cards); renderDc();
    } catch (e) { ui.data.textContent = "Couldn't load the card list (cards.json). Open this page from the Rift Scanner site."; return; }
    try {
      const u = await (await fetch('usage.json', { cache: 'no-cache' })).json();
      USAGE = { cur: parseUsage(u.cur), prev: u.prev ? parseUsage(u.prev) : null }; usageDay = u.fetched || '';
    } catch (e) { USAGE = null; }
    let d = null;
    try { const r = await fetch(PRICE_URL, { cache: 'no-cache' }); if (r.ok) { d = await r.json(); store.set('prices', { updated: d.updated, prices: d.prices }); } } catch (e) { /* offline */ }
    if (!d) d = store.get('prices', null);
    if (d) { PRICES = d.prices || {}; priceDate = d.updated || ''; }
    const w = x => `${x.set} (${x.decks.toLocaleString()} decks)`;
    ui.data.textContent = (USAGE ? `Play rates: ${w(USAGE.cur)}${USAGE.prev ? ' and ' + w(USAGE.prev) : ''}, BoundRift, ${usageDay}. ` : "Play rates: couldn't load, so nothing can count as meta. ") +
      (PRICES ? `Prices: ${priceDate} (one market price per printing; a foil common can be worth more). ` : "Prices: couldn't load, so nothing counts as valuable. ") +
      `Cards: ${DATA.cards.length.toLocaleString()} printings, snapshot ${DATA.fetched || ''}.`;
    for (const c of DATA.cards) byCode.set(c.c.split('/')[0].toUpperCase(), c);
    ui.qeSet.innerHTML = SET_ORDER.map((k, i) => `<option value="${k}">${i + 1} · ${k} · ${SET_NAMES[k]}</option>`).join('');
    ui.qeSet.value = S.qeSet; ui.qeSet.onchange = () => { setQeSet(ui.qeSet.value, true); render(); ui.qeIn.focus(); };
    setSearchHint(); renderSets();
    if (migrated) { coll.changes = (coll.changes || 0) + 1; store.set('coll', coll); renderSaveState();
      setTimeout(() => toast(`Merged ${migrated.boxes} boxes (Fury … Two-color${migrated.boxes > 7 ? ', Meta' : ''}) into ${migrated.name}: ${migrated.cards} cards. Save to file when you're happy with it.`, 8000), 600); }
    build(); render(); renderColl();
    { const l = boxCheck(), n = l ? l.reduce((a, x) => a + x.n, 0) : 0, sig = n + '|' + priceDate + '|' + usageDay;
      if (n && store.get('checkSeen', '') !== sig) { store.set('checkSeen', sig); setTimeout(() => toast(`Box check: ${n} card${n === 1 ? ' belongs' : 's belong'} in a different box now (prices or play rates changed). See the Collection tab.`, 7000), 800); } }
    const h = qeHist[0]; if (h && byId.get(h.id.toUpperCase())) qeShow(byId.get(h.id.toUpperCase()), h.foil, h.n); else renderQeLog();
    showTab(store.get('tab', 'sort'));
  }
  window.__sort = { normName: t => normName(t), inDeckN, listTotal, deckBoxes, pullCopies, proxyRest, proxyRows, proxyText, proxyTcgText, fillCopies, pullAll, fixAllProxies, deckStats, nameIndex, returnCopies, homeBox, saveColl, deckHist,  get rows() { return rows; }, csvFor, S, build, render, get over() { return over; }, get pulled() { return pulled; }, get coll() { return coll; }, get input() { return input; }, qeParse, numHits, tcgText: (d, w) => tcgText(d, w), boxCheck: () => boxCheck(), parseDeckText: (t, sd) => parseDeckText(t, sd) };
  boot();
})();
