/* Rift Scanner — Box sorter (sort.html). Runs on a computer.
   Sort tab: a session of cards (loaded from the phone app's CSV/backup, or typed in with Quick entry) is split into
   piles — Toploaders, Meta, Misc (runes, tokens, battlefields), Junk — with overrides, pulled ticks and a tick log.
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
  const DEF = { top: 20, metaTop: 50, play: 1, meta: 10, cap: 0, sort: 'set', view: 'list', hideDone: false, qeSet: 'RAD', sound: true };
  const S = Object.assign({}, DEF, store.get('settings', {}));
  if (!S.capV) { if (+S.cap === 3) S.cap = 0; S.capV = 2; } // 1.22: Meta keeps every copy by default (trade box)
  const DESTS = ['top', 'meta', 'rt', 'junk'];
  const KIND = { top: 'top', meta: 'meta', rt: 'misc', junk: 'junk' };            // session pile -> box kind
  const PILE = { top: 'Toploaders', meta: 'Meta', rt: 'Misc', junk: 'Junk' };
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
    toast(`Loaded ${names.reduce((a, x) => a + x.copies, 0)} cards from ${names.length} file${names.length > 1 ? 's' : ''}`);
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
        if (!card) { rows.push({ id: e.id, card: null, foil, n, name: e.name || e.id, dest: 'junk', label: 'Unknown ID', why: 'Not in the card list: check by hand', unknown: true, price: null }); continue; }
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
    for (const r of rows) { r.auto = r.dest; r.key = `${r.id}|${r.foil ? 'f' : 'n'}|${r.auto}`; r.dest = over[r.key] || r.auto; }
  }

  /* ---- page ---- */
  const ui = {
    load: $('#loadIn'), add: $('#addIn'), clear: $('#clearBtn'), files: $('#fileNote'), data: $('#dataNote'), summary: $('#summary'),
    groups: $('#groups'), empty: $('#empty'), search: $('#search'), sort: $('#sortSel'), rbBtn: $('#rbBtn'), putBtn: $('#putBtn'), toast: $('#toast'),
    prev: $('#preview'), rules: $('#rulesText'), drop: $('#drop'), lastTick: $('#lastTick'), logBtn: $('#logBtn'), logBox: $('#logBox'), logList: $('#logList')
  };
  let toastT = 0;
  function toast(msg, ms) { ui.toast.textContent = msg; ui.toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('on'), ms || 2600); }
  const imgUrl = c => c && c.m && DATA.img ? DATA.img + c.m + '?w=360' : '';
  const setIdx = c => c ? SET_ORDER.indexOf(c.s) : 99;
  const num = c => { const m = c && c.c.match(/-[A-Z]*(\d+)/); return m ? +m[1] : 9999; };
  const sorters = {
    set: (a, b) => (setIdx(a.card) - setIdx(b.card)) || (num(a.card) - num(b.card)) || a.id.localeCompare(b.id) || (b.foil - a.foil),
    name: (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id) || (b.foil - a.foil),
    price: (a, b) => ((b.price ?? -1) - (a.price ?? -1)) || a.name.localeCompare(b.name)
  };
  const GROUPS = [
    { d: 'top', title: () => dName('top'), sub: 'Pull these: toploader.' },
    { d: 'meta', title: () => dName('meta'), sub: 'Pull these: perfect fit + outer sleeve.' },
    { d: 'rt', title: () => dName('rt'), sub: 'Pull these: runes, tokens, and battlefields. Tokens in a penny sleeve, Showcase runes double-sleeved, basic runes loose.' },
    { d: 'junk', title: () => dName('junk'), sub: 'These stay in the box.', fold: true }
  ];
  const copies = list => list.reduce((a, r) => a + r.n, 0);
  const pulledOf = r => r.dest === 'junk' ? 0 : pulled[r.key] === true ? r.n : Math.max(0, Math.min(+pulled[r.key] || 0, r.n));
  const value = list => list.reduce((a, r) => a + (r.price || 0) * r.n, 0);
  let openJunk = store.get('openJunk', false);

  function rowHtml(r) {
    const c = r.card, code = c ? c.c : r.id, overridden = r.dest !== r.auto, pn = pulledOf(r), done = pn >= r.n, part = pn > 0 && !done;
    const opts = DESTS.map(d => `<option value="${d}"${d === r.dest ? ' selected' : ''}>${esc(dName(d))}</option>`).join('');
    const k = r.label.split(' ')[0].toLowerCase();
    return `<tr class="${done ? 'done' : ''}${part ? ' part' : ''}${overridden ? ' ovr' : ''}" data-key="${esc(r.key)}">
      <td class="ck"><input type="checkbox" class="pull" aria-label="Pulled all ${r.n}" ${done ? 'checked' : ''}${part ? ' data-part="1"' : ''}${r.dest === 'junk' ? ' style="visibility:hidden"' : ''}></td>
      <td class="th">${c && c.m ? `<img loading="lazy" alt="" onerror="this.style.visibility='hidden'" src="${esc(imgUrl(c))}" data-big="${esc(imgUrl(c))}">` : ''}</td>
      <td class="nm"><b>${esc(r.name)}</b>${r.foil ? ' <span class="foil" title="Foil">✦ foil</span>' : ''} <small>${esc(code)}${c ? ' · ' + esc(c.r) : ''}</small></td>
      <td class="qty">${r.n > 1 && r.dest !== 'junk' ? `<span class="step"><button class="pm" data-s="-1" aria-label="One fewer pulled"${pn ? '' : ' disabled'}>−</button><b>${pn}/${r.n}</b><button class="pm" data-s="1" aria-label="One more pulled"${done ? ' disabled' : ''}>+</button></span>` : '×' + r.n}</td>
      <td><span class="tag t-${esc(k)}">${esc(r.label)}</span></td>
      <td class="pr">${r.price != null ? money(r.price) : '<span class="mute">—</span>'}</td>
      <td class="why">${esc(r.why)}${overridden ? ` <button class="link reset" title="Back to ${esc(dName(r.auto))}">undo change</button>` : ''}</td>
      <td class="to"><select class="dest" aria-label="Goes to">${opts}</select></td>
    </tr>`;
  }
  // Grid view: one picture tile per row; click the picture to pull a copy (same rules as clicking a list row).
  function tileHtml(r) {
    const c = r.card, pn = pulledOf(r), done = pn >= r.n && r.dest !== 'junk', part = pn > 0 && !done, junk = r.dest === 'junk';
    const opts = DESTS.map(d => `<option value="${d}"${d === r.dest ? ' selected' : ''}>${esc(dName(d))}</option>`).join('');
    const badge = junk ? `×${r.n}` : r.n > 1 ? `${pn}/${r.n}` : (done ? '✓' : '');
    return `<div class="tile${done ? ' done' : ''}${part ? ' part' : ''}${junk ? ' stay' : ''}${r.dest !== r.auto ? ' ovr' : ''}" data-key="${esc(r.key)}" title="${esc(r.why)}">
      <div class="pic">${c && c.m ? `<img loading="lazy" alt="" onerror="this.style.visibility='hidden'" src="${esc(imgUrl(c))}">` : ''}<span class="ph">${esc(r.name)}</span>
        ${badge ? `<span class="badge">${badge}</span>` : ''}${r.foil ? '<span class="tfoil">✦</span>' : ''}${done ? '<span class="tick">✓</span>' : ''}</div>
      <div class="tn"><b>${esc(r.name)}</b><small>${esc(c ? c.c : r.id)}${r.price != null ? ' · ' + money(r.price) : ''}</small></div>
      <div class="tc">${r.n > 1 && !junk ? `<span class="step"><button class="pm" data-s="-1" aria-label="One fewer pulled"${pn ? '' : ' disabled'}>−</button><b>${pn}/${r.n}</b><button class="pm" data-s="1" aria-label="One more pulled"${done ? ' disabled' : ''}>+</button></span>` : ''}<select class="dest" aria-label="Goes to">${opts}</select></div>
    </div>`;
  }
  function render() {
    store.set('settings', S);
    ui.rules.innerHTML = `<li><b>Misc:</b> every rune, token, and battlefield (banned battlefields go to Junk; battlefields worth $${S.top} or more go to Toploaders).</li>
      <li><b>Meta:</b> played in at least ${S.play}% of tournament decks (Radiance or Vendetta), or from a set too new to have data. ${+S.cap > 0 ? 'Up to ' + S.cap + ' copies per card name, foils first.' : 'Every copy goes here (no copy limit).'}</li>
      <li><b>Toploaders:</b> anything else worth $${S.top} or more, and meta cards worth $${S.metaTop} or more${+S.metaTop > 0 ? '' : ' (off)'}.</li>
      <li><b>Junk:</b> everything else stays in the box, including every banned card (battlefields too) unless it's worth $${S.top} or more.</li>`;
    ui.files.textContent = files.length ? 'Loaded: ' + files.map(f => `${f.name} (${f.copies})`).join(', ') : '';
    const q = ui.search.value.trim().toLowerCase();
    const shown = rows.filter(r => (!q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) && !(S.hideDone && r.dest !== 'junk' && pulledOf(r) >= r.n));
    ui.empty.hidden = rows.length > 0; ui.rbBtn.disabled = ui.putBtn.disabled = !rows.length;
    ui.summary.innerHTML = rows.length ? GROUPS.map(g => { const l = rows.filter(r => r.dest === g.d); return `<a href="#g-${g.d}" class="sum s-${g.d}"><span>${esc(g.title())}</span><b>${copies(l)}</b><small>${money(value(l)) || '$0.00'}</small></a>`; }).join('') : '';
    const unknown = shown.filter(r => r.unknown);
    let html = '';
    if (unknown.length) html += `<section class="grp g-check"><header><h2>Check by hand <b>${copies(unknown)}</b></h2><p>These IDs aren't in the card list (maybe a newer set). They're put away in the box you pick.</p></header>${S.view === 'grid' ? `<div class="tiles">${unknown.sort(sorters[S.sort]).map(tileHtml).join('')}</div>` : `<table>${unknown.sort(sorters[S.sort]).map(rowHtml).join('')}</table>`}</section>`;
    for (const g of GROUPS) {
      const all = rows.filter(r => r.dest === g.d), list = shown.filter(r => r.dest === g.d && !r.unknown).sort(sorters[S.sort]);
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
        ? `${up ? 'Pulled' : 'Put back'} ${cardLabel(d.r)}${d.r.n > 1 ? ` (${d.to}/${d.r.n})` : ''} → ${dName(d.r.dest)}`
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
    ui.prev.src = img.dataset.big; ui.prev.hidden = false;
  });
  ui.groups.addEventListener('mouseleave', () => { ui.prev.hidden = true; });
  ui.logBtn.onclick = () => { ui.logBox.hidden = !ui.logBox.hidden; };
  document.addEventListener('click', e => {
    const u = e.target.closest('[data-undo]'); if (u) { undoTick(+u.dataset.undo); return; }
    if (!ui.logBox.hidden && !e.target.closest('#logBox, #logBtn')) ui.logBox.hidden = true;
  });
  ui.search.oninput = render;
  // Enter in the search box pulls one copy of the first card still to pull among the matches, then selects the
  // search text so you can type the next card straight away.
  ui.search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const el = [...ui.groups.querySelectorAll('[data-key]')].map(x => rows.find(r => r.key === x.dataset.key)).find(r => r && r.dest !== 'junk' && pulledOf(r) < r.n);
    if (!el) { toast(ui.search.value.trim() ? 'Nothing left to pull for that search' : 'Type a card name or ID first'); return; }
    tick([{ r: el, to: pulledOf(el) + 1 }]);
    toast(`Pulled ${el.name}${el.foil ? ' (foil)' : ''} → ${dName(el.dest)}${el.n > 1 ? ` · ${pulledOf(el)}/${el.n}` : ''}`);
    ui.search.select();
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
  for (const [id, k] of [['#sTop', 'top'], ['#sMetaTop', 'metaTop'], ['#sPlay', 'play'], ['#sMeta', 'meta'], ['#sCap', 'cap']]) {
    const el = $(id); el.value = S[k];
    el.onchange = () => { const v = parseFloat(el.value); S[k] = isFinite(v) && v >= 0 ? v : DEF[k]; el.value = S[k]; build(); render(); };
  }
  $('#resetSet').onclick = () => { Object.assign(S, DEF, { sort: S.sort, view: S.view, hideDone: S.hideDone, qeSet: S.qeSet, sound: S.sound, capV: 2 }); for (const [id, k] of [['#sTop', 'top'], ['#sMetaTop', 'metaTop'], ['#sPlay', 'play'], ['#sMeta', 'meta'], ['#sCap', 'cap']]) $(id).value = S[k]; build(); render(); };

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
  function chime(kind) { // 'top' | 'meta' | 'rt' | 'junk' | 'bad'
    if (!S.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (kind === 'top') { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.075, i === 3 ? 0.35 : 0.14, 0.2, 'sine')); tone(4186, 0.225, 0.3, 0.05, 'sine'); }
      else if (kind === 'meta') { tone(1319, 0, 0.12, 0.22, 'triangle'); tone(1760, 0.09, 0.18, 0.22, 'triangle'); }
      else if (kind === 'rt') { tone(784, 0, 0.07, 0.25, 'triangle'); tone(784, 0.1, 0.09, 0.25, 'triangle'); }
      else if (kind === 'bad') tone(330, 0, 0.25, 0.25, 'sawtooth');
      else tone(1175, 0, 0.12, 0.25, 'sine');
    } catch (e) { /* no audio */ }
  }


  /* ==== Collection: where every put-away card is ====
     coll = { v, boxes: [{id, kind: 'top'|'meta'|'misc'|'junk', name}], current: {kind: boxId}, items: {boxId: {'ID|f': n}},
              putaways: [{t, label, adds: [{box, key, n}], session}], nextId, changes (since last Save to file), savedAt } */
  const KIND_BASE = { top: 'Toploaders', misc: 'Misc', meta: 'Meta', junk: 'Junk' };
  const KINDS = ['top', 'meta', 'misc', 'junk'];
  function newColl() {
    const c = { v: 1, boxes: [], current: {}, items: {}, putaways: [], nextId: 1, changes: 0, savedAt: null };
    for (const k of ['top', 'misc', 'meta', 'junk']) addBox(c, k);
    return c;
  }
  function addBox(c, kind) {
    const n = c.boxes.filter(b => b.kind === kind).length + 1;
    const name = (kind === 'top' || kind === 'misc') && n === 1 ? KIND_BASE[kind] : `${KIND_BASE[kind]} ${n}`;
    const b = { id: 'b' + c.nextId++, kind, name };
    c.boxes.push(b); c.items[b.id] = {}; c.current[kind] = b.id; return b;
  }
  let coll = store.get('coll', null) || newColl();
  const boxById = id => coll.boxes.find(b => b.id === id);
  const boxCopies = id => Object.values(coll.items[id] || {}).reduce((a, n) => a + n, 0);
  const keyParts = k => { const i = k.lastIndexOf('|'); return { id: k.slice(0, i), foil: k.slice(i + 1) === 'f' }; };
  const boxValue = id => Object.entries(coll.items[id] || {}).reduce((a, [k, n]) => a + (priceOf(keyParts(k).id) || 0) * n, 0);
  function saveColl(changed) {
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
    if (note) note.innerHTML = 'Your collection is kept in this browser. <b>Save to file</b> downloads a copy (Firefox puts it in Downloads unless it asks where to save); <b>Open file</b> loads one back, for example after clearing Firefox data or on another computer.' + (coll.savedAt ? ` Last saved ${esc(when)}.` : ' Not saved to a file yet.');
  }

  /* ---- Put away: every copy in the session goes into the current box of its pile ---- */
  function putAway() {
    if (!rows.length) return;
    const by = {}; let total = 0, untick = 0;
    for (const r of rows) { by[r.dest] = (by[r.dest] || 0) + r.n; total += r.n; if (r.dest !== 'junk') untick += r.n - pulledOf(r); }
    const lines = DESTS.filter(d => by[d]).map(d => `${by[d]} → ${dName(d)}`).join(', ');
    if (!window.confirm(`Put away ${total} card${total === 1 ? '' : 's'}: ${lines}?` + (untick ? `\n\n${untick} card${untick === 1 ? '' : 's'} to pull ${untick === 1 ? "isn't" : "aren't"} ticked yet.` : '') + '\n\nThis records them in your collection and starts a new session (Undo last put away can reverse it).')) return;
    const adds = [];
    for (const r of rows) {
      const box = coll.current[KIND[r.dest]], key = `${r.id}|${r.foil ? 'f' : 'n'}`;
      coll.items[box][key] = (coll.items[box][key] || 0) + r.n; adds.push({ box, key, n: r.n });
      if (!r.card) { coll.names = coll.names || {}; coll.names[r.id] = r.name; } // keep names of IDs that aren't in the card list
    }
    coll.putaways.unshift({ t: Date.now(), label: `${total} cards: ${lines}`, adds, session: { input, files, over } });
    coll.putaways = coll.putaways.slice(0, 20);
    saveColl(true);
    input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); qeHist = []; store.set('qehist', qeHist);
    saveList(); build(); render(); renderColl(); qeShow(null);
    toast(`Put away ${total} cards: ${lines}`, 5000);
  }
  function undoPutAway() {
    const e = coll.putaways[0]; if (!e) return;
    if (!window.confirm(`Undo the last put away (${e.label})? The cards come out of their boxes` + (input.length ? '.' : ' and back into the session.'))) return;
    for (const a of e.adds) { const m = coll.items[a.box]; if (!m) continue; m[a.key] = (m[a.key] || 0) - a.n; if (m[a.key] <= 0) delete m[a.key]; }
    coll.putaways.shift();
    if (!input.length && e.session) { input = e.session.input || []; files = e.session.files || []; over = e.session.over || {}; pulled = {}; saveList(); build(); }
    saveColl(true); render(); renderColl(); toast('Put away undone');
  }

  /* ---- Collection tab ---- */
  let openBox = store.get('openBox', null);
  const kindOfBox = id => (boxById(id) || {}).kind;
  function renderColl() {
    if (!coll) return;
    renderSaveState();
    $('#undoPut').disabled = !coll.putaways.length;
    $('#undoPut').title = coll.putaways.length ? 'Undo: ' + coll.putaways[0].label : '';
    let html = '';
    for (const k of KINDS) {
      const list = coll.boxes.filter(b => b.kind === k);
      const cnt = id => { const n = boxCopies(id); return `${n.toLocaleString()} card${n === 1 ? '' : 's'}`; };
      html += `<div class="kcol k-${k}"><div class="kind"><span class="dot" style="background:var(--c)"></span><h3>${KIND_BASE[k]}</h3><button class="nextBox" data-kind="${k}" title="Start ${KIND_BASE[k]} ${list.length + 1}: new ${KIND_BASE[k]} cards go there">+ Next box</button></div><div class="boxList">` +
        list.slice().reverse().map(b => `<button class="box k-${k}${openBox === b.id ? ' sel' : ''}" data-box="${b.id}">${coll.current[k] === b.id ? '<em>New cards go here</em>' : ''}<b>${esc(b.name)}</b><span>${cnt(b.id)} · ${money(boxValue(b.id)) || '$0.00'}</span></button>`).join('') + '</div></div>';
    }
    $('#boxes').innerHTML = html;
    // where-is search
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
        (list.length ? `<table>${list.slice(0, 200).map(h => `<tr><td class="th">${h.card && h.card.m ? `<img loading="lazy" alt="" onerror="this.style.visibility='hidden'" src="${esc(imgUrl(h.card))}" data-big="${esc(imgUrl(h.card))}">` : ''}</td>
          <td class="nm"><b>${esc(h.name)}</b>${h.foil ? ' <span class="foil">✦ foil</span>' : ''} <small>${esc(h.card ? h.card.c : h.id)}</small></td>
          <td>${h.where.map(w => `<span class="bx k-${w.b.kind}">${esc(w.b.name)} ×${w.n}</span>`).join('')}</td>
          <td class="pr">${money(priceOf(h.id))}</td></tr>`).join('')}</table>` : '') + '</div>';
    } else $('#cResults').innerHTML = '';
    // one box's contents
    const b = openBox && boxById(openBox);
    if (!b) { $('#boxView').innerHTML = ''; return; }
    const items = Object.entries(coll.items[b.id]).map(([k, n]) => { const { id, foil } = keyParts(k), card = byId.get(id.toUpperCase()); return { k, id, foil, n, card, name: card ? card.n : (coll.names && coll.names[id]) || id, price: priceOf(id) }; })
      .sort((x, y) => (setIdx(x.card) - setIdx(y.card)) || (num(x.card) - num(y.card)) || x.id.localeCompare(y.id) || (y.foil - x.foil));
    const others = coll.boxes.filter(o => o.id !== b.id);
    $('#boxView').innerHTML = `<div class="bv k-${b.kind}"><header><h2>${esc(b.name)} <span class="mute">· ${boxCopies(b.id)} card${boxCopies(b.id) === 1 ? '' : 's'} · ${money(boxValue(b.id)) || '$0.00'}</span></h2>
      <input type="text" id="boxName" value="${esc(b.name)}" aria-label="Box name"><button id="boxRename">Rename</button>
      ${coll.current[b.kind] === b.id ? '<span class="mute">New cards go here</span>' : `<button id="boxCurrent">Put new ${KIND_BASE[b.kind]} cards here</button>`}
      ${boxCopies(b.id) ? '' : '<button id="boxDelete">Delete empty box</button>'}<button id="boxClose">Close</button></header>
      ${items.length ? `<table>${items.map(it => `<tr data-ck="${esc(it.k)}"><td class="th">${it.card && it.card.m ? `<img loading="lazy" alt="" onerror="this.style.visibility='hidden'" src="${esc(imgUrl(it.card))}" data-big="${esc(imgUrl(it.card))}">` : ''}</td>
        <td class="nm"><b>${esc(it.name)}</b>${it.foil ? ' <span class="foil">✦ foil</span>' : ''} <small>${esc(it.card ? it.card.c : it.id)}${it.card ? ' · ' + esc(it.card.r) : ''}</small></td>
        <td class="qty">×${it.n}</td><td class="pr">${money(it.price)}</td>
        <td><button class="rm1" title="Remove one copy from the collection (sold, traded, lost)">− 1</button></td>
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
    else if (t.id === 'boxDelete') { if (boxCopies(b.id) || coll.current[b.kind] === b.id && coll.boxes.filter(x => x.kind === b.kind).length === 1) { toast("Can't delete the only box of its kind"); return; }
      coll.boxes = coll.boxes.filter(x => x.id !== b.id); delete coll.items[b.id];
      if (coll.current[b.kind] === b.id) coll.current[b.kind] = coll.boxes.filter(x => x.kind === b.kind).slice(-1)[0].id;
      openBox = null; saveColl(true); render(); renderColl(); }
    else if (t.classList.contains('rm1')) { const k = t.closest('tr').dataset.ck, m = coll.items[b.id]; m[k]--; if (m[k] <= 0) delete m[k]; saveColl(true); renderColl(); }
  });
  $('#boxView').addEventListener('change', e => {
    const b = boxById(openBox); if (!b || !e.target.classList.contains('mvSel') || !e.target.value) return;
    const k = e.target.closest('tr').dataset.ck, to = e.target.value, n = coll.items[b.id][k];
    coll.items[to][k] = (coll.items[to][k] || 0) + n; delete coll.items[b.id][k];
    saveColl(true); renderColl(); toast(`Moved ${n} to ${boxById(to).name}`);
  });
  $('#boxView').addEventListener('keydown', e => { if (e.target.id === 'boxName' && e.key === 'Enter') $('#boxRename').click(); });
  for (const id of ['#cResults', '#boxView']) {
    $(id).addEventListener('mouseover', e => { const img = e.target.closest('img[data-big]'); if (!img) { ui.prev.hidden = true; return; } ui.prev.src = img.dataset.big; ui.prev.hidden = false; });
    $(id).addEventListener('mouseleave', () => { ui.prev.hidden = true; });
  }
  $('#cSearch').oninput = renderColl;
  $('#undoPut').onclick = undoPutAway;
  ui.putBtn.onclick = putAway;
  // files: the whole collection as JSON (Firefox can't write to a file on its own, so Save downloads a copy)
  $('#saveBtn').onclick = () => {
    coll.changes = 0; coll.savedAt = Date.now(); store.set('coll', coll);
    saveBlob(JSON.stringify({ app: 'rift-box-collection', version: 1, saved: new Date().toISOString(), coll }, null, 1), `rift-collection-${stamp()}.json`, 'application/json');
    renderSaveState(); toast('Collection saved to a file');
  };
  $('#openIn').onchange = async () => {
    const f = $('#openIn').files[0]; $('#openIn').value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.app !== 'rift-box-collection' || !d.coll || !Array.isArray(d.coll.boxes)) throw new Error("isn't a collection file from this page");
      const total = d.coll.boxes.reduce((a, b) => a + Object.values(d.coll.items[b.id] || {}).reduce((x, n) => x + n, 0), 0);
      if (!window.confirm(`Replace the collection in this browser with ${f.name} (${d.coll.boxes.length} boxes, ${total} cards, saved ${new Date(d.saved).toLocaleString()})?`)) return;
      coll = d.coll; coll.changes = 0; coll.savedAt = Date.parse(d.saved) || Date.now(); openBox = null;
      store.set('coll', coll); render(); renderColl(); toast(`Opened ${f.name}`);
    } catch (err) { toast(f.name + ' ' + err.message, 6000); }
  };
  function collCopies() { const out = []; for (const b of coll.boxes) for (const [k, n] of Object.entries(coll.items[b.id])) { const { id, foil } = keyParts(k); out.push({ id, foil, n, box: b }); } return out; }
  $('#cRbBtn').onclick = () => {
    if ($('#cRbWhat').value === 'last') {
      const e = coll.putaways[0]; if (!e) { toast('Nothing put away yet'); return; }
      saveBlob(rbCsv(e.adds.map(a => Object.assign(keyParts(a.key), { n: a.n }))), `riftbound-putaway-${stamp()}.csv`);
    } else saveBlob(rbCsv(collCopies()), `riftbound-collection-${stamp()}.csv`);
  };
  $('#whereBtn').onclick = () => {
    const list = collCopies().sort((a, b) => a.box.name.localeCompare(b.box.name, 'en', { numeric: true }) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    const lines = ['Box,CardId,Name,Set,Foil,Copies,Price'].concat(list.map(c => { const card = byId.get(c.id.toUpperCase()), p = priceOf(c.id); return [csvQ(c.box.name), c.id, csvQ(card ? card.n : (coll.names && coll.names[c.id]) || c.id), csvQ(setNameOf(card ? card.s : '')), c.foil ? 'yes' : 'no', c.n, p != null ? p.toFixed(2) : ''].join(','); }));
    saveBlob(lines.join('\n') + '\n', `rift-where-${stamp()}.csv`);
  };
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
  let byCode = new Map();       // 'OGN-247', 'OGN-007A', 'OGN-307*', 'UNL-T01' -> card
  let qeHist = store.get('qehist', []); // [{id, foil, n, t, dest}] newest first, for Undo last and the little log
  function qeParse(text) {
    const out = [], errs = [];
    let set = S.qeSet;
    for (const raw of text.trim().split(/[\s,;]+/).filter(Boolean)) {
      const tk = raw.toLowerCase();
      const cnt = tk.match(/^[x*](\d+)$/);
      if (cnt) { if (out.length) out[out.length - 1].n = Math.max(1, +cnt[1]); else errs.push(raw); continue; }
      if (/^[a-z]{3}$/.test(tk) && SET_ORDER.includes(tk.toUpperCase())) { set = tk.toUpperCase(); continue; }
      const sn = tk.match(/^\/(\d)$/); // "/6" = the 6th set in the menu
      if (sn) { const k = SET_ORDER[+sn[1] - 1]; if (k) set = k; else errs.push(raw); continue; }
      const m = tk.match(/^(?:([a-z]{3})-?)?(f|\+)?(sp|t|r)?(\d{1,3})(a|\.|s|\*(?!\d)|\/(?!\d))?(?:\/\d+)?(f|\+)?(?:[x*](\d+))?$/);
      if (!m) { errs.push(raw); continue; }
      const st = m[1] ? m[1].toUpperCase() : set;
      if (m[1] && !SET_ORDER.includes(st)) { errs.push(raw); continue; }
      if (m[1]) set = st;
      const pfx = (m[3] || '').toUpperCase(), suf = m[5] ? (m[5] === 'a' || m[5] === '.' ? 'A' : '*') : '';
      let card = null;
      for (const w of [3, 2, 1]) { card = byCode.get(`${st}-${pfx}${m[4].padStart(w, '0')}${suf}`); if (card) break; }
      if (!card) { errs.push(raw); continue; }
      const foil = card.f === 'f' ? true : card.f === 'n' ? false : !!(m[2] || m[6] || $('#qeFoil').checked);
      out.push({ card, foil, n: m[7] ? Math.max(1, +m[7]) : 1 });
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
    if (err) { nm.textContent = err; nm.className = 'qeName err'; pile.hidden = true; meta.textContent = ''; chime('bad'); renderQeLog(); return; }
    if (!card) { img.hidden = true; ph.hidden = false; pile.hidden = true; nm.textContent = ''; meta.textContent = ''; renderQeLog(); return; }
    const r = rows.filter(y => y.id === card.i && y.foil === foil).pop(), d = r ? r.dest : 'junk';
    if (card.m && DATA.img) { img.src = DATA.img + card.m + '?w=480'; img.hidden = false; ph.hidden = true; } else { img.hidden = true; ph.hidden = false; ph.textContent = card.n; }
    pile.className = 'pile pile-' + d; pile.hidden = false;
    $('#qePileName').textContent = PILE[d]; $('#qePileBox').textContent = '→ ' + dName(d);
    nm.className = 'qeName'; nm.textContent = `${card.n}${foil ? ' ✦' : ''}${n > 1 ? ' ×' + n : ''}`;
    const p = priceOf(card.i);
    meta.textContent = `${card.c} · ${card.r}${p != null ? ' · ' + money(p) : ''}${r ? ' · ' + r.why : ''}`;
    chime(d); renderQeLog();
  }
  function renderQeLog() {
    $('#qeUndo').disabled = !qeHist.length;
    $('#qeLog').innerHTML = qeHist.slice(0, 8).map(h => { const c = byId.get(h.id.toUpperCase()); return `<li><span class="d d-${h.dest}"></span><span>${esc(c ? c.n : h.id)}${h.foil ? ' ✦' : ''}${h.n > 1 ? ' ×' + h.n : ''}</span><small>${esc(c ? c.c : h.id)} → ${esc(dName(h.dest))}</small></li>`; }).join('');
  }
  function qeUndo() {
    const h = qeHist.shift(); if (!h) return;
    const e = input.find(x => x.id === h.id);
    if (e) { if (h.foil) e.foil = Math.max(0, e.foil - h.n); else e.normal = Math.max(0, e.normal - h.n); if (!e.normal && !e.foil) input = input.filter(x => x !== e); }
    const typed = files.find(f => f.name === 'Typed in'); if (typed) { typed.copies -= h.n; if (typed.copies <= 0) files = files.filter(f => f !== typed); }
    store.set('qehist', qeHist); saveList(); build(); render();
    const c = byId.get(h.id.toUpperCase()); toast(`Removed ${c ? c.n : h.id}${h.n > 1 ? ' ×' + h.n : ''}`);
    const prev = qeHist[0]; prev ? qeShow(byId.get(prev.id.toUpperCase()), prev.foil, prev.n) : qeShow(null);
    ui.qeIn.focus();
  }
  ui.qeIn.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const text = ui.qeIn.value;
    if (text.trim() === '-') { ui.qeIn.value = ''; qeUndo(); return; }
    if (!text.trim()) { const h = qeHist[0]; if (h) qeAdd([{ card: byId.get(h.id.toUpperCase()), foil: h.foil, n: 1 }]); return; }
    const { out, errs, set } = qeParse(text);
    if (set !== S.qeSet) { S.qeSet = set; ui.qeSet.value = set; store.set('settings', S); }
    if (out.length) qeAdd(out);
    if (errs.length) { qeShow(null, false, 1, `Not found in ${SET_NAMES[S.qeSet] || S.qeSet}: ${errs.join(', ')}`); ui.qeIn.value = errs.join(' '); ui.qeIn.select(); }
    else { ui.qeIn.value = ''; if (!out.length) toast('Set: ' + S.qeSet + ' · ' + (SET_NAMES[S.qeSet] || S.qeSet)); }
  });
  ui.qeIn.addEventListener('paste', () => setTimeout(() => { if (/\n/.test(ui.qeIn.value)) ui.qeIn.value = ui.qeIn.value.replace(/\s+/g, ' '); }, 0));
  $('#qeUndo').onclick = qeUndo;
  $('#qeSound').checked = !!S.sound; $('#qeSound').onchange = () => { S.sound = $('#qeSound').checked; store.set('settings', S); };

  /* ---- version: same number as the phone app; a newer one on the site shows a reload button ---- */
  const SORT_VERSION = '1.24';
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
  async function boot() {
    try {
      DATA = await (await fetch('cards.json')).json();
      for (const c of DATA.cards) { byId.set(c.i.toUpperCase(), c); const k = normName(c.n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(c); }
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
    ui.qeSet.value = S.qeSet; ui.qeSet.onchange = () => { S.qeSet = ui.qeSet.value; store.set('settings', S); ui.qeIn.focus(); };
    build(); render(); renderColl();
    const h = qeHist[0]; if (h && byId.get(h.id.toUpperCase())) qeShow(byId.get(h.id.toUpperCase()), h.foil, h.n); else renderQeLog();
    showTab(store.get('tab', 'sort'));
  }
  window.__sort = { get rows() { return rows; }, csvFor, S, build, render, get over() { return over; }, get pulled() { return pulled; }, get coll() { return coll; }, get input() { return input; }, qeParse };
  boot();
})();
