/* Rift Scanner — Box sorter (sort.html). Runs on a computer.
   Load the CSV (or backup) that the phone app exports; this page works out which cards to pull from the box
   (Toploaders, Meta 1, Misc = runes, tokens and battlefields; everything else stays as Junk 1), lets you override any card, tick cards
   off as you pull them, and downloads one riftbound.gg CSV per binder.
   The meta / junk rules mirror classify() in app.js (same cards.json, usage.json, price file, ban list). */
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
  const DEF = { top: 20, metaTop: 50, play: 1, meta: 10, cap: 0, nTop: 'Toploaders', nMeta: 'Meta 1', nRt: 'Misc', nJunk: 'Junk 1', sort: 'set', view: 'list', hideDone: false };
  const S = Object.assign({}, DEF, store.get('settings', {}));
  if (S.nRt === 'Runes & tokens') S.nRt = 'Misc'; // 1.14: the runes & tokens box also holds battlefields now
  if (!S.capV) { if (+S.cap === 3) S.cap = 0; S.capV = 2; } // 1.22: Meta keeps every copy by default (trade box)
  const DESTS = ['top', 'meta', 'rt', 'junk'];
  const dName = d => ({ top: S.nTop, meta: S.nMeta, rt: S.nRt, junk: S.nJunk }[d]);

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
    if (!add) { input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); }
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
        const spill = Object.assign({}, r, { n: extra, dest: rich ? 'top' : 'junk', why: `${r.label}; copy beyond ${S.cap} in ${S.nMeta}` + (rich ? `, ${money(r.price)} ≥ $${S.top}` : ''), extra: true });
        if (keep) { r.n = keep; rows.push(spill); } else Object.assign(r, spill);
      }
    }
    for (const r of rows) { r.auto = r.dest; r.key = `${r.id}|${r.foil ? 'f' : 'n'}|${r.auto}`; r.dest = over[r.key] || r.auto; }
  }

  /* ---- page ---- */
  const ui = {
    load: $('#loadIn'), add: $('#addIn'), clear: $('#clearBtn'), files: $('#fileNote'), data: $('#dataNote'), summary: $('#summary'),
    groups: $('#groups'), empty: $('#empty'), search: $('#search'), sort: $('#sortSel'), allBtn: $('#allBtn'), toast: $('#toast'),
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
    { d: 'top', title: () => S.nTop, sub: 'Pull these: toploader.' },
    { d: 'meta', title: () => S.nMeta, sub: 'Pull these: perfect fit + outer sleeve.' },
    { d: 'rt', title: () => S.nRt, sub: 'Pull these: runes, tokens, and battlefields. Tokens in a penny sleeve, Showcase runes double-sleeved, basic runes loose.' },
    { d: 'junk', title: () => S.nJunk, sub: 'These stay in the box.', fold: true }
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
    ui.rules.innerHTML = `<li><b>${esc(S.nRt)}:</b> every rune, token, and battlefield (banned battlefields go to ${esc(S.nJunk)}; battlefields worth $${S.top} or more go to ${esc(S.nTop)}).</li>
      <li><b>${esc(S.nMeta)}:</b> played in at least ${S.play}% of tournament decks (Radiance or Vendetta), or from a set too new to have data. ${+S.cap > 0 ? 'Up to ' + S.cap + ' copies per card name, foils first.' : 'Every copy goes here (no copy limit).'}</li>
      <li><b>${esc(S.nTop)}:</b> anything else worth $${S.top} or more, and meta cards worth $${S.metaTop} or more${+S.metaTop > 0 ? '' : ' (off)'}.</li>
      <li><b>${esc(S.nJunk)}:</b> everything else stays in the box, including every banned card (battlefields too) unless it's worth $${S.top} or more.</li>`;
    ui.files.textContent = files.length ? 'Loaded: ' + files.map(f => `${f.name} (${f.copies})`).join(', ') : '';
    const q = ui.search.value.trim().toLowerCase();
    const shown = rows.filter(r => (!q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) && !(S.hideDone && r.dest !== 'junk' && pulledOf(r) >= r.n));
    ui.empty.hidden = rows.length > 0; ui.allBtn.disabled = !rows.length;
    ui.summary.innerHTML = rows.length ? GROUPS.map(g => { const l = rows.filter(r => r.dest === g.d); return `<a href="#g-${g.d}" class="sum s-${g.d}"><span>${esc(g.title())}</span><b>${copies(l)}</b><small>${money(value(l)) || '$0.00'}</small></a>`; }).join('') : '';
    const unknown = shown.filter(r => r.unknown);
    let html = '';
    if (unknown.length) html += `<section class="grp g-check"><header><h2>Check by hand <b>${copies(unknown)}</b></h2><p>These IDs aren't in the card list (maybe a newer set). They export with the binder you pick.</p></header>${S.view === 'grid' ? `<div class="tiles">${unknown.sort(sorters[S.sort]).map(tileHtml).join('')}</div>` : `<table>${unknown.sort(sorters[S.sort]).map(rowHtml).join('')}</table>`}</section>`;
    for (const g of GROUPS) {
      const all = rows.filter(r => r.dest === g.d), list = shown.filter(r => r.dest === g.d && !r.unknown).sort(sorters[S.sort]);
      const n = copies(all), np = all.reduce((a, r) => a + pulledOf(r), 0);
      const open = !g.fold || openJunk || q;
      html += `<section class="grp g-${g.d}" id="g-${g.d}"><header>
        <h2>${esc(g.title())} <b>${n}</b>${g.fold ? '' : `<span class="prog">${np} of ${n} pulled</span>`}</h2>
        <p>${esc(g.sub)}</p>
        <div class="gbtns">${!g.fold && n ? `<button class="tickAll" data-d="${g.d}">${np >= n ? 'Untick all' : 'Tick all'}</button>` : ''}${g.fold && list.length ? `<button class="fold">${open ? 'Hide' : 'Show'} ${list.length} ${S.view === 'grid' ? 'cards' : 'rows'}</button>` : ''}<button class="dl" data-d="${g.d}"${n ? '' : ' disabled'}>Download ${esc(g.title())} CSV</button></div>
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
    else if (t.classList.contains('dl')) download(t.dataset.d);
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
    if (!input.length || !window.confirm('Clear the loaded list, ticks, and changes?')) return;
    input = []; files = []; over = {}; pulled = {}; tickLog = []; store.set('ticklog', tickLog); saveList(); build(); render();
  };
  ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); ui.drop.classList.add('on'); }));
  ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) ui.drop.classList.remove('on'); }));
  document.addEventListener('drop', e => { const f = [...(e.dataTransfer && e.dataTransfer.files || [])]; if (!f.length) return; loadFiles(f, input.length > 0 ? !window.confirm('Replace the current list with these files? (Cancel adds them to it instead.)') : false); });
  for (const [id, k] of [['#sTop', 'top'], ['#sMetaTop', 'metaTop'], ['#sPlay', 'play'], ['#sMeta', 'meta'], ['#sCap', 'cap']]) {
    const el = $(id); el.value = S[k];
    el.onchange = () => { const v = parseFloat(el.value); S[k] = isFinite(v) && v >= 0 ? v : DEF[k]; el.value = S[k]; build(); render(); };
  }
  for (const [id, k] of [['#nTop', 'nTop'], ['#nMeta', 'nMeta'], ['#nRt', 'nRt'], ['#nJunk', 'nJunk']]) {
    const el = $(id); el.value = S[k];
    el.onchange = () => { S[k] = el.value.trim() || DEF[k]; el.value = S[k]; build(); render(); };
  }
  $('#resetSet').onclick = () => { Object.assign(S, DEF, { sort: S.sort, view: S.view, hideDone: S.hideDone, capV: 2 }); for (const [id, k] of [['#sTop', 'top'], ['#sMetaTop', 'metaTop'], ['#sPlay', 'play'], ['#sMeta', 'meta'], ['#sCap', 'cap'], ['#nTop', 'nTop'], ['#nMeta', 'nMeta'], ['#nRt', 'nRt'], ['#nJunk', 'nJunk']]) $(id).value = S[k]; build(); render(); };

  /* ---- export (same CSV the phone app makes: CardId,Normal,Foil,Name,Set) ---- */
  function csvFor(d) {
    const q = s => '"' + String(s).replace(/"/g, '""') + '"';
    const setName = id => (DATA.sets.find(s => s.id === id) || {}).name || id || '';
    const m = new Map();
    for (const r of rows) {
      if (r.dest !== d) continue;
      const e = m.get(r.id) || { id: r.id, normal: 0, foil: 0, name: r.name, set: r.card ? r.card.s : '' };
      if (r.foil) e.foil += r.n; else e.normal += r.n; m.set(r.id, e);
    }
    const list = [...m.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    return ['CardId,Normal,Foil,Name,Set'].concat(list.map(e => [e.id, e.normal, e.foil, q(e.name), q(setName(e.set))].join(','))).join('\n') + '\n';
  }
  const fname = d => 'riftbound-' + dName(d).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.csv';
  function download(d) {
    const url = URL.createObjectURL(new Blob([csvFor(d)], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = fname(d); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  ui.allBtn.onclick = async () => { for (const d of DESTS) if (rows.some(r => r.dest === d)) { download(d); await new Promise(r => setTimeout(r, 400)); } };

  /* ---- version: same number as the phone app; a newer one on the site shows a reload button ---- */
  const SORT_VERSION = '1.22';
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
    build(); render();
  }
  window.__sort = { get rows() { return rows; }, csvFor, S, build, render, get over() { return over; }, get pulled() { return pulled; } };
  boot();
})();
