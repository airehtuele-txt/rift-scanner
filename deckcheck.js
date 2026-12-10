/* Deck check (v1.44), shared by the phone scanner (index.html) and the box sorter (sort.html).
   You pick a deck list (a deck saved in the collection file, or a pasted decklist), then scan or type the cards that are
   physically in the deck. The check says what's missing. Nothing here touches binders or the collection.
   - Cards match by name, so any printing counts (and every basic rune of one colour is the same card).
   - Copies fill the main deck first, then the sideboard; anything past the list is "extra".
   - Proxies (saved decks only): a slot short of real cards that the deck has a proxy for shows as "proxy", not missing.
     A scanned proxy simply counts as a copy. */
(function () {
  'use strict';
  const norm = s => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let BYID = new Map(), NAMES = new Map(), TIGHT = new Map();
  function setCards(cards) {
    BYID = new Map(); NAMES = new Map(); TIGHT = new Map();
    for (const c of cards || []) { BYID.set(c.i.toUpperCase(), c); const k = norm(c.n); if (!NAMES.has(k)) NAMES.set(k, []); NAMES.get(k).push(c); TIGHT.set(k.replace(/ /g, ''), k); }
  }
  const ready = () => BYID.size > 0;
  const cardById = id => BYID.get(String(id || '').toUpperCase()) || null;
  // the plain printing of a name (not an alt art, Showcase or signature version) for its picture
  const plain = list => list.find(c => c.r !== 'Showcase' && /\d$/.test(c.i)) || list.find(c => c.r !== 'Showcase') || list[0];
  function fromCode(t) {
    const m = String(t).match(/\b([A-Z]{3})-((?:R|SP|T)?\d{1,3}[a-c]?(?:-STAR)?)\b/i) || String(t).match(/\(([A-Z]{3})\)\s*#?((?:R|SP|T)?\d{1,3}[a-c]?)\b/i);
    if (!m) return null;
    const set = m[1].toUpperCase(), p = m[2].match(/^(R|SP|T)?(\d+)([a-c]?)(-STAR)?$/i); if (!p) return null;
    const pre = (p[1] || '').toUpperCase(), suf = p[3] || '', star = p[4] ? '-STAR' : '';
    for (const w of [3, 2, 1, 0]) { const c = cardById(`${set}-${pre}${w ? p[2].padStart(w, '0') : p[2]}${suf}${star}`); if (c) return c; }
    return null;
  }
  function fromName(nm) {
    const k = norm(String(nm).replace(/\s*\([^)]*\)\s*\S*$/, '').replace(/\s+[A-Z]{3}-[A-Z]{0,2}\d+\S*$/i, ''));
    if (!k) return null;
    if (NAMES.has(k)) return plain(NAMES.get(k));
    const t = TIGHT.get(k.replace(/ /g, '')); if (t) return plain(NAMES.get(t)); // "Tide Turner" → Tideturner
    // signature spells: lists say "Icathian Rain", the card is "Icathian Rain - Kai'Sa"
    if (k.length > 3) { const m = [...NAMES.keys()].filter(x => x.startsWith(k + ' ')); if (m.length === 1) return plain(NAMES.get(m[0])); }
    return null;
  }
  const find = text => fromCode(text) || fromName(text);

  /* A pasted decklist: "3 Card Name", "Card Name x3", "1x OGN-039", section headers (Legend:, Champion:, Main Deck:,
     Battlefields:, Runes:, Sideboard:). Lines it can't read come back in bad. */
  function parse(text) {
    const map = new Map(), bad = []; let side = false, champNext = false, champ = null;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.replace(/\t/g, ' ').trim();
      if (!line || /^(\/\/|#)/.test(line)) continue;
      if (/^side\s*-?\s*(board|deck)\b/i.test(line) && !/^\d/.test(line)) { side = true; continue; }
      if (/:\s*(\(\d+\))?$/.test(line) || /^(main\s*deck|deck|legend|champion|chosen champion|runes?|battlefields?)\s*(\(\d+\))?$/i.test(line)) {
        side = false; champNext = /^(chosen\s+)?champion\b/i.test(line); continue; // the card under "Champion:" is the chosen champion
      }
      let n = 1, rest = line, m;
      if ((m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/i))) { n = +m[1]; rest = m[2]; }
      else if ((m = line.match(/^(.+?)\s+[x×](\d+)$/i))) { rest = m[1]; n = +m[2]; }
      const card = find(rest);
      if (!card) { bad.push(line); continue; }
      const key = norm(card.n), mk = key + (side ? '#side' : '');
      const e = map.get(mk) || { key, name: card.n, id: card.i, n: 0, side };
      e.n += n; map.set(mk, e);
      if (champNext && !champ && !side) champ = key; champNext = false;
    }
    return { entries: [...map.values()], bad, champ };
  }
  /* Many cards at once, for typing or pasting what's in a deck: one per line or separated by commas, each with an
     optional count ("3 Defy", "Defy x3"). Names that contain a comma ("Orianna, Exquisite") are joined back up.
     Returns card ids (one per copy) and the parts it couldn't read. */
  function parseMany(text) {
    const toks = String(text || '').split(/[\n,;]+/).map(t => t.trim()).filter(Boolean), ids = [], bad = [];
    const one = t => { let n = 1, rest = t, m; if ((m = t.match(/^(\d+)\s*[x×]?\s+(.+)$/i))) { n = +m[1]; rest = m[2]; } else if ((m = t.match(/^(.+?)\s+[x×](\d+)$/i))) { rest = m[1]; n = +m[2]; } return { n, card: find(rest) }; };
    for (let i = 0; i < toks.length; i++) {
      if (i + 1 < toks.length && !/^\d/.test(toks[i + 1])) { const j = one(toks[i] + ' ' + toks[i + 1]); if (j.card && norm(j.card.n) === norm((toks[i] + ' ' + toks[i + 1]).replace(/^\d+\s*[x×]?\s+/i, ''))) { for (let k = 0; k < j.n; k++) ids.push(j.card.i); i++; continue; } }
      const r = one(toks[i]);
      if (r.card) for (let k = 0; k < r.n; k++) ids.push(r.card.i); else bad.push(toks[i]);
    }
    return { ids, bad };
  }
  /* A deck saved by the box sorter: box.list {key: {name, n, id, side}}, box.proxy {name key: copies}. */
  function fromDeck(box) {
    const entries = [], map = new Map();
    for (const v of Object.values(box.list || {})) {
      const key = norm(v.name), mk = key + (v.side ? '#side' : '');
      const e = map.get(mk) || { key, name: v.name, id: v.id || null, n: 0, side: !!v.side };
      e.n += +v.n || 0; map.set(mk, e);
    }
    for (const e of map.values()) if (e.n > 0) entries.push(e);
    const proxy = {};
    for (const [k, n] of Object.entries(box.proxy || {})) { const kk = norm(k.replace(/#side$/, '')); proxy[kk] = (proxy[kk] || 0) + (+n || 0); }
    return { name: box.name, boxId: box.id, entries, proxy };
  }
  /* scans: array of card ids (one per copy) → rows per name, plus totals */
  function compute(list, scans) {
    const got = new Map(), ids = new Map();
    for (const id of scans || []) { const c = cardById(id); if (!c) continue; const k = norm(c.n); got.set(k, (got.get(k) || 0) + 1); if (!ids.has(k)) ids.set(k, c); }
    const byKey = new Map();
    for (const e of list.entries) {
      const r = byKey.get(e.key) || { key: e.key, name: e.name, id: e.id, main: 0, side: 0 };
      if (e.side) r.side += e.n; else r.main += e.n;
      if (!r.id && e.id) r.id = e.id;
      byKey.set(e.key, r);
    }
    const rows = [], tot = { want: 0, main: 0, side: 0, have: 0, px: 0, miss: 0, extra: 0, scanned: (scans || []).length };
    for (const r of byKey.values()) {
      const have = got.get(r.key) || 0, need = r.main + r.side;
      r.mainHave = Math.min(have, r.main); r.sideHave = Math.min(have - r.mainHave, r.side);
      r.extra = have - r.mainHave - r.sideHave; r.have = have;
      const short = need - r.mainHave - r.sideHave;
      r.px = Math.min(short, (list.proxy || {})[r.key] || 0); r.miss = short - r.px;
      r.card = (r.id && cardById(r.id)) || ids.get(r.key) || (NAMES.get(r.key) ? plain(NAMES.get(r.key)) : null);
      tot.want += need; tot.main += r.main; tot.side += r.side; tot.have += r.mainHave + r.sideHave; tot.px += r.px; tot.miss += r.miss; tot.extra += r.extra;
      rows.push(r);
    }
    const extras = [];
    for (const [k, n] of got) if (!byKey.has(k)) { const c = ids.get(k); extras.push({ key: k, name: c.n, card: c, have: n, main: 0, side: 0, extra: n }); tot.extra += n; }
    return { rows, extras, tot };
  }
  /* what a card just scanned means for the check */
  function status(list, scans, card) {
    const res = compute(list, scans), k = norm(card.n), r = res.rows.find(x => x.key === k);
    if (!r) { const e = res.extras.find(x => x.key === k); return { kind: 'off', text: 'Not on this list', count: e ? `×${e.have}` : '', res }; }
    const need = r.main + r.side;
    if (r.extra > 0) return { kind: 'extra', text: `Extra: the list has ${need}`, count: `${r.have}/${need}`, res };
    return { kind: r.have >= need ? 'done' : 'need', text: r.have >= need ? 'All copies found' : `On the list${r.side && !r.main ? ' (sideboard)' : ''}`, count: `${r.have}/${need}`, res };
  }
  function missingText(list, res) {
    const L = [], P = [];
    for (const r of res.rows) { if (r.miss) L.push(`${r.miss} ${r.name}`); if (r.px) P.push(`${r.px} ${r.name}`); }
    let t = `${list.name}: ${res.tot.miss ? res.tot.miss + ' missing' : 'nothing missing'}`;
    if (L.length) t += '\n' + L.join('\n');
    if (P.length) t += `\n\nProxies (${res.tot.px}):\n` + P.join('\n');
    const X = res.rows.filter(r => r.extra).map(r => `${r.extra} ${r.name}`).concat(res.extras.map(e => `${e.have} ${e.name}`));
    if (X.length) t += `\n\nExtra, not needed (${res.tot.extra}):\n` + X.join('\n');
    return t;
  }
  /* HTML for the results. img(card) gives a picture URL (or ''). */
  function render(list, res, img) {
    const pic = c => { const u = c && img ? img(c) : ''; return u ? `<img loading="lazy" decoding="async" alt="" src="${esc(u)}" onerror="this.style.visibility='hidden'">` : '<img alt="">'; };
    const parts = r => { const a = []; if (r.main) a.push(`main ${r.mainHave}/${r.main}`); if (r.side) a.push(`side ${r.sideHave}/${r.side}`); return a.join(' · '); };
    const row = (r, pill, cls) => `<li class="dk-row ${cls}"><span class="dk-pic">${pic(r.card)}</span><span class="dk-nm"><b>${esc(r.name)}</b><small>${esc(parts(r))}</small></span><span class="dk-pill">${pill}</span></li>`;
    const t = res.tot, miss = res.rows.filter(r => r.miss), px = res.rows.filter(r => r.px && !r.miss), ex = res.rows.filter(r => r.extra), done = res.rows.filter(r => !r.miss && !r.px);
    let h = `<div class="dk-sum"><div class="${t.miss ? 'bad' : 'ok'}"><b>${t.miss}</b><span>missing</span></div><div><b>${t.have}/${t.want}</b><span>found</span></div>`
      + (t.px ? `<div class="px"><b>${t.px}</b><span>proxies</span></div>` : '') + (t.extra ? `<div class="ex"><b>${t.extra}</b><span>extra</span></div>` : '') + `</div>`;
    if (!t.miss && !t.px && t.have === t.want) h += `<p class="dk-all">Every card on the list is here.</p>`;
    else if (!t.miss) h += `<p class="dk-all">Nothing missing${t.px ? ` (${t.px} slot${t.px === 1 ? ' is' : 's are'} proxies)` : ''}.</p>`;
    if (miss.length) h += `<h4 class="dk-h bad">Missing</h4><ul class="dk-list">${miss.map(r => row(r, `${r.miss} missing${r.px ? ` · ${r.px} proxy` : ''}`, 'miss')).join('')}</ul>`;
    if (px.length) h += `<h4 class="dk-h px">Proxies (not scanned)</h4><ul class="dk-list">${px.map(r => row(r, `${r.px} proxy`, 'pxr')).join('')}</ul>`;
    if (ex.length || res.extras.length) h += `<h4 class="dk-h ex">Extra (not needed)</h4><ul class="dk-list">${ex.map(r => row(r, `+${r.extra}`, 'exr')).join('')}${res.extras.map(e => row(e, `+${e.have} · not on list`, 'exr')).join('')}</ul>`;
    if (done.length) h += `<details class="dk-done"${miss.length + px.length ? '' : ' open'}><summary>Found (${done.length} card${done.length === 1 ? "" : "s"})</summary><ul class="dk-list">${done.map(r => row(r, '✓', 'ok')).join('')}</ul></details>`;
    return h;
  }
  function injectCss() {
    if (document.getElementById('dk-css')) return;
    const s = document.createElement('style'); s.id = 'dk-css';
    s.textContent = `.dk-sum{display:flex;gap:8px;margin:8px 0}.dk-sum>div{flex:1;background:#ffffff0d;border:1px solid #ffffff1f;border-radius:10px;padding:6px 8px;text-align:center}
.dk-sum b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.dk-sum span{font-size:12px;opacity:.75}
.dk-sum .bad b{color:#ff7b72}.dk-sum .ok b{color:#5fc98a}.dk-sum .px b{color:#f0a05a}.dk-sum .ex b{color:#9db4ff}
.dk-all{margin:6px 0 10px;font-weight:600;color:#5fc98a}
.dk-h{margin:14px 0 6px;font-size:14px}.dk-h.bad{color:#ff7b72}.dk-h.px{color:#f0a05a}.dk-h.ex{color:#9db4ff}
.dk-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.dk-row{display:grid;grid-template-columns:38px minmax(0,1fr) auto;gap:10px;align-items:center;background:#ffffff0a;border:1px solid #ffffff17;border-radius:9px;padding:5px 8px}
.dk-row.miss{border-left:3px solid #ff7b72}.dk-row.pxr{border-left:3px solid #f0a05a}.dk-row.exr{border-left:3px solid #9db4ff}.dk-row.ok{opacity:.8}
.dk-pic img{width:38px;height:53px;object-fit:cover;border-radius:4px;display:block;background:#ffffff14}
.dk-nm{min-width:0}.dk-nm b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.25}.dk-nm small{opacity:.7;font-size:12px}
.dk-pill{font-size:13px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.miss .dk-pill{color:#ff7b72}.pxr .dk-pill{color:#f0a05a}.exr .dk-pill{color:#9db4ff}.ok .dk-pill{color:#5fc98a}
.dk-done{margin-top:12px}.dk-done summary{cursor:pointer;font-weight:600;font-size:14px;padding:4px 0}
.xp{display:flex;flex-direction:column;gap:8px}.xpRow{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.xpSeg{display:inline-flex;border:1px solid var(--line,#353b45);border-radius:8px;overflow:hidden}.xpSeg button{border:0;border-radius:0;margin:0}.xpSeg button[aria-pressed="true"]{background:var(--acc,#f0b429);color:#1a1404;font-weight:700}
.xp textarea{width:100%;box-sizing:border-box;font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;background:var(--panel2,#1b1f25);color:inherit;border:1px solid var(--line,#353b45);border-radius:8px;padding:8px 10px;resize:vertical}
.xpCh{display:inline-flex;gap:6px;align-items:center;font-size:13px}.xpCh select{max-width:220px}
.xpChk{display:flex;flex-wrap:wrap;gap:6px}.xpChk span{font-size:12px;padding:2px 8px;border-radius:99px;border:1px solid var(--line,#353b45)}.xpChk .ok{color:#7fd89f;border-color:#2e5b3d}.xpChk .off{color:#ffb86b;border-color:#6b4a22}
.xpNote{font-size:12px;opacity:.75;margin:0}`;
    document.head.appendChild(s);
  }
  /* ---- Export a saved deck as text (v2.4) ----
     The deck's LIST (what it should have; proxies count as the card), split the way deck sites show it: legend, chosen
     champion, main deck, battlefields, runes, sideboard. Names are written the official way ("Kai'Sa, Survivor";
     signature cards without the champion: "Icathian Rain"). Two layouts:
       'pa'   Piltover Archive's copy-as-text: groups separated by blank lines, no headings (sideboard under "Sideboard:")
       'head' (default since 2.5) the headings Riot's own tournament decklists use: Legend:, Champion:, Main Deck:,
              Battlefields:, Rune Pool:, Sideboard: (playriftbound.com "Top Decks" articles; Main Deck there is 39 + the
              champion listed under Champion:, the same split as here)
     Both paste back into this app (deck check, the sorter's deck paste) and into deck sites.
     The chosen champion: box.champ (a name key) if set, else the first champion unit of the legend's champion. It is
     one copy of that card: the main deck lists the rest. */
  const isRune = c => !!c && (/ Rune$/.test(c.n) || /-R\d/.test(c.i));
  const champName = n => String(n).split(' - ')[0].trim();
  let CHAMPS = null;
  function exportName(card, fallback) {
    let n = card ? card.n : String(fallback || '');
    n = n.replace(/ - Starter$/, '');
    if (!/ - /.test(n)) return n;
    if (!CHAMPS) { CHAMPS = new Set(); for (const l of NAMES.values()) for (const c of l) if (c.k === 'L' || c.k === 'C') CHAMPS.add(champName(c.n)); }
    const [a, b] = [n.slice(0, n.indexOf(' - ')), n.slice(n.indexOf(' - ') + 3)];
    return card && (card.k === 'L' || card.k === 'C') || CHAMPS.has(a) ? `${a}, ${b}` : a; // "Icathian Rain - Kai'Sa" → "Icathian Rain"
  }
  function deckParts(box) {
    const d = fromDeck(box), P = { name: d.name, legend: [], main: [], bf: [], rune: [], side: [], champ: null, champOpts: [] };
    for (const e of d.entries) {
      const c = (e.id && cardById(e.id)) || find(e.name), x = { key: e.key, name: e.name, n: e.n, card: c };
      if (e.side) P.side.push(x);
      else if (c && c.k === 'L' && !P.legend.length) P.legend.push(x);
      else if (c && c.t === 'B') P.bf.push(x);
      else if (isRune(c)) P.rune.push(x);
      else P.main.push(x);
    }
    const lg = P.legend[0] && P.legend[0].card;
    P.champOpts = P.main.filter(x => x.card && x.card.k === 'C' && (!lg || norm(champName(x.card.n)) === norm(champName(lg.n))));
    if (box.champ === '-') P.champ = null; // "no chosen champion"
    else P.champ = (box.champ && P.champOpts.find(x => x.key === box.champ)) || P.champOpts[0] || null;
    const sum = l => l.reduce((a, x) => a + x.n, 0);
    P.counts = { legend: sum(P.legend), main: sum(P.main), bf: sum(P.bf), rune: sum(P.rune), side: sum(P.side) };
    return P;
  }
  function exportText(box, fmt) {
    const P = deckParts(box), line = x => `${x.n} ${exportName(x.card, x.name)}`;
    const main = P.main.map(x => x !== P.champ ? x : x.n > 1 ? Object.assign({}, x, { n: x.n - 1 }) : null).filter(Boolean);
    const G = [['Legend', P.legend], ['Champion', P.champ ? [Object.assign({}, P.champ, { n: 1 })] : []], ['Main Deck', main], ['Battlefields', P.bf], ['Rune Pool', P.rune]];
    const side = P.side.length ? 'Sideboard:\n' + P.side.map(line).join('\n') : '';
    const body = G.filter(g => g[1].length).map(([h, l]) => (fmt === 'head' ? h + ':\n' : '') + l.map(line).join('\n'));
    return body.concat(side ? [side] : []).join('\n\n') + '\n';
  }
  // what a tournament deck needs, for the little check next to the export: [label, have, want]
  function exportChecks(P) {
    const main = P.counts.main;
    return [['Legend', P.counts.legend, 1], ['Main deck', main, 40], ['Battlefields', P.counts.bf, 3], ['Runes', P.counts.rune, 12]]
      .concat(P.counts.side ? [['Sideboard', P.counts.side, 0]] : []); // sideboard size: sources differ (8 or 10), so no target
  }
  function exportPanel(box, fmt, o) {
    o = o || {};
    const P = deckParts(box), text = exportText(box, fmt);
    const chk = exportChecks(P).map(([l, h, w]) => `<span class="${l === 'Sideboard' ? 'nt' : h === w ? 'ok' : 'off'}">${esc(l)} ${h}${l === 'Sideboard' ? '' : '/' + w}</span>`).join('');
    const opts = P.champOpts.length ? `<label class="xpCh">Chosen champion <select id="xpChamp">${P.champOpts.map(x => `<option value="${esc(x.key)}"${x === P.champ ? ' selected' : ''}>${esc(exportName(x.card, x.name))}</option>`).join('')}<option value="-"${!P.champ ? ' selected' : ''}>None</option></select></label>` : '';
    return `<div class="xp">
      <div class="xpRow"><div class="xpSeg" role="group" aria-label="Layout"><button data-xfmt="head" aria-pressed="${fmt !== 'pa'}">Headings (Riot)</button><button data-xfmt="pa" aria-pressed="${fmt === 'pa'}">Piltover Archive</button></div>${opts}</div>
      <textarea id="xpText" readonly spellcheck="false" rows="${o.rows || 14}" aria-label="Deck list text">${esc(text)}</textarea>
      <div class="xpRow"><button class="primary" id="xpCopy">Copy text</button>${o.share ? '<button id="xpShare">Share…</button>' : ''}<button id="xpTxt">Save .txt</button></div>
      <div class="xpChk">${chk}</div>
      <p class="xpNote">The deck's list (what it should have), not only what's in it now: proxies count as the card. Headings (Riot) = the layout of Riot's tournament decklists (Legend:, Champion:, Main Deck:, Battlefields:, Rune Pool:, Sideboard:). Piltover Archive = the same order without headings. Either pastes back into this app.</p>
    </div>`;
  }
  window.DeckCheck = { norm, setCards, ready, cardById, find, parse, parseMany, fromDeck, compute, status, missingText, render, injectCss, deckParts, exportText, exportPanel, exportName };
})();
