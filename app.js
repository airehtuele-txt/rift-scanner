/* Rift Scanner: reads the set code and collector number printed in the
   bottom-left corner of a Riftbound card, looks it up in the card list,
   and keeps a tally that exports as a riftbound.gg collection CSV. */

/* ---------- Code parsing (pure functions, also used by tests) ---------- */
const RS = (() => {
  const DIG = { O: '0', D: '0', Q: '0', U: '0', I: '1', L: '1', l: '1', '|': '1', J: '1', Z: '2', S: '5', B: '8', G: '6', T: '7', A: '4' };
  const LET = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z', '6': 'G', '7': 'T', '4': 'A' };
  const toDigits = s => s.replace(/[ODQUILlJ|ZSBGTA]/g, c => DIG[c] || c);
  const toLetters = s => s.toUpperCase().replace(/[0-9]/g, c => LET[c] || c);
  function dist(a, b) { // Levenshtein, short strings only
    const m = a.length, n = b.length, d = [];
    for (let i = 0; i <= m; i++) { d[i] = [i]; }
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function makeIndex(data) {
    const byCode = new Map(), byId = new Map(), totals = new Map();
    for (const c of data.cards) { byCode.set(c.c, c); byId.set(c.i, c); }
    for (const s of data.sets) totals.set(String(s.max).padStart(3, '0'), s.id);
    return { byCode, byId, totals, setIds: data.sets.map(s => s.id) };
  }
  // Candidate sets for an OCR'd set code and/or total.
  function setCandidates(ix, setRaw, total) {
    const out = [];
    if (setRaw) {
      const s = toLetters(setRaw);
      for (const id of ix.setIds) { const k = dist(s, id); if (k <= 1) out.push([id, k]); }
    }
    if (total && ix.totals.has(total) && !out.some(o => o[0] === ix.totals.get(total))) out.push([ix.totals.get(total), 1.5]);
    if (!setRaw && !total) return [];
    return out.sort((a, b) => a[1] - b[1]).map(o => o[0]);
  }
  const NUMCH = '[0-9ODQUILlJ|ZSBGTA]';
  const RE_MAIN = new RegExp('(?:([A-Z0-9]{3})[^A-Za-z0-9/]{0,4})?(?<![0-9])(SP' + NUMCH + '|' + NUMCH + '{3})(a|\\*)?\\s*[/\\\\]\\s*(' + NUMCH + '{3})', 'g');
  const RE_RT = new RegExp('([A-Z0-9]{3})[^A-Za-z0-9/]{0,4}([RT])(' + NUMCH + '{2})(a)?(?![0-9])', 'g');
  // Returns {card, raw, unknownId?} or null.
  function parse(ix, text, allowUnknown) {
    if (!text) return null;
    const t = text.replace(/[\r\n]+/g, '  ');
    const hits = [];
    let m;
    RE_MAIN.lastIndex = 0;
    while ((m = RE_MAIN.exec(t))) {
      const setRaw = m[1] || '', numRaw = m[2], suf = m[3] || '', total = toDigits(m[4]);
      const num = /^SP/.test(numRaw) ? 'SP' + toDigits(numRaw.slice(2)) : toDigits(numRaw);
      if (!/^(SP\d|\d{3})$/.test(num) || !/^\d{3}$/.test(total)) continue;
      const sets = setCandidates(ix, setRaw, num.startsWith('SP') ? '' : total);
      let found = null;
      for (const s of sets) {
        const code = `${s}-${num}${suf}/${total}`;
        if (ix.byCode.has(code)) { found = ix.byCode.get(code); break; }
        if (suf === '' && ix.byCode.has(`${s}-${num}*/${total}`)) { /* unstarred read of a signature: leave alone */ }
      }
      if (found) hits.push({ card: found, raw: m[0], score: 0 });
      else if (allowUnknown && sets.length) {
        const s = sets[0];
        hits.push({ card: null, raw: m[0], unknownId: `${s}-${num}${suf === '*' ? '-STAR' : suf}`, unknownCode: `${s}-${num}${suf}/${total}`, set: s, score: 1 });
      }
    }
    RE_RT.lastIndex = 0;
    while ((m = RE_RT.exec(t))) {
      const sets = setCandidates(ix, m[1], '');
      const code0 = `${m[2]}${toDigits(m[3])}${m[4] || ''}`;
      for (const s of sets) {
        const code = `${s}-${code0}`;
        if (ix.byCode.has(code)) { hits.push({ card: ix.byCode.get(code), raw: m[0], score: 0.5 }); break; }
      }
    }
    if (!hits.length) return null;
    hits.sort((a, b) => a.score - b.score);
    return hits[0];
  }
  return { parse, makeIndex, toDigits, toLetters, dist };
})();
if (typeof module !== 'undefined') module.exports = RS;

/* ---------- App ---------- */
if (typeof document !== 'undefined') {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('riftscan.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('riftscan.' + k, JSON.stringify(v)); return true; } catch (e) { storeFailed(); return false; } }
  };
  let storeWarned = false;
  function storeFailed() { // private browsing or full storage: scans would vanish on reload, so say so once
    if (storeWarned) return; storeWarned = true;
    setTimeout(() => { try { toast("This phone isn't saving the list (storage is off or full). Back up or share the CSV before you close the app.", 8000); } catch (e) { /* toast not ready */ } }, 300);
  }
  // read from index.html's  app.js?v=…  (bumped every release for the cache anyway), so the label can't fall behind
  const APP_VERSION = ((document.querySelector('script[src*="app.js?v="]') || {}).src || '').split('v=')[1] || '?';
  const ui = {
    status: $('#status'), video: $('#video'), overlay: $('#overlay'), stage: $('#stage'), hint: $('#hint'), flash: $('#flash'),
    drawtip: $('#drawtip'), quickWrap: $('#quickWrap'), qOpen: $('#qOpen'), pad: $('#pad'), padBack: $('#padBack'), padZoom: $('#padZoom'), padClose: $('#padClose'), qSets: $('#qSets'), qSetShow: $('#qSetShow'), qNumShow: $('#qNumShow'), qHint: $('#qHint'), keys: $('#keys'), qHits: $('#qHits'), autoBtn: $('#autoBtn'), drawTxt: $('#drawTxt'), drawOk: $('#drawOk'), drawCancel: $('#drawCancel'), zoomPill: $('#zoomPill'), read: $('#read'), readCode: $('#readCode'), readName: $('#readName'), readState: $('#readState'),
    start: $('#startBtn'), foil: $('#foilBtn'), undo: $('#undoBtn'), redo: $('#redoBtn'), nextFoil: $('#nextFoilBtn'), stack: $('#stack'), redoName: $('#redoName'), scanLog: $('#scanLog'), logEmpty: $('#logEmpty'), logCount: $('#logCount'), again: $('#addAgainBtn'), torch: $('#torchBtn'), outline: $('#outlineBtn'), box: $('#boxBtn'),
    photoIn: $('#photoIn'), photoLog: $('#photoLog'), camSel: $('#camSel'), resSel: $('#resSel'), needSel: $('#needSel'), moveSel: $('#moveSel'),
    unkSel: $('#unkSel'), bfSel: $('#bfSel'), sndSel: $('#sndSel'), dbgSel: $('#dbgSel'), debug: $('#debug'), dbgCanvas: $('#dbgCanvas'), dbgText: $('#dbgText'),
    listDetails: $('#listDetails'), listSum: $('#listSum'), pile: $('#pile'), pileName: $('#pileName'), pileSub: $('#pileSub'),
    pileSel: $('#pileSel'), metaTopSel: $('#metaTopSel'), capSel: $('#capSel'), sortSel: $('#sortSel'), slvSel: $('#slvSel'), dblSel: $('#dblSel'), tlSel: $('#tlSel'),
    dataNote: $('#dataNote'), manualIn: $('#manualIn'), manualBtn: $('#manualBtn'), cardList: $('#cardList'), cards: $('#cards'), empty: $('#emptyMsg'),
    totCards: $('#totCards'), totUnique: $('#totUnique'), totFoil: $('#totFoil'), share: $('#shareBtn'), dl: $('#dlBtn'),
    copyTxt: $('#copyTxtBtn'), clear: $('#clearBtn'), csvOut: $('#csvOut'), dlg: $('#confirmDlg'), dlgMsg: $('#confirmMsg'), dlgPickWrap: $('#confirmPickWrap'), dlgPick: $('#confirmPick'),
    dlgYes: $('#confirmYes'), dlgNo: $('#confirmNo'), toast: $('#toast'),
    readImg: $('#readImg'), readChips: $('#readChips'), foilLast: $('#foilLastBtn'), undoName: $('#undoName'), resetGeom: $('#resetGeomBtn'),
    valSel: $('#valSel'), sayName: $('#sayName'), totValue: $('#totValue'), priceNote: $('#priceNote'),
    junkSel: $('#junkSel'), metaSel: $('#metaSel'), usageNote: $('#usageNote'), usageHelp: $('#usageHelp'), usageRefresh: $('#usageRefresh'),
    usageFile: $('#usageFile'), backup: $('#backupBtn'), restoreIn: $('#restoreIn'), activeBinder: $('#activeBinder'), listBinder: $('#listBinder'), exportBinder: $('#exportBinder'),
    lastBinder: $('#lastBinder'), lastBinderWrap: $('#lastBinderWrap'), binderList: $('#binderList'), binderName: $('#binderName'), binderAdd: $('#binderAdd'), nJunk: $('#nJunk'), nKeep: $('#nKeep'), filters: document.querySelectorAll('.filters button')
  };

  let IX = null, DATA = null, worker = null, stream = null, running = false;
  let dc = null; // the deck check in progress (see Deck check below)
  function dcOn() { return !!(dc && dc.list); }
  let lastOcrAt = 0;
  const settings = Object.assign({ cam: '', res: '1080', need: '2', move: '10', unk: '0', snd: '1', dbg: '0', bf: '1', pile: '1', metaTop: '50', cap: '0', sort: /[?&]play\b/.test(location.search) ? 'play' : 'dom', slv: '4', dbl: '20', tl: '50', val: '20', say: '0', junk: '1', meta: '10', auto: '1', zoom: '1' }, store.get('settings', {}));
  if (!settings.capV) { if (settings.cap === '3') settings.cap = '0'; settings.capV = 2; store.set('settings', settings); } // 1.22: no Meta copy limit by default
  if (!settings.valV) { if (settings.val === '5') settings.val = '20'; settings.valV = 2; store.set('settings', settings); } // 1.12: default flag $5 -> $20
  const PRICE_URL = 'https://raw.githubusercontent.com/rleutz/riftbound-prices/main/prices/riftbound_prices_updated.json';
  let PRICES = null, priceDate = '';
  const priceOf = id => { if (!PRICES || !id) return undefined; const p = PRICES[id]; return p != null ? p : PRICES[id.replace(/-STAR$/, '-SIG')]; };
  const money = v => v == null ? '' : '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
  let lastRec = null, lastCard = null; // the most recent copy added, for the Foil button
  let redoStack = [];
  let lastState = ''; // status line shown with the last added card, so a skipped repeat can leave the panel exactly as it was // copies taken off by Undo, newest last; cleared when something new is added

  /* ---- junk / meta labels ----
     Banned list: official Standard Constructed list, playriftbound.com rules hub, updated November 23, 2026.
     Play rates: BoundRift's public card stats (share of tournament decklists that run the card, main deck +
     champion + battlefields + runes, not sideboards), for the current set's window and the one before. */
  const BANNED = ['Called Shot', 'Ekko, Recurrent', 'Draven, Vanquisher', 'Fight or Flight', 'Scrapheap', 'Stealthy Pursuer', 'Stacked Deck',
    'Riven, Broken Blade', "Zhonya's Hourglass", 'Stellacorn Herder', 'Nocturne, Horrifying', 'Rhasa the Sunderer', 'Brynhir Thundersong',
    'Dazzling Aurora', 'Baited Hook', "The Arena's Greatest", "Aspirant's Climb", 'Dreaming Tree', 'Obelisk of Power', "Reaver's Row",
    'Star Spring', "Emperor's Dais"];
  const SET_ORDER = ['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD']; // release order
  const SET_NAMES = { OGN: 'Origins', OGS: 'Proving Grounds', SFD: 'Spiritforged', UNL: 'Unleashed', VEN: 'Vendetta', RAD: 'Radiance' };
  const USAGE_URL = 'https://boundrift.com/api/stats/cards';
  const normName = s => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');
  const bannedSet = new Set(BANNED.map(normName));
  let USAGE = store.get('usage', null), byName = null, filter = 'all';
  const uKey = c => { const m = c.c.match(/^([A-Z]{3})-([A-Z]*\d+)[a-z*]*(?:\/(\d{3}))?$/); return m ? (m[1] + '-' + m[2] + (m[3] ? '-' + m[3] : '')).toLowerCase() : ''; };
  const pct = v => !v ? '0%' : (v >= 10 ? Math.round(v) : v >= 1 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/0$/, '')) + '%';
  function rateIn(card, w) { // highest play rate among all printings with this card's name
    let best = 0;
    for (const c of byName.get(normName(card.n)) || [card]) { const v = w.rates[uKey(c)]; if (v > best) best = v; }
    return best;
  }
  // Returns {k, label, junk}. k: meta | play | junk | keep | info. Valuable cards are never junk.
  function classify(card) {
    if (!card) return null;
    if (/-T\d\d/.test(card.i)) return { k: 'info', label: 'Token' };
    if (/ Rune$/.test(card.n) || /-R\d\d/.test(card.i)) return { k: 'info', label: 'Rune' };
    const pr = priceOf(card.i), flag = +settings.val, rich = !!(flag && pr != null && pr >= flag);
    if (bannedSet.has(normName(card.n))) return rich ? { k: 'keep', label: 'Banned · valuable, not junk' } : { k: 'junk', label: 'Junk · banned', junk: true };
    if (!USAGE || !USAGE.cur || !byName) return null;
    const cur = USAGE.cur, prev = USAGE.prev;
    const curIdx = cur.code ? SET_ORDER.indexOf(cur.code) : SET_ORDER.length;
    const first = Math.min(...(byName.get(normName(card.n)) || [card]).map(c => SET_ORDER.indexOf(c.s)).filter(i => i >= 0));
    if (first > curIdx || (first === curIdx && cur.decks < 300)) return { k: 'info', label: 'New set, not enough data' };
    const rc = rateIn(card, cur), rp = prev ? rateIn(card, prev) : 0, r = Math.max(rc, rp);
    const v = rich ? ' · valuable' : '';
    if (rc >= +settings.meta) return { k: 'meta', label: 'Meta · ' + pct(rc) + v };
    if (r >= +settings.junk) return { k: 'play', label: 'Playable · ' + pct(r) + v };
    if (rich) return { k: 'keep', label: 'Not meta · ' + pct(r) + ' · valuable, not junk' };
    return { k: 'junk', label: 'Junk · ' + pct(r), junk: true };
  }
  /* ---- pile cue: which physical pile this copy goes on. Same rules as the box sorter (sort.js decide()):
     Misc = runes, tokens, battlefields; Meta = played in ≥ the junk cutoff (or too new for data), unless worth the
     meta-to-toploader amount, and at most `cap` copies per card name in this session; Toploader = anything else worth
     the flag amount, and expensive meta; Junk = the rest, including banned cards under the flag amount. ---- */
  const PILES = { top: 'Toploader', meta: 'Meta', misc: 'Misc', junk: 'Junk', dFury: 'Fury', dCalm: 'Calm', dMind: 'Mind', dBody: 'Body', dChaos: 'Chaos', dOrder: 'Order', dTwo: 'Two-color', deck: 'Deck',
    dbl: 'Double', slv: 'Sleeve', pmeta: 'Meta', played: 'Played', bulk: 'Bulk' };
  /* ---- Sorting by domain (v2.1, the default): every card goes into its domain's bulk box (two-color and colorless
     cards share one), sleeved by price: perfect fit from $slv, perfect fit + penny sleeve from $dbl, the Toploaders
     box from $tl. Runes, tokens and battlefields stay in Misc. Domains come from TCGplayer's card data (cards.json dd). */
  const DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
  const domKey = card => (card.dd && card.dd.length > 1) || !DOMS.includes(card.d) ? 'Two' : card.d;
  function sleeveOf(pr) { // '' | 'slv' | 'dbl' | 'top'
    if (pr == null) return '';
    return pr >= +settings.dbl ? 'dbl' : pr >= +settings.slv ? 'slv' : ''; // v3.2: no toploader tier on the phone
  }
  /* v2.6: the badge shows price and playability only. The colour of the card tells you its box, so the badge never
     names one. Background = playability (green Meta, light green Played, grey Not played); a gold glow = toploader
     price; a pink outline + star = a deck still needs this card. */
  function playOf(card) {
    const cl = classify(card);
    if (!cl) return { played: false, label: '' };
    const r = (cl.label.match(/\d[\d.]*%/) || [''])[0];
    if (cl.k === 'meta') return { played: true, meta: true, label: 'Meta · ' + r + ' of decks' };
    if (cl.k === 'play') return { played: true, label: 'Played · ' + r + ' of decks' };
    if (/^New set/.test(cl.label)) return { played: true, label: 'New set · no data yet' };
    if (/banned/i.test(cl.label)) return { played: false, label: 'Banned' };
    return { played: false, label: 'Not played' + (r ? ' · ' + r : '') };
  }
  function pileDom(card) {
    const pr = priceOf(card.i), $ = pr != null ? money(pr) : 'No price', sl = sleeveOf(pr), pl = playOf(card), dot = a => a.filter(Boolean).join(' · ');
    const cls = pl.meta ? 'pmeta' : pl.played ? 'played' : 'bulk', hint = sl === 'top' ? 'Toploader' : sl === 'dbl' ? 'Double sleeve' : sl === 'slv' ? 'Sleeve' : '';
    if (/-T\d\d/.test(card.i)) return { p: 'bulk', name: $, sub: 'Token' };
    if (/ Rune$/.test(card.n) || /-R\d\d/.test(card.i)) return { p: 'bulk', name: $, sub: card.r === 'Showcase' || /\d[a-z]$/.test(card.i) ? 'Showcase rune · double sleeve' : 'Rune' };
    if (card.t === 'B') return { p: cls, name: $, sub: dot(['Battlefield', pl.label, hint]), tl: sl === 'top', tier: sl };
    return { p: cls, name: $, sub: dot([pl.label || 'No play data', hint]), tl: sl === 'top', tier: sl };
  }
  /* A deck you saved (in the collection file opened under My collection) still needs this card: it has a proxy for it,
     or neither the card nor a proxy. Copies already in this scan list count first, so only the copies a deck can use
     call out. Returns {deck, kind: 'proxy' | 'missing'} or null. */
  function deckNeed(card) {
    try { return deckNeed0(card); } catch (e) { return null; } // e.g. before My collection is set up at start
  }
  function deckNeed0(card) {
    if (!card || !my || !my.coll) return null;
    const k = normName(card.n);
    let before = 0;
    for (const e of Object.values(tally)) { const c = IX && IX.byId.get(e.id); if (c && normName(c.n) === k) before += e.normal + e.foil; }
    before = Math.max(0, before - 1); // this copy is already in the list
    for (const d of my.coll.boxes) {
      if (d.kind !== 'deck' || !d.list) continue;
      let need = 0; for (const v of Object.values(d.list)) if (normName(v.name) === k) need += +v.n || 0;
      if (!need) continue;
      let real = 0; const items = my.coll.items[d.id] || {}, bk = d.backer || {};
      for (const [key, n] of Object.entries(items)) { const c = IX && IX.byId.get(key.split('|')[0]); if (c && normName(c.n) === k) real += n - (bk[key] || 0); }
      const px = (d.proxy || {})[k] || 0, gap = need - real; if (gap <= 0) continue;
      const bare = Math.max(0, gap - px); // slots with neither the card nor a proxy
      if (before < bare) return { deck: d.name, kind: 'missing' };
      if (before < gap) return { deck: d.name, kind: 'proxy' };
      before -= gap;
    }
    return null;
  }
  function pileOf(card, noDeck) { // noDeck: lists of earlier copies and My collection, where "a deck needs it" isn't about this copy
    if (!card) return null;
    const dn = noDeck ? null : deckNeed(card);
    if (dn) { const pr = priceOf(card.i), pl = settings.sort !== 'play' ? playOf(card) : { label: '' }; return { p: 'deck', name: pr != null ? money(pr) : 'No price', sub: [(dn.kind === 'proxy' ? 'Replaces a proxy in ' : 'Missing from ') + dn.deck, pl.label].filter(Boolean).join('\n') }; }
    if (settings.sort !== 'play') return pileDom(card);
    const pr = priceOf(card.i), flag = +settings.val, rich = !!(flag && pr != null && pr >= flag), $ = money(pr);
    const mt = +settings.metaTop, cap = +settings.cap;
    if (/-T\d\d/.test(card.i)) return { p: 'misc', sub: 'Token · penny sleeve' };
    if (/ Rune$/.test(card.n) || /-R\d\d/.test(card.i)) return { p: 'misc', sub: card.r === 'Showcase' || /\d[a-z]$/.test(card.i) ? 'Showcase rune · double-sleeve' : 'Rune' };
    const ban = bannedSet.has(normName(card.n));
    if (card.t === 'B') return rich ? { p: 'top', sub: (ban ? 'Banned battlefield · ' : 'Battlefield · ') + $ } : ban ? { p: 'junk', sub: 'Banned battlefield' } : { p: 'misc', sub: 'Battlefield' };
    if (ban) return rich ? { p: 'top', sub: 'Banned · ' + $ } : { p: 'junk', sub: 'Banned' };
    if (!USAGE || !USAGE.cur || !byName) return rich ? { p: 'top', sub: $ } : { p: 'junk', sub: 'No play data' };
    const cur = USAGE.cur, prev = USAGE.prev;
    const curIdx = cur.code ? SET_ORDER.indexOf(cur.code) : SET_ORDER.length;
    const first = Math.min(...(byName.get(normName(card.n)) || [card]).map(c => SET_ORDER.indexOf(c.s)).filter(i => i >= 0));
    const tooNew = first > curIdx || (first === curIdx && cur.decks < 300);
    const r = tooNew ? 0 : Math.max(rateIn(card, cur), prev ? rateIn(card, prev) : 0);
    if (tooNew || r >= +settings.junk) {
      if (mt > 0 && pr != null && pr >= mt) return { p: 'top', sub: `Meta, but ${$}` };
      if (cap > 0) { // copies of this name in the list that would go to the Meta pile (this one included)
        const nm = normName(card.n); let n = 0;
        for (const e of Object.values(tally)) {
          const c = IX && IX.byId.get(e.id); if (!c || normName(c.n) !== nm) continue;
          const p2 = priceOf(c.i); if (mt > 0 && p2 != null && p2 >= mt) continue;
          n += e.normal + e.foil;
        }
        if (n > cap) return rich ? { p: 'top', sub: `Extra copy · ${$}` } : { p: 'junk', sub: `Extra copy (you have ${cap} in Meta)` };
      }
      return { p: 'meta', sub: tooNew ? 'New set' : 'In ' + pct(r) + ' of decks' };
    }
    return rich ? { p: 'top', sub: 'Not played · ' + $ } : { p: 'junk', sub: 'In ' + pct(r) + ' of decks' };
  }
  function showPile(pl) {
    if (!pl || settings.pile === '0') { ui.pile.hidden = true; return; }
    ui.pile.className = 'pile pile-' + pl.p + (pl.tl ? ' tl' : ''); ui.pile.hidden = false;
    ui.pileName.textContent = pl.name || PILES[pl.p]; ui.pileSub.textContent = pl.sub || '';
  }
  function usageNote(extra) {
    if (USAGE && USAGE.cur) {
      const w = x => `${x.set} (${(x.decks || 0).toLocaleString()} decks)`;
      ui.usageNote.textContent = `Play rates: ${w(USAGE.cur)}${USAGE.prev ? ' and ' + w(USAGE.prev) : ''}, BoundRift, ${USAGE.src || ''} ${USAGE.at || ''}. ` +
        (settings.sort !== 'play' ? `Badge: double sleeve from $${settings.dbl}, sleeve from $${settings.slv}, then Meta / Played (${settings.junk}%+ of decks) / Bulk; a high blip = played. Cards go in their domain's box. Banned list of Nov 23, 2026.` : `Junk = under ${settings.junk}% in both and not worth $${settings.val}+. Meta = ${settings.meta}%+ now. Banned list of Nov 23, 2026.`) + (extra ? ' ' + extra : '');
    } else ui.usageNote.textContent = 'Play rates: not loaded. Banned cards are still marked. ' + (extra || '');
  }
  function showUsageHelp(show) {
    ui.usageHelp.hidden = !show;
    if (!show) return;
    const prevName = SET_NAMES.VEN;
    ui.usageHelp.innerHTML = `Couldn't load play rates from BoundRift on this page. Load them by hand (about once a week):<ol>
      <li>Open <a href="${USAGE_URL}">${USAGE_URL}</a> and <a href="${USAGE_URL}?set=${prevName}">${USAGE_URL}?set=${prevName}</a> in Safari.</li>
      <li>On each, tap Share → Save to Files.</li>
      <li>Tap <b>Load file</b> here and pick both files.</li></ol>`;
  }
  function parseUsage(json) {
    if (!json || !Array.isArray(json.cards)) throw new Error('not a BoundRift card stats file');
    const rates = {};
    for (const c of json.cards) if (c && c.cardId) rates[String(c.cardId).toLowerCase()] = +c.playRatePct || 0;
    const first = String(json.setName || '').split(' ')[0].toLowerCase();
    const code = Object.keys(SET_NAMES).find(k => SET_NAMES[k].toLowerCase() === first) || null;
    return { set: json.setName || '?', code, decks: +json.totalDecks || 0, rates };
  }
  const setRank = u => u.code ? SET_ORDER.indexOf(u.code) : SET_ORDER.length;
  async function fetchUsage() {
    ui.usageNote.textContent = 'Play rates: loading from BoundRift…';
    try {
      const cur = parseUsage(await (await fetch(USAGE_URL, { cache: 'no-cache' })).json());
      const ci = setRank(cur);
      const prevCode = SET_ORDER.slice(0, ci).reverse().find(c => c !== 'OGS');
      let prev = null;
      if (prevCode) { try { prev = parseUsage(await (await fetch(USAGE_URL + '?set=' + encodeURIComponent(SET_NAMES[prevCode]), { cache: 'no-cache' })).json()); } catch (e) { /* current window alone */ } }
      USAGE = { cur, prev, src: 'loaded', at: new Date().toLocaleDateString(), day: new Date().toISOString().slice(0, 10) };
      store.set('usage', USAGE); showUsageHelp(false); usageNote();
    } catch (e) {
      // BoundRift doesn't allow other sites to read its data, so on a hosted page this nearly always fails.
      // Fall back to the copy that ships with the app (usage.json), unless what's saved is newer.
      let used = false;
      try {
        const snap = await (await fetch('usage.json', { cache: 'no-cache' })).json();
        const snapAt = String(snap.fetched || '');
        if (!USAGE || !USAGE.day || USAGE.day < snapAt) {
          USAGE = { cur: parseUsage(snap.cur), prev: snap.prev ? parseUsage(snap.prev) : null, src: 'built-in copy from', at: snapAt, day: snapAt };
          store.set('usage', USAGE); used = true;
        }
      } catch (e2) { /* no snapshot */ }
      usageNote(used ? '' : USAGE ? '(BoundRift blocks direct loading, so these are the saved rates.)' : '');
      showUsageHelp(!USAGE);
    }
    render();
  }
  ui.usageRefresh.onclick = fetchUsage;
  ui.usageFile.onchange = async () => {
    const files = [...ui.usageFile.files]; ui.usageFile.value = '';
    const got = [];
    for (const f of files) { try { got.push(parseUsage(JSON.parse(await f.text()))); } catch (e) { toast(f.name + ': ' + e.message); } }
    if (!got.length) return;
    got.sort((a, b) => setRank(b) - setRank(a));
    USAGE = { cur: got[0], prev: got[1] || (USAGE && USAGE.prev && setRank(USAGE.prev) < setRank(got[0]) ? USAGE.prev : null), src: 'file', at: new Date().toLocaleDateString(), day: new Date().toISOString().slice(0, 10) };
    store.set('usage', USAGE); showUsageHelp(false); usageNote(); render(); toast('Play rates loaded');
  };
  ui.filters.forEach(b => b.onclick = () => { filter = b.dataset.f; ui.filters.forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });
  let geom = store.get('geom', null); // {card:{x,y,w,h}, box:{x,y,w,h}} in video-normalized units
  let tally = store.get('tally', {}); // id -> {id,name,set,code,normal,foil,t,unknown}
  let log = store.get('log', []);     // [{key, id, foil, binder}]
  // Binders: where each copy is going (riftbound.gg has binders too, so each can be exported and imported separately).
  let binders = store.get('binders', ['Bulk', 'Toploaders', 'Double-sleeved']);
  if (!Array.isArray(binders) || !binders.length) binders = ['Bulk'];
  let activeBinder = binders[0]; // v3.2: no binders on the phone; new cards always go to the first (normally Bulk)
  let listBinder = 'all', exportBinder = 'all', editingBinder = null;
  const tkey = (id, b) => id + '@' + b;
  { // older saves had no binders: put them in the first binder
    const t2 = {};
    for (const e of Object.values(tally)) { e.binder = e.binder && binders.includes(e.binder) ? e.binder : binders[0]; t2[tkey(e.id, e.binder)] = e; }
    tally = t2;
    for (const r of log) { if (!r.binder || !binders.includes(r.binder)) r.binder = binders[0]; r.key = tkey(r.id, r.binder); }
  }
  let foilBatch = false;
  let nextFoil = false; // one-shot: the next card that comes in foil is added as foil
  let stackAnim = false; // animate the stack on the next render (a new card just came in)

  /* ---- helpers ---- */
  let toastT;
  function toast(msg, ms) { ui.toast.textContent = msg; ui.toast.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('show'), ms || 2200); }
  function setStatus(txt, cls) { ui.status.textContent = txt; ui.status.className = 'pill' + (cls ? ' ' + cls : ''); }
  function save() { store.set('tally', tally); store.set('log', log.slice(-500)); }
  let actx = null;
  function beep(ok, twice) {
    if (settings.snd !== '1') return;
    if (twice) setTimeout(() => beep(ok), 160);
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = ok ? 1175 : 330; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (ok ? 0.12 : 0.3));
      o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.32);
    } catch (e) { /* no audio */ }
  }
  // Chimes by what the card is: 'plain' = the usual beep (junk, runes, tokens), 'meta' = meta or playable,
  // 'money' = worth the "set it aside" amount or more (wins over meta). All major-key and upward: nothing sad.
  function tone(f, at, dur, vol, type) {
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function chime(kind) {
    if (settings.snd !== '1') return;
    if (!['meta', 'money', 'misc', 'deck', 'slv', 'dbl', 'blip'].includes(kind)) { beep(true); return; }
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (kind === 'deck') { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.085, i === 3 ? 0.42 : 0.1, 0.2, 'square')); tone(1568, 0.34, 0.42, 0.1, 'triangle'); } // G5 B5 D6 G6 fanfare
      else if (kind === 'slv') { tone(1047, 0, 0.1, 0.24, 'sine'); tone(1568, 0.09, 0.2, 0.24, 'sine'); }          // C6 → G6
      else if (kind === 'dbl') { tone(1047, 0, 0.09, 0.22, 'sine'); tone(1319, 0.08, 0.09, 0.22, 'sine'); tone(1568, 0.16, 0.24, 0.22, 'sine'); } // C6 E6 G6
      else if (kind === 'blip') { tone(2637, 0, 0.05, 0.12, 'triangle'); tone(3136, 0.06, 0.07, 0.1, 'triangle'); } // short high "played" tick
      else if (kind === 'misc') { tone(784, 0, 0.07, 0.25, 'triangle'); tone(784, 0.1, 0.09, 0.25, 'triangle'); }              // G5 tap-tap
      else if (kind === 'meta') { tone(1319, 0, 0.12, 0.22, 'triangle'); tone(1760, 0.09, 0.18, 0.22, 'triangle'); }          // E6 → A6
      else { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * 0.075, i === 3 ? 0.35 : 0.14, 0.2, 'sine'));          // C6 E6 G6 C7
        tone(4186, 0.225, 0.3, 0.05, 'sine'); }                                                                          // sparkle on top
    } catch (e) { /* no audio */ }
  }
  // Price colour by value: under $1 grey, $1–5 white, $5 up to the "set it aside" amount pale gold, that amount gold, $100+ orange.
  function priceTier(pr) {
    if (pr == null) return '';
    const flag = +settings.val || 20;
    return pr >= 100 ? 'pt4' : pr >= flag ? 'pt3' : pr >= 5 ? 'pt2' : pr >= 1 ? 'pt1' : 'pt0';
  }
  function flash() { ui.flash.classList.add('go'); requestAnimationFrame(() => requestAnimationFrame(() => ui.flash.classList.remove('go'))); }

  /* ---- tally ---- */
  function isFoil(card) {
    if (!card) return foilBatch;
    if (card.f === 'f') return true;
    if (card.f === 'n') return false;
    return foilBatch;
  }
  function addCard(card, opts = {}) {
    if (dcOn()) { if (!card) return; return dcAdd(card); } // a deck check takes every card while it's on
    const id = card ? card.i : opts.unknownId;
    if (!id) return;
    let foil = opts.foil != null ? opts.foil : isFoil(card);
    if (opts.foil == null && nextFoil && card && card.f !== 'n') { foil = true; setNextFoil(false); }
    const binder = opts.binder || activeBinder, key = tkey(id, binder);
    const e = tally[key] || (tally[key] = { id, binder, name: card ? card.n : '', set: card ? card.s : (opts.set || ''), code: card ? card.c : (opts.unknownCode || id), normal: 0, foil: 0, unknown: !card });
    e[foil ? 'foil' : 'normal']++;
    e.t = Date.now();
    const rec = { key, id, foil, binder, t: Date.now() };
    log.push(rec); redoStack = [];
    stackAnim = true;
    save(); render();
    return rec;
  }
  function setFoil(rec, foil) { // change one added copy between normal and foil
    if (!rec || rec.foil === foil) return;
    const e = tally[rec.key]; if (!e) return;
    const from = rec.foil ? 'foil' : 'normal', to = foil ? 'foil' : 'normal';
    if (e[from] > 0) { e[from]--; e[to]++; }
    rec.foil = foil; save(); render();
  }
  function moveCopy(rec, binder) { // move one added copy to another binder
    if (!rec || rec.binder === binder) return;
    const src = tally[rec.key], k = rec.foil ? 'foil' : 'normal';
    if (!src || src[k] < 1) return;
    src[k]--; if (!src.normal && !src.foil) delete tally[rec.key];
    const key = tkey(rec.id, binder);
    const dst = tally[key] || (tally[key] = Object.assign({}, src, { binder, normal: 0, foil: 0 }));
    dst[k]++; dst.t = Date.now();
    rec.binder = binder; rec.key = key; save(); render();
  }
  function moveRow(key, binder) { // move every copy in a list row to another binder
    const src = tally[key]; if (!src || src.binder === binder) return;
    const nk = tkey(src.id, binder);
    const dst = tally[nk] || (tally[nk] = Object.assign({}, src, { binder, normal: 0, foil: 0 }));
    dst.normal += src.normal; dst.foil += src.foil; dst.t = Date.now();
    delete tally[key];
    for (const r of log) if (r.key === key) { r.key = nk; r.binder = binder; }
    save(); render(); toast(`Moved ${src.name || src.id} to ${binder}`);
  }
  const recName = r => { const e = tally[r.key], c = IX && IX.byId.get(r.id); return (e && e.name) || (c && c.n) || r.id; };
  // After Undo or Redo, the card panel shows whatever is now the last card in the list, with fresh counts.
  function showLast(state) {
    if (dcOn()) { // a deck check: the last card scanned into the check, not the binder list
      const id = dc.scans[dc.scans.length - 1], c = id && IX && IX.byId.get(id);
      if (c) { afterAdd(c, { dc: true, id, foil: false }, state, true); return; }
      lastRec = null; lastCard = null; showRead(null, state, false, ''); ui.readImg.hidden = true; return;
    }
    const last = log[log.length - 1];
    if (!last) { lastRec = null; lastCard = null; showRead(null, state, false, ''); ui.readImg.hidden = true; return; }
    afterAdd(IX && IX.byId.get(last.id), last, state, true);
  }
  function undo() {
    if (dcOn()) { dcUndo(); return; }
    const last = log.pop();
    if (!last) return;
    const e = tally[last.key], k = last.foil ? 'foil' : 'normal';
    const meta = e ? { name: e.name, set: e.set, code: e.code, unknown: e.unknown } : null;
    const name = recName(last) + (last.foil ? ' (foil)' : '');
    if (e) { e[k] = Math.max(0, e[k] - 1); if (!e.normal && !e.foil) delete tally[last.key]; }
    redoStack.push({ rec: last, meta });
    if (onPile.length && onPile[onPile.length - 1].id === last.id) onPile.pop();
    lastAddedId = log.length ? log[log.length - 1].id : null; // the back-to-back check follows the list as it now stands
    save(); render();
    showLast(log.length ? `Undid ${name}. Showing the card before it.` : `Undid ${name}. The list is empty.`);
  }
  function redo() {
    if (dcOn()) return;
    const item = redoStack.pop();
    if (!item) return;
    const rec = item.rec, k = rec.foil ? 'foil' : 'normal';
    if (!binders.includes(rec.binder)) { rec.binder = activeBinder; rec.key = tkey(rec.id, rec.binder); }
    const card = IX && IX.byId.get(rec.id), m = item.meta || {};
    const e = tally[rec.key] || (tally[rec.key] = { id: rec.id, binder: rec.binder, name: card ? card.n : (m.name || ''), set: card ? card.s : (m.set || ''), code: card ? card.c : (m.code || rec.id), normal: 0, foil: 0, unknown: !card });
    e[k]++; e.t = Date.now();
    log.push(rec);
    lastAddedId = rec.id;
    save(); render();
    afterAdd(card, rec, `Redid ${recName(rec)}${rec.foil ? ' (foil)' : ''}.`, true);
  }
  function render() {
    const keys = Object.keys(tally).sort((a, b) => (tally[b].t || 0) - (tally[a].t || 0));
    const inList = k => listBinder === 'all' || tally[k].binder === listBinder;
    const rows = keys.filter(inList).map(k => tally[k]);
    const perBinder = {}; for (const e of Object.values(tally)) perBinder[e.binder] = (perBinder[e.binder] || 0) + e.normal + e.foil;
    renderBinders(perBinder);
    let tot = 0, foil = 0, value = 0, priced = 0, nJunk = 0, nKeep = 0;
    const flag = +settings.val;
    const opts = b => binders.map(x => `<option${x === b ? ' selected' : ''}>${esc(x)}</option>`).join('');
    ui.cards.innerHTML = rows.map(e => {
      const k = tkey(e.id, e.binder);
      tot += e.normal + e.foil; foil += e.foil;
      const pr = priceOf(e.id);
      if (pr != null) { value += pr * (e.normal + e.foil); priced++; }
      const card = IX && IX.byId.get(e.id);
      const fo = card ? card.f : 'b';
      const cl = classify(card);
      if (cl && cl.junk) nJunk += e.normal + e.foil; else nKeep += e.normal + e.foil;
      if ((filter === 'junk' && !(cl && cl.junk)) || (filter === 'keep' && cl && cl.junk)) return '';
      const meta = `${cl ? `<span class="tag t-${cl.k}">${esc(cl.label)}</span> · ` : ''}${esc(e.code)}${card ? ' · ' + esc(card.r) : ''}${pr != null ? ` · <span class="price ${priceTier(pr)}">${money(pr)}</span>` : ''}${e.unknown ? ' · <span class="warn">not in card list</span>' : ''}`;
      // Compact counters: a pill for each kind the row has; a small add button for the other kind when the card comes both ways.
      const star = '<svg class="ic"><use href="#i-foil"/></svg>';
      const pill = (kk, n, foilKind) => `<div class="cnt${foilKind ? ' f' : ''}"><button data-a="${kk}-" data-k="${esc(k)}" aria-label="One less ${foilKind ? 'foil' : 'normal'}">−</button><span aria-label="${n} ${foilKind ? 'foil' : 'normal'}">${foilKind ? star : ''}${n}</span><button data-a="${kk}+" data-k="${esc(k)}" aria-label="One more ${foilKind ? 'foil' : 'normal'}">+</button></div>`;
      const addBtn = (kk, foilKind) => `<button class="cntAdd${foilKind ? ' f' : ''}" data-a="${kk}+" data-k="${esc(k)}" aria-label="Add a ${foilKind ? 'foil' : 'normal'} copy">+${foilKind ? star : 'N'}</button>`;
      const nCtl = fo === 'f' ? '' : (e.normal || fo === 'n' || !e.foil) ? pill('n', e.normal, false) : addBtn('n', false);
      const fCtl = fo === 'n' ? '' : (e.foil || fo === 'f') ? pill('f', e.foil, true) : addBtn('f', true);
      const bSel = `<select class="rowBinder" data-k="${esc(k)}" aria-label="Binder for ${esc(e.name || e.id)}">${opts(e.binder)}</select>`;
      return `<li><div class="cname">${esc(e.name || e.id)}</div><div class="counts">${nCtl}${fCtl}</div><div class="cmeta">${meta}</div><div class="cbind">${bSel}</div></li>`;
    }).join('');
    ui.empty.style.display = rows.length ? 'none' : '';
    ui.nJunk.textContent = nJunk; ui.nKeep.textContent = nKeep;
    if (rows.length && !ui.cards.children.length) { ui.empty.style.display = ''; ui.empty.textContent = filter === 'junk' ? 'No junk in this session.' : 'Nothing to keep yet.'; }
    else ui.empty.textContent = 'Scanned cards show up here, newest first.';
    ui.totCards.textContent = tot; ui.totUnique.textContent = new Set(rows.map(e => e.id)).size; ui.totFoil.textContent = foil;
    ui.listSum.textContent = rows.length ? `· ${tot} card${tot === 1 ? '' : 's'}, ${rows.length} row${rows.length === 1 ? '' : 's'}` : '· empty';
    ui.totValue.textContent = PRICES ? money(value) : '–';
    ui.undo.disabled = !log.length;
    ui.again.disabled = !log.length;
    const last = log[log.length - 1];
    if (last) {
      const le = tally[last.key], lc = IX && IX.byId.get(last.id);
      ui.undoName.textContent = ((le && le.name) || (lc && lc.n) || last.id) + (last.foil ? ' (foil)' : '');
    } else ui.undoName.textContent = 'nothing yet';
    ui.undo.setAttribute('aria-label', last ? 'Undo ' + ui.undoName.textContent : 'Undo');
    const nx = redoStack[redoStack.length - 1];
    ui.redo.disabled = !nx;
    ui.redoName.textContent = nx ? recName(nx.rec) + (nx.rec.foil ? ' (foil)' : '') : 'nothing yet';
    ui.redo.setAttribute('aria-label', nx ? 'Redo ' + ui.redoName.textContent : 'Redo');
    if (dcOn()) dcButtons();
    renderLog();
    renderStack();
  }
  // Stack above the card panel: the previous few copies, fading out the further back they are.
  function renderStack() {
    const prev = [];
    for (let i = log.length - 2; i >= 0 && prev.length < 3; i--) prev.push(log[i]);
    const star = '<svg class="ic"><use href="#i-foil"/></svg>';
    const html = prev.slice().reverse().map((r, j, a) => {
      const depth = a.length - j; // 1 = right behind the panel
      const c = IX && IX.byId.get(r.id), e = tally[r.key];
      return `<div class="s d${depth}"><span class="nm">${esc(recName(r))}</span>${r.foil ? star : ''}<small>${esc(c ? c.c : ((e && e.code) || r.id))}</small></div>`;
    }).join('');
    const animate = stackAnim; stackAnim = false;
    if (html === ui.stack.dataset.html) return; // nothing changed: leave it alone (no re-animation)
    ui.stack.dataset.html = html;
    ui.stack.classList.remove('anim');
    ui.stack.innerHTML = html;
    ui.stack.hidden = !prev.length;
    if (animate && prev.length) {
      void ui.stack.offsetWidth; ui.stack.classList.add('anim');
      clearTimeout(renderStack.t); renderStack.t = setTimeout(() => ui.stack.classList.remove('anim'), 450);
    }
  }
  function setNextFoil(on) {
    nextFoil = on;
    ui.nextFoil.setAttribute('aria-pressed', on);
    const k = document.querySelector('#kpKeys [data-k="nf"]'); if (k) k.setAttribute('aria-pressed', on);
  }
  // Running list: every copy in the order it was added, newest first. Undone copies stay greyed out until something new is added.
  function renderLog() {
    const SHOW = 60;
    const time = t => t ? new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    const line = (r, n, undone) => {
      const c = IX && IX.byId.get(r.id), e = tally[r.key], cl = c ? classify(c) : null;
      const bits = [c ? c.c : ((e && e.code) || r.id), r.foil ? 'foil' : '', r.binder, time(r.t)].filter(Boolean).map(esc).join(' · ');
      return `<li${undone ? ' class="undone"' : ''}><span class="n">${undone ? 'undone' : '#' + n}</span><span class="nm">${esc(recName(r))}${cl ? ` <span class="tag t-${cl.k}">${esc(cl.label)}</span>` : ''}</span><small>${bits}</small></li>`;
    };
    const undoneRows = redoStack.slice().reverse().slice(0, 10).map(x => line(x.rec, 0, true));
    const rows = [];
    for (let i = log.length - 1; i >= 0 && rows.length < SHOW; i--) rows.push(line(log[i], i + 1, false));
    ui.scanLog.innerHTML = undoneRows.join('') + rows.join('');
    ui.logEmpty.hidden = !!(log.length || redoStack.length);
    ui.logCount.textContent = log.length ? `${log.length} scan${log.length === 1 ? '' : 's'}` + (log.length > SHOW ? `, showing the last ${SHOW}` : '') : '';
  }
  // The card list is folded by default so the export buttons are close to the top; it remembers if you leave it open.
  ui.listDetails.open = !!store.get('listOpen', false);
  ui.listDetails.addEventListener('toggle', () => store.set('listOpen', ui.listDetails.open));
  ui.cards.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-a]'); if (!b) return;
    const key = b.dataset.k, e = tally[key]; if (!e) return;
    const k = b.dataset.a[0] === 'n' ? 'normal' : 'foil';
    if (b.dataset.a[1] === '+') { e[k]++; log.push({ key, id: e.id, foil: k === 'foil', binder: e.binder, t: Date.now() }); redoStack = []; }
    else { e[k] = Math.max(0, e[k] - 1); }
    if (!e.normal && !e.foil) delete tally[key];
    save(); render();
  });
  ui.cards.addEventListener('change', ev => { const s = ev.target.closest('select.rowBinder'); if (s) moveRow(s.dataset.k, s.value); });

  /* ---- binders UI ---- */
  function saveBinders() { store.set('binders', binders); store.set('activeBinder', activeBinder); }
  function renderBinders(perBinder) {
    const o = (sel, withAll, counts) => (withAll ? `<option value="all"${sel === 'all' ? ' selected' : ''}>All binders${counts ? ' (' + Object.values(perBinder).reduce((a, b) => a + b, 0) + ')' : ''}</option>` : '') +
      binders.map(b => `<option value="${esc(b)}"${b === sel ? ' selected' : ''}>${esc(b)}${counts ? ' (' + (perBinder[b] || 0) + ')' : ''}</option>`).join('');
    ui.activeBinder.innerHTML = o(activeBinder, false, false);
    ui.listBinder.innerHTML = o(listBinder, true, true);
    ui.exportBinder.innerHTML = o(exportBinder, true, true);
    if (editingBinder == null) ui.binderList.innerHTML = binders.map((b, i) => `<li><span>${esc(b)}</span><small>${perBinder[b] || 0} cards</small>` +
      `<button data-r="${i}" aria-label="Rename ${esc(b)}">Rename</button>${binders.length > 1 ? `<button data-d="${i}" aria-label="Delete ${esc(b)}">Delete</button>` : ''}</li>`).join('');
    if (lastRec && ui.lastBinder) { ui.lastBinder.innerHTML = o(lastRec.binder, false, false); }
  }
  ui.activeBinder.onchange = () => { activeBinder = ui.activeBinder.value; saveBinders(); toast('New cards go to ' + activeBinder); };
  ui.listBinder.onchange = () => { listBinder = ui.listBinder.value; render(); };
  ui.exportBinder.onchange = () => { exportBinder = ui.exportBinder.value; render(); };
  ui.lastBinder.onchange = () => { if (lastRec) { moveCopy(lastRec, ui.lastBinder.value); toast('Moved to ' + ui.lastBinder.value); } };
  ui.binderAdd.onclick = () => {
    const name = ui.binderName.value.trim();
    if (!name) { toast('Type a binder name first'); return; }
    if (binders.includes(name)) { toast('There is already a binder called ' + name); return; }
    binders.push(name); ui.binderName.value = ''; saveBinders(); render(); toast('Added ' + name);
  };
  ui.binderName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ui.binderAdd.onclick(); } });
  function startRename(i) {
    editingBinder = i;
    const li = ui.binderList.children[i];
    li.innerHTML = `<input type="text" class="renameIn" value="${esc(binders[i])}" aria-label="New name for ${esc(binders[i])}" autocomplete="off">` +
      `<button data-save="${i}" class="primary">Save</button><button data-cancel="1">Cancel</button>`;
    const inp = li.querySelector('input'); inp.focus(); inp.select();
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finishRename(i, inp.value); } if (e.key === 'Escape') { editingBinder = null; render(); } });
  }
  function finishRename(i, val) {
    const old = binders[i], name = String(val || '').trim();
    if (!name) { toast('Type a name'); return; }
    if (name === old) { editingBinder = null; render(); return; }
    if (binders.includes(name)) { toast('There is already a binder called ' + name); return; }
    editingBinder = null;
    renameBinder(i, old, name);
  }
  ui.binderList.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.cancel != null) { editingBinder = null; render(); return; }
    if (b.dataset.save != null) { const i = +b.dataset.save; finishRename(i, b.parentElement.querySelector('input').value); return; }
    if (b.dataset.r != null) { if (editingBinder != null) { editingBinder = null; render(); } startRename(+b.dataset.r); return; }
    if (b.dataset.d != null) {
      const i = +b.dataset.d, old = binders[i], others = binders.filter((x, j) => j !== i);
      const n = Object.values(tally).filter(e => e.binder === old).reduce((a, e) => a + e.normal + e.foil, 0);
      if (n) confirmAsk(`Delete the binder "${old}"? It has ${n} card${n === 1 ? '' : 's'}.`, 'Delete binder', to => deleteBinder(i, to), others);
      else confirmAsk(`Delete the binder "${old}"? It has no cards.`, 'Delete binder', () => deleteBinder(i, others[0]));
    }
  });
  function renameBinder(i, old, name) {
    {
      binders[i] = name;
      const t2 = {}; for (const e of Object.values(tally)) { if (e.binder === old) e.binder = name; t2[tkey(e.id, e.binder)] = e; } tally = t2;
      for (const r of log) if (r.binder === old) { r.binder = name; r.key = tkey(r.id, name); }
      if (activeBinder === old) activeBinder = name; if (listBinder === old) listBinder = name; if (exportBinder === old) exportBinder = name;
      saveBinders(); save(); render(); toast(`Renamed ${old} to ${name}`);
    }
  }
  function deleteBinder(i, dest) {
    {
      const old = binders[i];
      binders.splice(i, 1);
      const to = binders.includes(dest) ? dest : binders[0];
      for (const k of Object.keys(tally)) if (tally[k].binder === old) moveRow(k, to);
      for (const r of log) if (r.binder === old) { r.binder = to; r.key = tkey(r.id, to); }
      if (activeBinder === old) activeBinder = to; if (listBinder === old) listBinder = 'all'; if (exportBinder === old) exportBinder = 'all';
      saveBinders(); save(); render(); toast(`Deleted ${old}. Its cards moved to ${to}.`);
    }
  }

  /* ---- export ---- */
  // The last export or backup, so Reset can say whether the list is saved somewhere: {t, scope ('all' | binder | 'backup'), sig}
  let lastExport = store.get('lastExport', null);
  const listSig = () => Object.keys(tally).sort().map(k => k + ':' + tally[k].normal + '/' + tally[k].foil).join(',');
  function markExported(scope) { lastExport = { t: Date.now(), scope, sig: listSig() }; store.set('lastExport', lastExport); }
  function csv() {
    const q = s => '"' + String(s).replace(/"/g, '""') + '"';
    const setName = id => (DATA && (DATA.sets.find(s => s.id === id) || {}).name) || id || '';
    const rows = exportRows();
    return ['CardId,Normal,Foil,Name,Set'].concat(rows.map(e => [e.id, e.normal, e.foil, q(e.name || ''), q(setName(e.set))].join(','))).join('\n') + '\n';
  }
  function exportRows() { // one row per card for the chosen binder (or all binders added together)
    const m = {};
    for (const e of Object.values(tally)) {
      if (exportBinder !== 'all' && e.binder !== exportBinder) continue;
      const r = m[e.id] || (m[e.id] = Object.assign({}, e, { normal: 0, foil: 0 }));
      r.normal += e.normal; r.foil += e.foil;
    }
    return Object.values(m).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  }
  function textList() {
    return exportRows()
      .map(e => `${e.normal + e.foil} ${e.name || e.id} (${e.id})`).join('\n') + '\n';
  }
  const fname = () => 'riftbound-' + (exportBinder === 'all' ? 'all' : exportBinder.toLowerCase().replace(/[^a-z0-9]+/g, '-')) + '-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '') + '.csv';
  async function copyText(txt, what) {
    try { await navigator.clipboard.writeText(txt); markExported(exportBinder); toast(what + ' copied'); }
    catch (e) { ui.csvOut.hidden = false; ui.csvOut.value = txt; ui.csvOut.select(); toast('Select the text below and copy it'); }
  }
  const nothingToExport = () => { if (exportRows().length) return false; toast(exportBinder === 'all' ? 'Nothing to export yet' : `Nothing in ${exportBinder} yet`); return true; };
  ui.copyTxt.onclick = () => { if (!nothingToExport()) copyText(textList(), 'Text list'); };
  ui.dl.onclick = () => {
    if (nothingToExport()) return;
    const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = fname(); document.body.appendChild(a); a.click(); a.remove(); markExported(exportBinder);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  ui.share.onclick = async () => {
    if (nothingToExport()) return;
    const file = new File([csv()], fname(), { type: 'text/csv' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Riftbound scan' }); markExported(exportBinder); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    ui.dl.onclick();
  };
  let dlgYesFn = null;
  function confirmAsk(msg, yesLabel, onYes, pick) {
    ui.dlgMsg.textContent = msg; ui.dlgYes.textContent = yesLabel; dlgYesFn = onYes;
    ui.dlgPickWrap.hidden = !pick;
    if (pick) ui.dlgPick.innerHTML = pick.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
    if (ui.dlg.showModal) ui.dlg.showModal(); else ui.dlg.setAttribute('open', '');
  }
  const closeDlg = () => { try { ui.dlg.close(); } catch (e) { ui.dlg.removeAttribute('open'); } dlgYesFn = null; };
  ui.dlgNo.onclick = closeDlg;
  ui.dlgYes.onclick = () => { const f = dlgYesFn, v = ui.dlgPick.value; closeDlg(); if (f) f(v); };
  ui.clear.onclick = () => {
    const n = Object.values(tally).reduce((a, e) => a + e.normal + e.foil, 0);
    if (!n) { toast('The list is already empty'); return; }
    const when = lastExport ? new Date(lastExport.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    const what = !lastExport ? '' : lastExport.scope === 'backup' ? 'backed it up' : lastExport.scope === 'all' ? 'exported all binders' : `exported only the "${lastExport.scope}" binder`;
    let status;
    if (!lastExport) status = `These ${n} cards haven't been exported or backed up yet.`;
    else if (lastExport.sig !== listSig()) status = `The list changed after you last ${what} (${when}), so the newest changes aren't saved anywhere.`;
    else if (lastExport.scope !== 'all' && lastExport.scope !== 'backup') status = `You last ${what} (${when}). Cards in your other binders aren't saved anywhere.`;
    else status = `All ${n} cards are saved: you ${what} at ${when}.`;
    confirmAsk(`Reset the list? This clears all ${n} cards in every binder. ${status} Your binders and settings stay.`, 'Reset',
      () => { tally = {}; log = []; redoStack = []; onPile = []; lastRec = null; lastAddedId = null; lastExport = null; store.set('lastExport', null); save(); render(); showRead(null, 'List reset', false, ''); ui.readImg.hidden = true; toast('List reset'); });
  };

  /* ---- backup / restore (everything this page keeps on the phone) ---- */
  function backupJson() {
    return JSON.stringify({ app: 'rift-scanner', version: 1, saved: new Date().toISOString(), tally, log, binders, activeBinder, settings, geom }, null, 1);
  }
  ui.backup.onclick = async () => {
    const name = 'rift-scanner-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    const file = new File([backupJson()], name, { type: 'application/json' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Rift Scanner backup' }); markExported('backup'); return; } }
    catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); markExported('backup');
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  ui.restoreIn.onchange = async () => {
    const f = ui.restoreIn.files[0]; ui.restoreIn.value = ''; if (!f) return;
    let d; try { d = JSON.parse(await f.text()); } catch (e) { toast("That file isn't a Rift Scanner backup"); return; }
    if (!d || d.app !== 'rift-scanner' || typeof d.tally !== 'object') { toast("That file isn't a Rift Scanner backup"); return; }
    const n = Object.values(d.tally).reduce((a, e) => a + (e.normal || 0) + (e.foil || 0), 0);
    confirmAsk(`Restore the backup from ${String(d.saved || '').slice(0, 10)}? It has ${n} cards in ${(d.binders || []).length} binders and replaces the current list.`, 'Restore', () => {
      tally = d.tally; log = Array.isArray(d.log) ? d.log : []; binders = Array.isArray(d.binders) && d.binders.length ? d.binders : ['Bulk'];
      activeBinder = binders.includes(d.activeBinder) ? d.activeBinder : binders[0];
      if (d.geom) { geom = d.geom; store.set('geom', geom); }
      if (d.settings) { Object.assign(settings, d.settings); store.set('settings', settings); }
      listBinder = 'all'; exportBinder = 'all'; lastRec = null; redoStack = [];
      lastExport = { t: Date.parse(d.saved) || Date.now(), scope: 'backup', sig: listSig() }; store.set('lastExport', lastExport);
      saveBinders(); save(); render(); toast('Backup restored');
    });
  };

  /* ---- manual add ---- */
  function findManual(v) {
    v = v.trim(); if (!v || !IX) return null;
    const code = v.split(' · ')[0].trim();
    if (IX.byCode.has(code)) return IX.byCode.get(code);
    const up = code.toUpperCase();
    if (IX.byId.has(code)) return IX.byId.get(code);
    for (const c of DATA.cards) if (c.i.toUpperCase() === up) return c;
    const p = RS.parse(IX, up.replace(/-/, ' '), false) || RS.parse(IX, up, false);
    if (p && p.card) return p.card;
    const low = v.toLowerCase();
    const byName = DATA.cards.filter(c => c.n.toLowerCase() === low);
    if (!byName.length) return null;
    const pick = byName.find(c => c.r !== 'Showcase') || byName[0];
    if (byName.length > 1) toast(`Added the ${pick.c} printing. Pick from the suggestions for another.`);
    return pick;
  }
  ui.manualBtn.onclick = () => {
    const c = findManual(ui.manualIn.value);
    if (!c) { toast('No card matches that. Pick one from the suggestions.'); return; }
    const rec = addCard(c); afterAdd(c, rec, 'Added by hand'); ui.manualIn.value = ''; markHandled(c.i);
  };
  // A card added by hand may still be under the camera: don't let the scanner count it again.
  function markHandled(id) { lastAddedId = id; heldId = id; armed = false; pending = null; }

  /* ---- quick add by number: pick the set, type the number from the card ---- */
  function qMatches(set, typed) {
    const n = parseInt(typed, 10); if (!IX || !typed || isNaN(n)) return [];
    const out = [];
    for (const c of IX.byId.values()) {
      if (!c.i.startsWith(set + '-')) continue;
      const m = c.i.slice(set.length + 1).match(/^(R|SP|T)?(\d+)(a|-STAR)?$/);
      if (!m || parseInt(m[2], 10) !== n) continue;
      out.push({ c, pre: m[1] || '', dig: m[2], suf: m[3] || '' });
    }
    const rank = x => (x.pre ? 10 + ['R', 'SP', 'T'].indexOf(x.pre) * 2 : 0) + (x.suf === 'a' ? 1 : x.suf ? 1.5 : 0);
    return out.sort((a, b) => rank(a) - rank(b));
  }
  const qLabel = x => [x.pre === 'R' ? 'rune' : x.pre === 'SP' ? 'special' : x.pre === 'T' ? 'token' : '', x.suf === 'a' ? 'alt art' : x.suf ? 'signature' : ''].filter(Boolean).join(' · ');
  // Keypad (not the phone keyboard): no autofill bar, no page jump, and an 'a' key for alt arts.
  let qSet = 'RAD', qTyped = '', padRaf = 0;
  function qAdd(c) {
    const rec = addCard(c); afterAdd(c, rec, 'Added by number'); markHandled(c.i);
    closePad();
  }
  function qRender(auto) {
    ui.qSetShow.textContent = qSet;
    ui.qNumShow.textContent = qTyped;
    ui.qHint.textContent = qTyped ? '' : 'type the number on the card';
    [...ui.qSets.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.s === qSet));
    if (!qTyped) { ui.qHits.innerHTML = ''; return; }
    const alt = qTyped.endsWith('a'), digits = qTyped.replace(/a$/, '');
    let hits = qMatches(qSet, digits);
    if (alt) hits = hits.filter(x => x.suf === 'a');
    // Three digits typed: add straight away only when exactly one card has that number and it has no alt-art or signature version.
    if (auto && digits.length >= 3) {
      const same = hits.filter(x => !x.pre && x.dig === digits.padStart(3, '0'));
      if (same.length === 1) { qAdd(same[0].c); return; }
    }
    ui.qHits.innerHTML = hits.length
      ? hits.slice(0, 12).map(x => `<button data-q="${esc(x.c.i)}"><b>${esc(x.pre + x.dig + (x.suf === 'a' ? 'a' : x.suf ? '★' : ''))}</b>${esc(x.c.n)}${qLabel(x) ? ` <small>${qLabel(x)}</small>` : ''}</button>`).join('')
      : `<div class="none">No ${esc(qSet)} card numbered ${esc(qTyped)}.</div>`;
  }
  ui.keys.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'del') qTyped = qTyped.slice(0, -1);
    else if (k === 'a') { if (/^\d+$/.test(qTyped)) qTyped += 'a'; }
    else if (!qTyped.endsWith('a') && qTyped.length < 4) qTyped += k;
    qRender(k !== 'del');
  });
  ui.qHits.addEventListener('click', e => { const b = e.target.closest('button[data-q]'); if (b) qAdd(IX.byId.get(b.dataset.q)); });
  ui.qSets.addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; qSet = b.dataset.s; qSetPicked = Date.now(); qRender(true); });
  let qSetPicked = 0;
  // Live, magnified view of the blue code box above the keys, so you can read the number off the card.
  function padZoomFrame() {
    if (ui.pad.hidden) return;
    const v = ui.video, c = ui.padZoom;
    if (running && v.videoWidth && geom) {
      const b = geom.box, mx = b.w * 0.08, my = b.h * 0.25;
      const sx = Math.max(0, (b.x - mx) * v.videoWidth), sy = Math.max(0, (b.y - my) * v.videoHeight);
      const sw = Math.min(v.videoWidth - sx, (b.w + 2 * mx) * v.videoWidth), sh = Math.min(v.videoHeight - sy, (b.h + 2 * my) * v.videoHeight);
      const W = Math.min(1100, Math.round(sw * 2)), H = Math.round(W * sh / sw);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
      c.hidden = false;
    } else c.hidden = true;
    padRaf = requestAnimationFrame(padZoomFrame);
  }
  function openPad() {
    qTyped = ''; ui.pad.hidden = false; ui.padBack.hidden = false; qRender(); padZoomFrame();
  }
  function closePad() { ui.pad.hidden = true; ui.padBack.hidden = true; cancelAnimationFrame(padRaf); qTyped = ''; }
  ui.qOpen.onclick = openPad;
  ui.padClose.onclick = closePad;
  ui.padBack.onclick = closePad;
  function qFillSets() {
    const order = SET_ORDER.slice().reverse(); // newest first
    ui.qSets.innerHTML = order.map(c => `<button data-s="${c}">${c}</button>`).join('');
    const last = log[log.length - 1], lc = last && IX && IX.byId.get(last.id);
    qSet = lc ? lc.s : order[0];
  }
  // The set follows whatever you're scanning, unless you picked one yourself in the last 20 seconds.
  function qFollow(card) { if (card && card.s && ui.pad.hidden && Date.now() - qSetPicked > 20000 && SET_ORDER.includes(card.s)) qSet = card.s; }
  ui.manualIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ui.manualBtn.onclick(); } });


  /* ---- Card pictures. Riot's image CDN resizes and re-encodes on request: WebP at quality 75 is about 13 times smaller
     than the PNG it sends by default (34 KB vs 449 KB at 480 px wide), which was most of the wait after a card was added.
     If WebP fails, the full PNG is tried, then the picture is hidden. The keypad also fetches the pictures of the cards
     the number you're typing could still become, so the picture is usually there the moment the card is added. ---- */
  // card pictures: Riot's gallery, or (v2.5) a file in this app's img/ folder for cards the gallery doesn't have (runes)
  const LOCAL_IMG = m => /^img\//.test(m);
  const imgFull = card => LOCAL_IMG(card.m) ? card.m : DATA.img + card.m;
  const imgOf = (card, w) => LOCAL_IMG(card.m) ? card.m : DATA.img + card.m + `?w=${w}&fm=webp&q=75`;
  function setImg(el, card, w) {
    const full = imgFull(card), src = imgOf(card, w);
    el.onerror = () => { el.onerror = () => { el.hidden = true; el.classList.remove('ld'); }; el.src = full; };
    if (el.dataset.src !== full) {
      el.dataset.src = full; el.classList.add('ld'); // dim the old picture until the new one is in, so it never shows the wrong card
      el.onload = () => el.classList.remove('ld');
      el.src = src;
      if (el.complete && el.naturalWidth) el.classList.remove('ld');
    }
    el.alt = card.n; el.hidden = false;
  }
  const warmed = new Set(), warmKeep = [];
  function warmImg(card, w) {
    if (!card || !card.m || !DATA || !DATA.img) return;
    const u = imgOf(card, w); if (warmed.has(u)) return;
    warmed.add(u); const i = new Image(); i.decoding = 'async'; i.src = u;
    warmKeep.push(i); if (warmKeep.length > 60) warmKeep.shift();
  }

  /* ---- Keypad mode: a full-screen keypad for typing a whole stack in by number, no camera.
     The set stays picked until you change it (remembered between visits). Every card goes into the list like a
     scanned one, with its picture, stats, pile cue and sound. ---- */
  const kp = { el: $('#kp'), open: $('#kpOpen'), done: $('#kpDone'), sets: $('#kpSets'), card: $('#kpCard'), img: $('#kpImg'), code: $('#kpCode'), name: $('#kpName'), stats: $('#kpStats'),
    pile: $('#kpPile'), pileName: $('#kpPileName'), pileSub: $('#kpPileSub'), foil: $('#kpFoil'), again: $('#kpAgain'), state: $('#kpState'), recent: $('#kpRecent'),
    setShow: $('#kpSetShow'), num: $('#kpNum'), hint: $('#kpHint'), hits: $('#kpHits'), keys: $('#kpKeys'), count: $('#kpCount'), batch: $('#kpBatch') };
  let kpSet = store.get('kpSet', null), kpTyped = '', kpRecs = [], kpBad = false, kpWake = null;
  function kpFillSets() {
    const order = SET_ORDER.slice().reverse(); // newest first
    if (!order.includes(kpSet)) kpSet = order[0];
    kp.sets.innerHTML = order.map(c => `<button data-s="${c}" title="${esc(SET_NAMES[c] || c)}">${c}</button>`).join('');
  }
  const kpLive = () => kpRecs.filter(r => r.dc ? dcOn() : log.includes(r));
  function kpPulse(cls, color) {
    kp.card.classList.remove('go', 'miss'); void kp.card.offsetWidth;
    if (color) kp.card.style.setProperty('--kpc', color);
    kp.card.classList.add(cls);
  }
  const PILE_COL = { top: 'var(--acc)', meta: '#5fc98a', misc: '#b48cf0', junk: '#7a828f', dFury: '#ef5a4c', dCalm: '#3fbf6e', dMind: '#4c9aff', dBody: '#f39a3d', dChaos: '#a66be0', dOrder: '#e8c23a', dTwo: '#c9ced6', deck: '#ff4fa3', dbl: '#ffd27a', slv: '#7fd3ff', pmeta: '#3fbf6e', played: '#8fd9a8', bulk: '#7a828f' };
  // The card panel: the last copy added (from here or from the camera).
  function kpShowCard(state) {
    let card = lastCard, rec = lastRec && log.includes(lastRec) ? lastRec : null;
    if (!rec && log.length) { rec = log[log.length - 1]; card = IX && IX.byId.get(rec.id); } // after a reload: the last card in the list
    kp.state.textContent = state || '';
    if (!rec) {
      kp.img.hidden = true; kp.code.textContent = ''; kp.name.textContent = 'Pick the set, then type the number on each card';
      kp.stats.innerHTML = '<span></span><span></span><span></span>'; kp.pile.hidden = true; kp.foil.disabled = true; kp.again.disabled = !log.length;
      return;
    }
    if (card && DATA && DATA.img && card.m) setImg(kp.img, card, 480);
    else kp.img.hidden = true;
    kp.code.textContent = card ? `${card.c} · ${card.r}${binders.length > 1 ? ' · ' + rec.binder : ''}` : rec.id;
    kp.name.innerHTML = esc(card ? card.n : 'Code not in card list') + (rec.foil ? `<span class="nameStar" aria-label="foil">${STAR}</span>` : '');
    kp.stats.innerHTML = chipsFor(card, rec);
    showOwn($('#kpOwn'), card);
    const pl = pileOf(card);
    if (pl && settings.pile !== '0') { kp.pile.className = 'pile kpPile pile-' + pl.p + (pl.tl ? ' tl' : ''); kp.pile.hidden = false; kp.pileName.textContent = pl.name || PILES[pl.p]; kp.pileSub.textContent = pl.sub || ''; }
    else kp.pile.hidden = true;
    const canFoil = !!card && card.f === 'b';
    kp.foil.disabled = !canFoil; kp.foil.setAttribute('aria-pressed', !!rec.foil);
    kp.foil.querySelector('span').textContent = canFoil ? (rec.foil ? 'Foil ✓' : 'Make foil') : card && card.f === 'f' ? 'Foil only' : 'No foil';
    kp.again.disabled = !log.length;
  }
  function kpShowList() {
    const live = kpLive(), n = live.length;
    kp.count.textContent = dcOn() ? `${n} added · ${dc.scans.length} in the ${dc.list.name} check` : `${n} added · ${log.length} in list`;
    kp.recent.innerHTML = n ? live.slice(-12).reverse().map(r => {
      const c = IX && IX.byId.get(r.id), pl = pileOf(c, true);
      return `<span class="pile-${pl ? pl.p : 'junk'}"><b>${esc(c ? c.s + ' ' + c.c.split('/')[0].replace(/^[A-Z]+-?/, '') : r.id)}</b>${esc(c ? c.n : '')}${r.foil ? ' ✦' : ''}</span>`;
    }).join('') : '<span class="none">Cards added here: none yet</span>';
  }
  function kpAdd(c, how) {
    const rec = addCard(c); if (!rec) return;
    afterAdd(c, rec, how || 'Added by keypad'); markHandled(c.i);
    kpRecs.push(rec); kpTyped = ''; kpBad = false;
    const pl = pileOf(c); kpPulse('go', pl ? PILE_COL[pl.p] : null);
    kpRender(); kpShowCard(`Added ${c.n}${rec.foil ? ' (foil)' : ''}`); kpShowList();
  }
  function kpMatches() {
    const alt = kpTyped.endsWith('a'), digits = kpTyped.replace(/a$/, '');
    let hits = qMatches(kpSet, digits); if (alt) hits = hits.filter(x => x.suf === 'a');
    return { hits, digits, alt };
  }
  function kpRender(auto) {
    kp.setShow.textContent = kpSet;
    [...kp.sets.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.s === kpSet));
    kp.num.textContent = kpTyped; kp.num.classList.toggle('bad', kpBad);
    if (!kpTyped) { kp.hint.textContent = ''; kp.hits.innerHTML = `<div class="none">Type the number on the card, e.g. 011 from ${esc(kpSet)} • 011. Runes: type the number, then tap it.</div>`; return; }
    const { hits, digits } = kpMatches();
    kpWarm(digits);
    // Three digits: add straight away when exactly one card has that number (no alt art or signature version).
    if (auto && digits.length >= 3) {
      const same = hits.filter(x => !x.pre && x.dig === digits.padStart(3, '0'));
      if (same.length === 1) { kpAdd(same[0].c); return; }
      if (!hits.length && !kpBad) { kpBad = true; beep(false); kpPulse('miss'); kp.num.classList.add('bad'); }
    }
    kp.hint.textContent = kpBad ? 'not found: type the next number' : hits.length > 1 && digits.length >= 3 ? 'tap one, or OK for the regular' : '';
    kp.hits.innerHTML = hits.length
      ? hits.slice(0, 12).map(x => `<button data-q="${esc(x.c.i)}"><b>${esc(x.pre + x.dig + (x.suf === 'a' ? 'a' : x.suf ? '★' : ''))}</b>${esc(x.c.n)}${qLabel(x) ? ` <small>${qLabel(x)}</small>` : ''}</button>`).join('')
      : `<div class="none">No ${esc(kpSet)} card numbered ${esc(kpTyped)}.</div>`;
  }
  // Two digits typed: fetch the pictures of the cards the number can still become (at most ten numbers, plus alt arts).
  function kpWarm(digits) {
    if (!IX || !/^\d{2}$/.test(digits)) return;
    for (const c of IX.byId.values()) {
      if (!c.i.startsWith(kpSet + '-')) continue;
      const m = c.i.slice(kpSet.length + 1).match(/^(\d{3})(a|-STAR)?$/);
      if (m && m[1].startsWith(digits)) warmImg(c, 480);
    }
  }
  function kpKey(k) {
    if (k === 'ok') {
      if (!kpTyped) return;
      const { hits, digits } = kpMatches();
      const pick = hits.find(x => !x.pre && !x.suf && x.dig === digits.padStart(3, '0')) || (hits.length === 1 ? hits[0] : null);
      if (pick) kpAdd(pick.c); else { beep(false); kpPulse('miss'); kpBad = true; kpRender(); }
      return;
    }
    if (k === 'undo') {
      const last = log[log.length - 1]; if (!last) return;
      const name = recName(last) + (last.foil ? ' (foil)' : '');
      undo(); kpTyped = ''; kpBad = false; kpRender(); kpShowCard(`Undid ${name}`); kpShowList(); return;
    }
    if (k === 'nf') { setNextFoil(!nextFoil); return; }
    if (kpBad && k !== 'del') { kpTyped = ''; kpBad = false; } // a number that wasn't found: the next key starts a new one
    if (k === 'del') { kpTyped = kpTyped.slice(0, -1); kpBad = false; }
    else if (k === 'a') { if (/^\d+$/.test(kpTyped)) kpTyped += 'a'; }
    else if (!kpTyped.endsWith('a') && kpTyped.length < 4) kpTyped += k;
    kpRender(k !== 'del');
  }
  kp.keys.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) kpKey(b.dataset.k); });
  kp.hits.addEventListener('click', e => { const b = e.target.closest('button[data-q]'); if (b) kpAdd(IX.byId.get(b.dataset.q)); });
  kp.sets.addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; kpSet = b.dataset.s; store.set('kpSet', kpSet); kpTyped = ''; kpBad = false; kpRender(); });
  kp.foil.onclick = () => {
    if (!lastRec || !lastCard) return;
    setFoil(lastRec, !lastRec.foil); afterAdd(lastCard, lastRec, lastRec.foil ? 'Changed to foil' : 'Changed to normal', true);
    kpShowCard(lastRec.foil ? 'Changed to foil' : 'Changed to normal'); kpShowList();
  };
  kp.again.onclick = () => {
    const n = log.length; ui.again.onclick(); if (log.length === n) return;
    const rec = log[log.length - 1]; kpRecs.push(rec); cueFor(lastCard);
    const pl = pileOf(lastCard); kpPulse('go', pl ? PILE_COL[pl.p] : null);
    kpShowCard('Added another copy'); kpShowList();
  };
  kp.batch.onclick = () => ui.foil.onclick();
  // A keyboard works too (a computer, or a Bluetooth numpad): digits, a, Backspace, Enter = OK, Escape = Done.
  document.addEventListener('keydown', e => {
    if (kp.el.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    // not while My collection or a question is open on top of the keypad, or while typing in a field
    if (!mc.cv.hidden || !mc.det.hidden || ui.dlg.open || (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    const k = e.key;
    if (/^\d$/.test(k)) kpKey(k); else if (k === 'a' || k === 'A') kpKey('a'); else if (k === 'Backspace') kpKey('del');
    else if (k === 'Enter') kpKey('ok'); else if (k === '-' || k === 'u') kpKey('undo'); else if (k === 'Escape') kpClose(); else return;
    e.preventDefault();
  });
  async function kpOpenIt() {
    if (!IX) return;
    kp.el.hidden = false; document.body.classList.add('kpOn');
    kpTyped = ''; kpBad = false; kp.batch.setAttribute('aria-pressed', foilBatch);
    kpRender(); kpShowCard(''); kpShowList();
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { /* no audio */ }
    await kpLock();
  }
  // The phone drops a wake lock whenever the page is hidden (app switch, lock button), so take it again on the way back.
  async function kpLock() {
    try {
      if (navigator.wakeLock && !kpWake && !kp.el.hidden && !document.hidden) {
        kpWake = await navigator.wakeLock.request('screen');
        kpWake.addEventListener('release', () => { kpWake = null; });
      }
    } catch (e) { /* optional */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kpLock(); });
  function kpClose() {
    kp.el.hidden = true; document.body.classList.remove('kpOn');
    try { if (kpWake) kpWake.release(); } catch (e) { /* ignore */ }
    kpWake = null; render();
    const n = kpLive().length; if (n) toast(`${n} card${n === 1 ? '' : 's'} added by keypad`);
  }
  kp.open.onclick = kpOpenIt;
  kp.done.onclick = kpClose;


  /* ---- My collection: rift-collection.json from the box sorter, opened on the phone.
     Browse and search every card (count, foil, which box or deck, price, play rate), show "In collection" while
     scanning or typing, and change it (−1, +1, move a copy, add a copy) then save it back for the sorter.
     Kept on the phone as riftscan.mycoll = { coll, saved, name, openedAt }; coll is the sorter's format:
     boxes [{id, kind top|meta|misc|junk|deck, name, list?}], items {boxId: {'ID|n' | 'ID|f': copies}}. ---- */
  let my = store.get('mycoll', null), myIdx = new Map(), myUndo = [], cvBox = '', cvShown = 150, cvCur = null;
  const mc = { sum: $('#mcSum'), note: $('#mcNote'), open: $('#mcOpenIn'), browse: $('#mcBrowse'), save: $('#mcSave'), hdr: $('#collBtn'),
    cv: $('#cv'), cvSum: $('#cvSum'), q: $('#cvQ'), boxes: $('#cvBoxes'), set: $('#cvSet'), foil: $('#cvFoil'), sort: $('#cvSort'), count: $('#cvCount'),
    list: $('#cvList'), more: $('#cvMore'), undo: $('#cvUndo'), cvSave: $('#cvSave'), done: $('#cvDone'),
    det: $('#cvDet'), back: $('#cvBack'), dTitle: $('#cvDTitle'), dUndo: $('#cvDUndo'), dImg: $('#cvDImg'), dInfo: $('#cvDInfo'), where: $('#cvWhere'),
    addBox: $('#cvAddBox'), addFoil: $('#cvAddFoil'), addBtn: $('#cvAddBtn'), decks: $('#cvDecks'), decksWrap: $('#cvDecksWrap'), other: $('#cvOther'), otherWrap: $('#cvOtherWrap') };
  const keyOf = (id, foil) => id + '|' + (foil ? 'f' : 'n');
  const myBox = id => my && my.coll.boxes.find(b => b.id === id);
  const boxLabel = b => b.name + (b.kind === 'deck' ? ' (deck)' : '');
  function myReindex() {
    myIdx = new Map();
    if (!my) return;
    for (const b of my.coll.boxes) for (const [k, n] of Object.entries(my.coll.items[b.id] || {})) {
      if (!(n > 0)) continue;
      const bar = k.lastIndexOf('|'), id = k.slice(0, bar), foil = k.slice(bar + 1) === 'f';
      if (!myIdx.has(id)) myIdx.set(id, []);
      myIdx.get(id).push({ box: b, foil, n });
    }
  }
  const myCount = id => (myIdx.get(id) || []).reduce((a, x) => a + x.n, 0);
  const myTotal = () => [...myIdx.values()].reduce((a, w) => a + w.reduce((x, y) => x + y.n, 0), 0);
  const whenStr = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  function whereText(w) {
    const by = new Map(); // one entry per box: normal ×n, foil ✦n
    for (const x of w) { const e = by.get(x.box.id) || { box: x.box, n: 0, f: 0 }; if (x.foil) e.f += x.n; else e.n += x.n; by.set(x.box.id, e); }
    return [...by.values()].map(e => `${e.box.name}${e.n ? ' ×' + e.n : ''}${e.f ? ' ✦' + e.f : ''}`).join(' · ');
  }
  // One line for the read panel and keypad: where this printing is in the collection.
  function ownText(card) {
    if (!my || !card) return { t: '', none: false };
    const w = myIdx.get(card.i) || [], n = w.reduce((a, x) => a + x.n, 0);
    if (n) return { t: `In collection ${n}: ${whereText(w)}`, none: false };
    const other = (byName.get(normName(card.n)) || []).filter(c => c.i !== card.i).reduce((a, c) => a + myCount(c.i), 0);
    return { t: other ? `Not in collection (${other} of other printings)` : 'Not in your collection', none: true };
  }
  function showOwn(el, card) { const o = ownText(card); el.textContent = o.t; el.classList.toggle('none', o.none); }
  function mcStatus() {
    document.body.classList.toggle('hasColl', !!my);
    const ch = my ? my.coll.changes || 0 : 0;
    if (!my) {
      mc.sum.textContent = '';
      mc.note.innerHTML = 'Open <b>rift-collection.json</b> (in your Riftbound folder in Files) to look through every card you own, see where a card is while you scan, and make changes to save back.';
    } else {
      const total = myTotal();
      mc.sum.textContent = `${total} cards`;
      mc.note.innerHTML = `${esc(my.name || 'rift-collection.json')}, saved ${esc(whenStr(Date.parse(my.saved)))}` +
        (ch ? ` · <b>${ch} change${ch === 1 ? '' : 's'} not saved yet</b>` : '') + '. Open it again after saving it on the computer.';
    }
    mc.save.hidden = !ch;
    mc.save.innerHTML = `<svg class="ic"><use href="#i-share"/></svg>Save ${ch} change${ch === 1 ? '' : 's'}`;
    mc.browse.disabled = false;
    mc.undo.disabled = mc.dUndo.disabled = !myUndo.length;
    mc.cvSave.disabled = !ch; mc.cvSave.textContent = ch ? `Save (${ch})` : 'Save';
    if (my) {
      let val = 0; for (const [id, w] of myIdx) { const p = priceOf(id); if (p != null) val += p * w.reduce((a, x) => a + x.n, 0); }
      mc.cvSum.textContent = `${myTotal()} cards · ${money(val) || '$0'} · file saved ${whenStr(Date.parse(my.saved))}`;
    } else mc.cvSum.textContent = 'No file open';
  }
  function myPersist() { store.set('mycoll', my); }
  // Apply ops [{box, key, d}] (d = +n / −n), as one change; Undo reverses the whole group.
  function myApply(ops, noUndo) {
    for (const o of ops) {
      const it = my.coll.items[o.box] || (my.coll.items[o.box] = {});
      const v = (it[o.key] || 0) + o.d;
      if (v > 0) it[o.key] = v; else delete it[o.key];
    }
    if (!noUndo) { myUndo.push(ops); if (myUndo.length > 50) myUndo.shift(); my.coll.changes = (my.coll.changes || 0) + 1; }
    else my.coll.changes = Math.max(0, (my.coll.changes || 0) - 1);
    myPersist(); myReindex(); mcStatus(); mcRefresh();
  }
  function mcRefresh() {
    if (!mc.cv.hidden) cvRender(true);
    if (!mc.det.hidden && cvCur) cvDetail(cvCur, true);
    if (lastCard) { showOwn($('#readOwn'), lastCard); }
    if (!kp.el.hidden) showOwn($('#kpOwn'), lastCard);
  }
  function myUndoLast() {
    const ops = myUndo.pop(); if (!ops) return;
    myApply(ops.map(o => ({ box: o.box, key: o.key, d: -o.d })), true);
    toast('Undid the last change');
  }
  async function mcOpenFile(f) {
    let d; try { d = JSON.parse(await f.text()); } catch (e) { toast(`${f.name} isn't a collection file`); return; }
    if (!d || d.app !== 'rift-box-collection' || !d.coll || !Array.isArray(d.coll.boxes) || typeof d.coll.items !== 'object') { toast(`${f.name} isn't a collection file from the box sorter`); return; }
    const go = () => {
      my = { coll: d.coll, saved: d.saved || new Date().toISOString(), name: f.name, openedAt: Date.now() };
      my.coll.changes = 0; myUndo = []; myPersist(); myReindex(); mcStatus(); cvFillBoxes(); mcRefresh();
      toast(`Opened ${f.name}: ${myTotal()} cards in ${my.coll.boxes.length} boxes and decks`);
    };
    if (my && my.coll.changes) confirmAsk(`Open ${f.name} (saved ${whenStr(Date.parse(d.saved))})? Your ${my.coll.changes} unsaved change${my.coll.changes === 1 ? '' : 's'} on the phone will be lost. Save them first if you want them.`, 'Open', go);
    else go();
  }
  mc.open.onchange = () => { const f = mc.open.files[0]; mc.open.value = ''; if (f) mcOpenFile(f); };
  // Save: the same file the box sorter writes, so its Open file takes it. Share sheet → Save to Files → Riftbound folder.
  async function mcSaveFile() {
    if (!my) return;
    const saved = new Date().toISOString();
    const out = Object.assign({}, my.coll, { changes: 0, savedAt: Date.parse(saved) });
    const json = JSON.stringify({ app: 'rift-box-collection', version: 1, saved, from: 'phone', coll: out }, null, 1);
    const file = new File([json], 'rift-collection.json', { type: 'application/json' });
    const done = () => { my.saved = saved; my.coll.changes = 0; my.coll.savedAt = Date.parse(saved); myUndo = []; myPersist(); mcStatus(); toast('Saved. On the computer: box sorter → Collection → Open file'); };
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'rift-collection.json' }); done(); return; } }
    catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = 'rift-collection.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); done();
  }
  mc.save.onclick = mc.cvSave.onclick = mcSaveFile;
  mc.undo.onclick = mc.dUndo.onclick = myUndoLast;

  /* browse */
  function cvFillBoxes() {
    if (my && cvBox && !myBox(cvBox)) cvBox = '';
    const count = id => Object.values((my && my.coll.items[id]) || {}).reduce((a, n) => a + n, 0);
    mc.boxes.innerHTML = `<button data-b="" aria-pressed="${!cvBox}">All<b>${my ? myTotal() : 0}</b></button>` +
      (my ? my.coll.boxes.map(b => `<button data-b="${esc(b.id)}" aria-pressed="${cvBox === b.id}">${esc(b.name)}<b>${count(b.id)}</b></button>`).join('') : '');
  }
  function cvRows() {
    const q = normName(mc.q.value), qRaw = mc.q.value.trim().toUpperCase(), num = /^\d{1,3}$/.test(qRaw) ? +qRaw : null;
    const set = mc.set.value, foil = mc.foil.value;
    const hit = c => {
      if (set && c.s !== set) return false;
      if (!q) return true;
      if (num != null) { const m = c.i.match(/-[A-Z]*(\d+)/); return !!m && +m[1] === num; }
      return normName(c.n).includes(q) || c.i.includes(qRaw) || c.c.toUpperCase().includes(qRaw);
    };
    const rows = [];
    for (const [id, w0] of myIdx) {
      const card = IX.byId.get(id); if (card && !hit(card)) continue;
      if (!card && (set || (q && !id.includes(qRaw)))) continue;
      const w = w0.filter(x => (!cvBox || x.box.id === cvBox) && (!foil || (foil === 'f') === x.foil));
      const n = w.reduce((a, x) => a + x.n, 0); if (!n) continue;
      rows.push({ id, card, w, n });
    }
    const pr = r => priceOf(r.id) || 0, play = r => r.card && USAGE && USAGE.cur && byName ? rateIn(r.card, USAGE.cur) : 0;
    const nm = r => r.card ? r.card.n : r.id;
    const numKey = r => (r.card ? SET_ORDER.indexOf(r.card.s) : 99) * 10000 + (parseInt((r.id.match(/-[A-Z]*(\d+)/) || [])[1], 10) || 0);
    const by = { name: (a, b) => nm(a).localeCompare(nm(b)) || a.id.localeCompare(b.id), num: (a, b) => numKey(a) - numKey(b) || a.id.localeCompare(b.id),
      price: (a, b) => pr(b) - pr(a), value: (a, b) => pr(b) * b.n - pr(a) * a.n, n: (a, b) => b.n - a.n || nm(a).localeCompare(nm(b)), play: (a, b) => play(b) - play(a) || nm(a).localeCompare(nm(b)) }[mc.sort.value];
    rows.sort(by);
    // Searching also lists printings you don't own (to look one up, or to add it).
    let extra = [];
    if (q && q.length >= 2 && !cvBox && foil !== 'f') extra = DATA.cards.filter(c => !myIdx.has(c.i) && hit(c)).slice(0, 30);
    else if (num != null && !cvBox) extra = DATA.cards.filter(c => !myIdx.has(c.i) && hit(c)).slice(0, 30);
    return { rows, extra };
  }
  const cvThumb = card => card && DATA.img && card.m ? `<img loading="lazy" decoding="async" alt="" src="${esc(imgOf(card, 240))}" onerror="if(this.dataset.f){this.onerror=null;this.removeAttribute('src');this.classList.add('noimg')}else{this.dataset.f=1;this.src='${esc(imgFull(card))}'}">` : '<img alt="" class="noimg">';
  function cvRender(keep) {
    if (!keep) cvShown = 150;
    mcStatus();
    if (!my) { mc.list.innerHTML = '<li class="sep">Open rift-collection.json first: tap Done, then Open file under My collection.</li>'; mc.count.textContent = ''; mc.more.hidden = true; return; }
    const { rows, extra } = cvRows();
    const copies = rows.reduce((a, r) => a + r.n, 0);
    let val = 0; for (const r of rows) { const p = priceOf(r.id); if (p != null) val += p * r.n; }
    mc.count.textContent = `${rows.length} printing${rows.length === 1 ? '' : 's'} · ${copies} cop${copies === 1 ? 'y' : 'ies'} · ${money(val) || '$0'}`;
    const li = r => {
      const c = r.card, p = priceOf(r.id), cl = classify(c);
      return `<li data-id="${esc(r.id)}">${cvThumb(c)}<div class="t"><b>${esc(c ? c.n : r.id)}</b><small>${esc(c ? c.c + ' · ' + c.r : 'not in card list')}${cl ? ' · ' + esc(cl.label) : ''}</small><small class="w">${esc(whereText(r.w))}</small></div><div class="r"><b>${r.n}</b><small>${p != null ? money(p) : ''}</small></div></li>`;
    };
    let html = rows.slice(0, cvShown).map(li).join('');
    if (!rows.length) html = `<li class="sep">No cards you own match.</li>`;
    if (extra.length && cvShown >= rows.length) html += `<li class="sep">Not in your collection</li>` + extra.map(c => { const p = priceOf(c.i); return `<li class="unowned" data-id="${esc(c.i)}">${cvThumb(c)}<div class="t"><b>${esc(c.n)}</b><small>${esc(c.c + ' · ' + c.r)}</small></div><div class="r"><b>0</b><small>${p != null ? money(p) : ''}</small></div></li>`; }).join('');
    mc.list.innerHTML = html;
    mc.more.hidden = rows.length <= cvShown;
    mc.more.textContent = `Show more (${rows.length - cvShown} left)`;
  }
  mc.more.onclick = () => { cvShown += 300; cvRender(true); };
  mc.list.addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) cvDetail(li.dataset.id); });
  let cvQT = null;
  mc.q.addEventListener('input', () => { clearTimeout(cvQT); cvQT = setTimeout(() => { cvRender(); mc.cv.scrollTop = 0; }, 150); });
  mc.set.onchange = mc.foil.onchange = mc.sort.onchange = () => { store.set('cvSort', mc.sort.value); cvRender(); mc.cv.scrollTop = 0; };
  mc.boxes.addEventListener('click', e => { const b = e.target.closest('button[data-b]'); if (!b) return; cvBox = b.dataset.b; cvFillBoxes(); cvRender(); mc.cv.scrollTop = 0; });

  /* one card */
  function cvDetail(id, keep) {
    cvCur = id;
    const card = IX.byId.get(id), w = myIdx.get(id) || [], n = w.reduce((a, x) => a + x.n, 0);
    mc.dTitle.textContent = card ? card.n : id;
    if (card && DATA.img && card.m) setImg(mc.dImg, card, 480);
    else mc.dImg.hidden = true;
    const p = priceOf(id), cl = classify(card), pl = card ? pileOf(card, true) : null;
    const nN = w.filter(x => !x.foil).reduce((a, x) => a + x.n, 0), nF = n - nN;
    mc.dInfo.innerHTML = `<div class="nm">${esc(card ? card.n : id)}</div><div class="cd">${esc(card ? `${card.c} · ${card.r} · ${SET_NAMES[card.s] || card.s}${card.f === 'f' ? ' · foil only' : card.f === 'n' ? ' · no foil' : ''}` : 'not in card list')}</div>` +
      (cl ? `<div class="ln t-${cl.k}">${esc(cl.label)}</div>` : '') +
      `<div class="ln">${p != null ? money(p) + ' each' : 'No price'}${p != null && n ? ` · ${money(p * n)} for yours` : ''}</div>` +
      (pl ? `<div class="ln">Sorts to: <b>${esc(pl.name ? pl.name + (/\bdeck$/i.test(pl.name) ? '' : ' deck') : PILES[pl.p])}</b>${pl.sub ? ' · ' + esc(pl.sub) : ''}</div>` : '') +
      `<div class="tot">You own <b>${n}</b>${n ? ` (${nN} normal, ${nF} foil)` : ''}</div>`;
    const boxes = my ? my.coll.boxes : [];
    const opt = (cur) => `<option value="">Move 1…</option>` + boxes.filter(b => b.id !== cur).map(b => `<option value="${esc(b.id)}">${esc(boxLabel(b))}</option>`).join('');
    mc.where.innerHTML = w.length ? w.slice().sort((a, b) => boxes.indexOf(a.box) - boxes.indexOf(b.box) || a.foil - b.foil).map(x =>
      `<li data-box="${esc(x.box.id)}" data-key="${esc(keyOf(id, x.foil))}"><span class="bx">${esc(x.box.name)}${x.box.kind === 'deck' ? '<small>deck</small>' : ''}${x.foil ? ` <small>${STAR}foil</small>` : ''}</span><span class="n">×${x.n}</span><button data-a="-" aria-label="Remove 1">−</button><button data-a="+" aria-label="Add 1">+</button><select data-a="mv" aria-label="Move 1 copy to">${opt(x.box.id)}</select></li>`).join('')
      : `<li class="none">${my ? 'None in your collection.' : 'Open rift-collection.json to see this.'}</li>`;
    // add a copy: box + normal/foil (only what this card comes in)
    const prevBox = mc.addBox.value;
    mc.addBox.innerHTML = boxes.map(b => `<option value="${esc(b.id)}">${esc(boxLabel(b))}</option>`).join('');
    const suggest = w.length ? w[0].box.id : (pl && boxes.find(b => b.kind === pl.p) || boxes.find(b => b.kind !== 'deck') || {}).id;
    mc.addBox.value = keep && prevBox && boxes.some(b => b.id === prevBox) ? prevBox : suggest || '';
    const kinds = !card || card.f === 'b' ? ['n', 'f'] : [card.f];
    const prevF = mc.addFoil.value;
    mc.addFoil.innerHTML = kinds.map(k => `<option value="${k}">${k === 'f' ? 'Foil' : 'Normal'}</option>`).join('');
    if (keep && kinds.includes(prevF)) mc.addFoil.value = prevF;
    mc.addBtn.disabled = !my || !boxes.length;
    // deck lists that want this card (by name, any printing)
    const nn = card ? normName(card.n) : '';
    const dl = [];
    for (const b of boxes) if (b.kind === 'deck' && b.list && nn) {
      const main = b.list[nn], side = b.list[nn + '#side'];
      if (!main && !side) continue;
      const inDeck = Object.entries(my.coll.items[b.id] || {}).reduce((a, [k, c]) => { const cid = k.slice(0, k.lastIndexOf('|')), cc = IX.byId.get(cid); return a + (cc && normName(cc.n) === nn ? c : 0); }, 0);
      const want = (main ? main.n : 0) + (side ? side.n : 0);
      const px = (b.proxy || {})[nn] || 0, gap = want - inDeck - px;
      dl.push(`<div><b>${esc(b.name)}</b>: list ${main ? main.n : 0}${side ? ` + ${side.n} sideboard` : ''} · in the deck ${inDeck}${px ? ` · <small class="pxs">${px} prox${px === 1 ? 'y' : 'ies'}</small>` : ''}${gap > 0 ? ` · <small>missing ${gap}</small>` : ''}</div>`);
    }
    mc.decksWrap.hidden = !dl.length; mc.decks.innerHTML = dl.join('');
    // other printings of the same name
    const others = card ? (byName.get(nn) || []).filter(c => c.i !== id) : [];
    mc.otherWrap.hidden = !others.length;
    mc.other.innerHTML = others.map(c => { const k = myCount(c.i), pp = priceOf(c.i); return `<li data-id="${esc(c.i)}">${cvThumb(c)}<b>${esc(c.c)} <small>${esc(c.r)}</small></b><small>${pp != null ? money(pp) : ''}</small><b style="flex:none">${k ? 'own ' + k : '—'}</b></li>`; }).join('');
    mc.det.hidden = false; document.body.classList.add('cvOn');
    if (!keep) mc.det.scrollTop = 0;
    mcStatus();
  }
  mc.other.addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) cvDetail(li.dataset.id); });
  mc.where.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b || !my) return;
    const li = b.closest('li'), box = li.dataset.box, key = li.dataset.key;
    myApply([{ box, key, d: b.dataset.a === '+' ? 1 : -1 }]);
  });
  mc.where.addEventListener('change', e => {
    const s = e.target.closest('select[data-a="mv"]'); if (!s || !s.value || !my) return;
    const li = s.closest('li'), from = li.dataset.box, key = li.dataset.key, to = s.value;
    myApply([{ box: from, key, d: -1 }, { box: to, key, d: 1 }]);
    toast(`Moved 1 to ${myBox(to).name}`);
  });
  mc.addBtn.onclick = () => { if (!my || !cvCur || !mc.addBox.value) return; myApply([{ box: mc.addBox.value, key: keyOf(cvCur, mc.addFoil.value === 'f'), d: 1 }]); toast(`Added 1 to ${myBox(mc.addBox.value).name}`); };
  mc.back.onclick = () => { mc.det.hidden = true; cvCur = null; if (mc.cv.hidden) document.body.classList.remove('cvOn'); else cvRender(true); };
  function cvOpen() {
    if (!IX) return;
    mc.cv.hidden = false; document.body.classList.add('cvOn');
    cvFillBoxes(); cvRender(); mc.cv.scrollTop = 0;
  }
  function cvClose() { mc.cv.hidden = true; mc.det.hidden = true; cvCur = null; document.body.classList.remove('cvOn'); }
  mc.browse.onclick = mc.hdr.onclick = cvOpen;
  mc.done.onclick = cvClose;
  // From the read panel or keypad: tap the "In collection" line to open that card.
  $('#readOwn').onclick = () => { if (my && lastCard) cvDetail(lastCard.i); };
  $('#kpOwn').onclick = () => { if (my && lastCard) cvDetail(lastCard.i); };
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!mc.det.hidden) mc.back.onclick(); else if (!mc.cv.hidden) cvClose(); });

  /* ---- Set order (3.9; 3.10 one big picture, bulk only, Missing / Extra flags): a reference for putting a pile in
     number order, away from the computer. Pick a set and a color; it shows one card at a time in collector-number
     order (alt art and other versions right after their number, overnumbered at the end) with Next / Back (or swipe,
     or tap the picture). Foils count with the normal copies. Two-color cards (legends too) are their own pile.
     Runes, tokens and battlefields are left out (they live in Misc).
     With the collection file open it lists only cards in your bulk boxes (not decks, Toploaders or Misc) and how many.
     Missing (this card isn't in the pile; tap again for more copies) and + Extra (a card in the pile the list doesn't
     have) are kept as flags; "Fix my collection" applies them (−copies from bulk / +copies into Bulk) as one change
     you then save from My collection. Otherwise nothing is recorded but your place in each pile. ---- */
  const SO_COLS = [['Fury', 'red'], ['Calm', 'green'], ['Mind', 'blue'], ['Body', 'orange'], ['Chaos', 'purple'], ['Order', 'yellow'], ['Two', 'two-color'], ['BF', 'battlefields']];
  const SO_SETS = ['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD'];
  const so = { el: $('#so'), set: $('#soSet'), col: $('#soCol'), src: $('#soSrc'), main: $('#soMain'), card: $('#soCard'), img: $('#soImg'),
    num: $('#soNum'), name: $('#soName'), meta: $('#soMeta'), have: $('#soHave'), flag: $('#soFlag'), prev: $('#soPrev'), next: $('#soNext'),
    pos: $('#soPos'), miss: $('#soMiss'), extra: $('#soExtra'), empty: $('#soEmpty'), flagsBtn: $('#soFlagsBtn'), undo: $('#soUndo'), up: $('#soUp'),
    xs: $('#soXSheet'), xPre: $('#soXPre'), xIn: $('#soXIn'), xFoil: $('#soXFoil'), xHit: $('#soXHit'), xAdd: $('#soXAdd'), xCancel: $('#soXCancel'),
    fs: $('#soFSheet'), fList: $('#soFList'), fClose: $('#soFClose'), fClear: $('#soFClear'), fApply: $('#soFApply'), fNote: $('#soFNote') };
  let soS = Object.assign({ set: 'OGN', col: 'Fury', at: {} }, store.get('setorder', {})), soList = [], soI = 0;
  let soFl = store.get('setorderFlags', []); // [{id, k: 'm' | 'x', n, foil}]
  const soSave = () => store.set('setorder', soS), soFlSave = () => store.set('setorderFlags', soFl);
  // Undo (3.11): every flag change (Missing, + Extra, ✕, Clear all, Fix my collection) can be taken back, newest first
  let soHist = [];
  const soPush = (label, ops) => { soHist.push({ fl: JSON.stringify(soFl), label, ops }); if (soHist.length > 60) soHist.shift(); };
  // 3.11: battlefields are in (their own pile); runes and tokens aren't.
  // 3.12: the only colorless pile is Battlefields: a colorless champion (Neeko - Blending In) goes with Two-color, and
  // the colorless tokens numbered in the main set (Recruit, Sprite: OGN-271…274, no champion/legend mark) stay out.
  const SO_DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
  const soDoms = c => (c.dd && c.dd.length ? c.dd : c.d ? [c.d] : []).filter(x => SO_DOMS.includes(x));
  const soSkip = c => / Rune$/.test(c.n) || /-(R|T)\d/.test(c.i) || (c.t !== 'B' && !soDoms(c).length && !c.k);
  const soColOf = c => { if (c.t === 'B') return 'BF'; const d = soDoms(c); return d.length === 1 ? d[0] : 'Two'; };
  function soKey(c) { // collector-number order: 029, 029a, 029b, 029-STAR, … then SP specials
    const m = c.i.match(/^[A-Z]+-(SP)?(\d+)([a-z]?)(?:-(.+))?$/);
    if (!m) return [9, 0, c.i];
    return [m[1] ? 1 : 0, +m[2], (m[3] || '') + (m[4] ? '~' + m[4] : '')];
  }
  const soCmp = (a, b) => { const x = soKey(a), y = soKey(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); };
  const soIsBulk = b => !['deck', 'top', 'misc'].includes(b.kind);
  // copies in the bulk boxes (battlefields: bulk and Misc, where they're kept): { n, f, w: [{box, foil, n}] }
  function soHave(id) {
    const bf = IX && IX.byId.get(id) && IX.byId.get(id).t === 'B';
    const w = (myIdx.get(id) || []).filter(x => soIsBulk(x.box) || (bf && x.box.kind === 'misc'));
    return { n: w.reduce((a, x) => a + x.n, 0), f: w.filter(x => x.foil).reduce((a, x) => a + x.n, 0), w };
  }
  const soNumOf = c => { const m = c.c.match(/^[A-Z]+-([^/]+)(?:\/(\d+))?/); return { top: m ? m[1] : c.i, of: m && m[2] ? m[2] : '' }; };
  function soBuild() {
    const all = DATA.cards.filter(c => c.s === soS.set && !soSkip(c) && soColOf(c) === soS.col).sort(soCmp);
    soList = my ? all.filter(c => soHave(c.i).n > 0) : all;
    return all;
  }
  function soFillPickers() {
    const inSet = s => DATA.cards.filter(c => c.s === s && !soSkip(c));
    so.set.innerHTML = SO_SETS.filter(s => inSet(s).length).map(s => `<option value="${s}">${esc(SET_NAMES[s] || s)}</option>`).join('');
    if (![...so.set.options].some(o => o.value === soS.set)) soS.set = so.set.options[0].value;
    so.set.value = soS.set;
    const cards = inSet(soS.set);
    so.col.innerHTML = SO_COLS.map(([k, word]) => {
      const cs = cards.filter(c => soColOf(c) === k), n = my ? cs.filter(c => soHave(c.i).n > 0).length : cs.length;
      return cs.length ? `<option value="${k}">${k === 'Two' ? 'Two-color' : k === 'BF' ? 'Battlefields' : `${k} · ${word}`} (${n})</option>` : '';
    }).join('');
    if (![...so.col.options].some(o => o.value === soS.col)) soS.col = so.col.options[0] ? so.col.options[0].value : 'Fury';
    so.col.value = soS.col;
    so.src.innerHTML = my ? `Only cards in your ${soS.col === 'BF' ? 'bulk and Misc' : 'bulk'} · ${esc(my.name || 'rift-collection.json')}, saved ${esc(whenStr(Date.parse(my.saved)))}`
      : 'Showing every card in the set. Open your collection file (My collection → Open file) to show only your bulk.';
  }
  const soPile = () => soS.set + '|' + soS.col;
  const soFlagOf = (id, k) => soFl.find(f => f.id === id && f.k === k);
  function soFlagsUi() {
    const n = soFl.reduce((a, f) => a + f.n, 0);
    so.flagsBtn.textContent = n ? `Flags (${n})` : 'Flags';
    so.flagsBtn.classList.toggle('save', n > 0);
    so.undo.disabled = $('#soFUndo').disabled = !soHist.length;
  }
  function soRender() {
    const all = soBuild(), c = soList[soI];
    so.main.hidden = !c; so.empty.hidden = !!c; soFlagsUi();
    if (!c) { so.empty.textContent = all.length ? `No ${so.col.selectedOptions[0] ? so.col.selectedOptions[0].text.replace(/ \(\d+\)$/, '') : ''} cards from ${SET_NAMES[soS.set] || soS.set} in your bulk.` : 'No cards in this pile.'; return; }
    const { top, of } = soNumOf(c);
    so.num.innerHTML = `${esc(top)}${of ? `<small>/${esc(of)}</small>` : ''}`;
    so.name.textContent = c.n;
    so.meta.textContent = [c.r, /\d[a-z]$/.test(c.i) || c.r === 'Showcase' ? 'alt / showcase' : ''].filter(Boolean).join(' · ');
    if (my) { const h = soHave(c.i); so.have.innerHTML = h.n ? `×${h.n}<small>${h.f ? `${h.f} foil` : 'in bulk'}</small>` : 'none'; so.have.classList.toggle('none', !h.n); }
    else so.have.innerHTML = '';
    const mf = soFlagOf(c.i, 'm');
    so.flag.hidden = !mf; if (mf) so.flag.textContent = `Flagged missing ×${mf.n}`;
    so.miss.textContent = mf ? `Missing ×${mf.n}` : 'Missing'; so.miss.classList.toggle('on', !!mf);
    so.img.classList.toggle('bf', c.t === 'B');
    if (DATA.img && c.m) setImg(so.img, c, c.t === 'B' ? 1038 : 744); else so.img.hidden = true;
    so.pos.textContent = `${soI + 1} of ${soList.length}`;
    so.prev.disabled = soI === 0;
    so.next.textContent = soI >= soList.length - 1 ? 'Done ✓' : 'Next ›';
    const nx = soList.slice(soI + 1, soI + 5);
    so.up.innerHTML = nx.map((x, k) => `<button data-i="${soI + 1 + k}" aria-label="${esc(x.n)}"><img alt="" src="${esc(DATA.img && x.m ? imgOf(x, 120) : '')}" onerror="this.style.visibility='hidden'"><b>${esc(soNumOf(x).top)}</b></button>`).join('') + '<span></span>'.repeat(4 - nx.length);
    for (const x of soList.slice(soI + 1, soI + 4)) warmImg(x, 744);
    soS.at[soPile()] = c.i; soSave();
  }
  function soGo(i) { if (!soList.length) return; soI = Math.max(0, Math.min(soList.length - 1, i)); soRender(); }
  function soReload(keep) { // rebuild the pile; stay on the same card (or the next one in order) if it's still there
    soFillPickers(); soBuild();
    const want = keep || soS.at[soPile()];
    let i = want ? soList.findIndex(c => c.i === want) : 0;
    if (i < 0 && want) { const w = DATA.cards.find(c => c.i === want); i = w ? soList.findIndex(c => soCmp(c, w) > 0) : 0; if (i < 0) i = soList.length - 1; }
    soI = Math.max(0, i); soRender();
  }
  function soOpen() {
    if (!DATA) return;
    so.el.hidden = false; document.body.classList.add('cvOn'); document.documentElement.classList.add('soLock');
    soReload();
  }
  function soClose() { so.el.hidden = true; so.xs.hidden = so.fs.hidden = true; document.body.classList.remove('cvOn'); document.documentElement.classList.remove('soLock'); }
  // no scrolling or rubber-banding while sorting (the flag list can still scroll)
  so.el.addEventListener('touchmove', e => { if (!e.target.closest('.soSheetIn')) e.preventDefault(); }, { passive: false });
  so.up.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) soGo(+b.dataset.i); };
  $('#soOpen').onclick = soOpen;
  $('#soDone').onclick = soClose;
  so.set.onchange = () => { soS.set = so.set.value; soSave(); soReload(); };
  so.col.onchange = () => { soS.col = so.col.value; soSave(); soReload(); };
  so.next.onclick = () => { if (soI >= soList.length - 1) { toast(`End of the pile: ${soList.length} cards in order`); return; } soGo(soI + 1); };
  so.prev.onclick = () => soGo(soI - 1);
  so.img.onclick = () => so.next.onclick();
  { let x0 = null, y0 = 0; // swipe left = next, right = back
    so.card.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    so.card.addEventListener('touchend', e => { if (x0 == null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) so.next.onclick(); else so.prev.onclick(); } }, { passive: true }); }
  // Missing: one more copy each tap, back to none after all of them
  so.miss.onclick = () => {
    const c = soList[soI]; if (!c) return;
    const max = my ? Math.max(1, soHave(c.i).n) : 1, f = soFlagOf(c.i, 'm');
    soPush(`Missing ${c.n}`);
    if (!f) soFl.push({ id: c.i, k: 'm', n: 1, foil: false });
    else if (f.n < max) f.n++;
    else soFl = soFl.filter(x => x !== f);
    soFlSave(); soRender();
    const g = soFlagOf(c.i, 'm'); toast(g ? `Flagged ${c.n} missing ×${g.n}` : `${c.n}: flag removed`);
  };
  // + Extra: a card in the pile that the list doesn't have
  const soXCard = () => {
    const v = so.xIn.value.trim().toUpperCase(); if (!v) return null;
    const id = /^\d+[A-Z]?$/.test(v) ? `${soS.set}-${v.replace(/^(\d+)/, d => d.padStart(3, '0')).replace(/[A-Z]$/, x => x.toLowerCase())}` : v.replace(/\s+/g, '-');
    return IX.byId.get(id) || IX.byId.get(id.toUpperCase()) || null;
  };
  function soXUpdate() {
    const c = soXCard(), v = so.xIn.value.trim();
    so.xAdd.disabled = !c; so.xHit.classList.toggle('bad', !!v && !c);
    so.xHit.textContent = c ? `${c.i} · ${c.n}${soColOf(c) !== soS.col || c.s !== soS.set ? ` (${c.s === soS.set ? '' : (SET_NAMES[c.s] || c.s) + ', '}${({ Two: 'two-color', BF: 'battlefield' })[soColOf(c)] || soColOf(c)}: not this pile)` : ''}` : v ? 'No card with that number' : '';
  }
  so.extra.onclick = () => { so.xPre.textContent = soS.set + '-'; so.xIn.value = ''; so.xFoil.checked = false; soXUpdate(); so.xs.hidden = false; setTimeout(() => so.xIn.focus(), 50); };
  so.xIn.oninput = soXUpdate;
  so.xIn.onkeydown = e => { if (e.key === 'Enter' && !so.xAdd.disabled) so.xAdd.onclick(); };
  so.xCancel.onclick = () => { so.xs.hidden = true; };
  so.xs.onclick = e => { if (e.target === so.xs) so.xs.hidden = true; };
  so.xAdd.onclick = () => {
    const c = soXCard(); if (!c) return; const foil = so.xFoil.checked;
    const f = soFl.find(x => x.id === c.i && x.k === 'x' && x.foil === foil);
    soPush(`Extra ${c.n}`);
    if (f) f.n++; else soFl.push({ id: c.i, k: 'x', n: 1, foil });
    soFlSave(); soFlagsUi(); so.xs.hidden = true; toast(`Flagged extra: ${c.n}${foil ? ' (foil)' : ''}`);
  };
  // Flags list + fixing the collection
  function soFRender() {
    const items = soFl.map((f, i) => { const c = IX.byId.get(f.id);
      return `<li><span class="k ${f.k}">${f.k === 'm' ? 'Missing' : 'Extra'}</span><span class="t">${esc(f.id)} · ${esc(c ? c.n : '?')}${f.foil ? ' ✦ foil' : ''}</span><b>×${f.n}</b><button data-i="${i}" aria-label="Remove flag">✕</button></li>`; });
    so.fList.innerHTML = items.join('') || '<li class="none">No flags. Use Missing or + Extra while you sort.</li>';
    so.fApply.disabled = !soFl.length || !my; so.fClear.disabled = !soFl.length;
    so.fNote.textContent = !my ? 'Open your collection file (My collection → Open file) to fix it from here.'
      : 'Fix my collection takes missing copies out of your bulk and puts extras into Bulk (battlefields: Misc), as one change (Undo in My collection). Then save it from My collection and open the file on the computer.';
  }
  so.flagsBtn.onclick = () => { soFRender(); so.fs.hidden = false; };
  so.fClose.onclick = () => { so.fs.hidden = true; };
  $('#soFUndo').onclick = () => so.undo.onclick();
  so.fs.onclick = e => { if (e.target === so.fs) so.fs.hidden = true; };
  so.fList.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const f = soFl[+b.dataset.i], c = IX.byId.get(f.id);
    soPush(`Removed flag ${c ? c.n : f.id}`); soFl.splice(+b.dataset.i, 1); soFlSave(); soFRender(); soRender(); };
  so.fClear.onclick = () => { soPush('Clear all flags'); soFl = []; soFlSave(); soFRender(); soRender(); toast('Flags cleared. Undo brings them back.'); };
  function soBulkBoxFor(c) { // where an extra goes: the Bulk box, or (older files) its domain's box, or any bulk box; battlefields: Misc
    const bs = my.coll.boxes.filter(soIsBulk), cur = my.coll.current || {};
    if (c.t === 'B') { const m = my.coll.boxes.find(b => b.id === cur.misc) || my.coll.boxes.find(b => b.kind === 'misc'); if (m) return m; }
    const dk = 'd' + soColOf(c);
    return bs.find(b => b.id === cur.dBulk) || bs.find(b => b.kind === 'dBulk') || bs.find(b => b.id === cur[dk]) || bs.find(b => b.kind === dk) || bs[0] || null;
  }
  so.fApply.onclick = () => {
    if (!my || !soFl.length) return;
    const ops = [], skipped = []; let minus = 0, plus = 0;
    for (const f of soFl) {
      const c = IX.byId.get(f.id); if (!c) { skipped.push(f.id); continue; }
      if (f.k === 'm') { // normal copies first, then foils
        let left = f.n;
        const w = soHave(c.i).w.slice().sort((a, b) => a.foil - b.foil);
        for (const x of w) { if (!left) break; const d = Math.min(left, x.n); ops.push({ box: x.box.id, key: keyOf(c.i, x.foil), d: -d }); left -= d; minus += d; }
        if (left) skipped.push(`${c.i} (only ${f.n - left} in bulk)`);
      } else {
        const b = soBulkBoxFor(c); if (!b) { skipped.push(c.i); continue; }
        ops.push({ box: b.id, key: keyOf(c.i, f.foil), d: f.n }); plus += f.n;
      }
    }
    if (!ops.length) { toast('Nothing to change'); return; }
    if (!confirm(`Fix your collection: take ${minus} missing cop${minus === 1 ? 'y' : 'ies'} out of bulk and add ${plus} extra${plus === 1 ? '' : 's'} to Bulk?`)) return;
    soPush('Fix my collection', ops); myApply(ops); soFl = []; soFlSave();
    so.fs.hidden = true; soReload(soList[soI] && soList[soI].i);
    toast(`Collection fixed (−${minus}, +${plus})${skipped.length ? ` · skipped ${skipped.join(', ')}` : ''}. Save it from My collection.`);
  };
  so.undo.onclick = () => {
    const h = soHist[soHist.length - 1]; if (!h) return;
    if (h.ops) { // the collection change goes back too, if it's still the latest one
      if (myUndo[myUndo.length - 1] !== h.ops) { toast('The collection changed since then: undo it in My collection'); return; }
      myUndoLast();
    }
    soHist.pop(); soFl = JSON.parse(h.fl); soFlSave();
    if (!so.fs.hidden) soFRender();
    soReload(soList[soI] && soList[soI].i); toast('Undid: ' + h.label);
  };
  document.addEventListener('keydown', e => {
    if (!so.el.hidden && (e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); so.undo.onclick(); return; }
    if (so.el.hidden || !so.xs.hidden || !so.fs.hidden || e.target.closest('select, input')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); so.next.onclick(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); so.prev.onclick(); }
    else if (e.key === 'Escape') soClose();
  });
  window.__so = { list: () => soList, at: () => soI, key: soKey, flags: () => soFl, hist: () => soHist.length };

  /* ---- Deck check (v1.44; deckcheck.js has the matching, shared with the box sorter).
     Pick a deck saved in the opened collection file, or paste a decklist, then scan or type the cards in the deck.
     While a check is on, every card you add (camera, keypad, by hand, photos) goes into the check, not a binder;
     Undo and +1 again work on the check. Stop ends it. ---- */
  const dcUi = { sheet: $('#dc'), body: $('#dcBody'), title: $('#dcTitle'), undo: $('#dcUndo'), done: $('#dcDone'), open: $('#dcOpen'), sum: $('#dcSum'), bar: $('#dcBar'), barTxt: $('#dcBarTxt'), barList: $('#dcBarList'), barStop: $('#dcBarStop') };
  dc = store.get('deckcheck', null); if (!dc || !dc.list || !Array.isArray(dc.scans)) dc = null;
  let dcPaste = store.get('deckcheckPaste', ''), dcBad = [], dcManyBad = [], dcXp = null; // dcXp: the deck shown in Export
  DeckCheck.injectCss();
  const dcSave = () => store.set('deckcheck', dc);
  const dcRes = () => DeckCheck.compute(dc.list, dc.scans);
  function dcAdd(card) { dc.scans.push(card.i); dcSave(); dcRefresh(); return { dc: true, id: card.i, foil: false, key: null, binder: '', t: Date.now() }; }
  function dcUndo() {
    const id = dc.scans.pop(); if (!id) return; dcSave();
    const c = IX && IX.byId.get(id), last = dc.scans[dc.scans.length - 1], lc = last && IX && IX.byId.get(last);
    lastAddedId = last || null; dcRefresh(); render();
    if (lc) afterAdd(lc, { dc: true, id: last, foil: false }, `Undid ${c ? c.n : id}. Showing the card before it.`, true);
    else { lastRec = null; lastCard = null; showRead(null, `Undid ${c ? c.n : id}. Nothing in the check yet.`, false, ''); ui.readImg.hidden = true; }
  }
  function dcAfter(card, rec, state, quiet) {
    const st = DeckCheck.status(dc.list, dc.scans, card), good = st.kind === 'need' || st.kind === 'done';
    const chips = `<span class="t-${good ? 'meta' : 'junk'}">${esc(st.text)}</span><span class="have"><b class="cn">${esc(st.count)}</b></span><span class="t-none">${esc(dc.list.name)}</span>`;
    showRead(card, state, true, '', chips); showOwn($('#readOwn'), card); ui.pile.hidden = true;
    lastRec = rec; lastCard = card; lastState = state; qFollow(card);
    ui.foilLast.disabled = true; ui.foilLast.setAttribute('aria-pressed', false); ui.foilLast.querySelector('span').textContent = 'Deck check';
    render();
    if (quiet) return;
    const t = st.res.tot;
    if (!good) beep(false); else chime(t.miss === 0 && t.have === t.want ? 'money' : st.kind === 'done' ? 'meta' : 'plain');
    say(card.n + (good ? '' : st.kind === 'extra' ? ', extra' : ', not on the list'));
    flash();
  }
  function dcButtons() { // Undo / Redo / +1 again follow the check while it's on
    const last = dc.scans[dc.scans.length - 1], lc = last && IX && IX.byId.get(last);
    ui.undo.disabled = !last; ui.again.disabled = !last; ui.redo.disabled = true; ui.redoName.textContent = 'in the check';
    ui.undoName.textContent = lc ? lc.n : last || 'nothing yet'; ui.undo.setAttribute('aria-label', last ? 'Undo ' + ui.undoName.textContent : 'Undo');
  }
  function dcRefresh() {
    const on = dcOn(), lbl = dcUi.open.lastChild;
    dcUi.bar.hidden = !on; document.body.classList.toggle('dcOn', on);
    if (on && DeckCheck.ready()) {
      const t = dcRes().tot;
      $('#dcBarName').textContent = 'Deck check · ' + dc.list.name;
      dcUi.barTxt.textContent = `${t.have}/${t.want} found · ${t.miss ? t.miss + ' missing' : 'none missing'}${t.px ? ` · ${t.px} prox${t.px === 1 ? 'y' : 'ies'}` : ''}`;
      dcUi.sum.textContent = '· ' + dc.list.name; lbl.textContent = 'Open the check';
      dcButtons();
    } else { dcUi.sum.textContent = ''; lbl.textContent = 'Check a deck'; }
    if (!dcUi.sheet.hidden) dcRender();
  }
  function dcRender() {
    dcUi.undo.disabled = !(dcOn() && dc.scans.length);
    if (!DeckCheck.ready()) { dcUi.body.innerHTML = '<p class="note">Loading the card list…</p>'; return; }
    const xb = dcXp && my && my.coll.boxes.find(x => x.id === dcXp);
    if (xb) { // export a saved deck's list
      dcUi.title.textContent = 'Export · ' + xb.name;
      dcUi.body.innerHTML = `<div class="dcRow"><button id="xpBack">‹ Back</button></div>` + DeckCheck.exportPanel(xb, settings.xpFmt || 'head', { share: !!navigator.share, rows: 12 });
      return;
    }
    if (!dcOn()) {
      dcUi.title.textContent = 'Deck check';
      const decks = my ? my.coll.boxes.filter(b => b.kind === 'deck' && b.list && Object.keys(b.list).length) : [];
      let h = '<h3>Your decks</h3>' + (decks.length
        ? `<div class="dcDecks">${decks.map(b => { const n = Object.values(b.list).reduce((a, v) => a + (+v.n || 0), 0); return `<div class="dcDk"><button data-deck="${esc(b.id)}"><span>${esc(b.name)}</span><small>${n} cards on the list</small></button><button class="dcXpB" data-xp="${esc(b.id)}" aria-label="Export ${esc(b.name)}">Export</button></div>`; }).join('')}</div>`
        : `<p class="note">${my ? 'Your collection file has no decks with a list.' : 'Open your collection file (My collection) to check a deck you saved in the box sorter.'}</p>`);
      h += `<h3>Or paste a decklist</h3><textarea id="dcPaste" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="1 Kai'Sa, Daughter of the Void&#10;3 Hextech Ray&#10;6 Fury Rune&#10;Sideboard:&#10;2 Noxus Saboteur">${esc(dcPaste)}</textarea>`
        + (dcBad.length ? `<p class="dcBad">Couldn't read ${dcBad.length} line${dcBad.length === 1 ? '' : 's'}: ${esc(dcBad.slice(0, 6).join(' · '))}${dcBad.length > 6 ? ' …' : ''}</p>` : '')
        + `<div class="dcRow"><input type="text" id="dcPasteName" placeholder="Name (optional)" autocomplete="off"><button class="primary" id="dcPasteGo">Check this list</button></div>`;
      dcUi.body.innerHTML = h; return;
    }
    const res = dcRes(), n = dc.scans.length;
    dcUi.title.textContent = dc.list.name;
    dcUi.body.innerHTML = `<div class="dcRow"><button class="primary w2" id="dcScan">Scan cards with the camera</button><button id="dcCopy">Copy missing</button><button id="dcClear" ${n ? '' : 'disabled'}>Clear scans</button><button id="dcChange">Other deck</button><button id="dcStop">Stop check</button>${dc.list.src === 'coll' && dc.list.boxId && my && my.coll.boxes.some(x => x.id === dc.list.boxId) ? `<button data-xp="${esc(dc.list.boxId)}">Export list</button>` : ''}</div>`
      + `<div class="dcAddRow"><input type="search" id="dcIn" list="cardList" placeholder="Code or name, e.g. OGN-039" autocomplete="off" enterkeyhint="done"><button id="dcAddBtn">Add</button></div>`
      + `<details class="dcMany"${dcManyBad.length ? ' open' : ''}><summary class="note">Type or paste many at once</summary><textarea id="dcMany" spellcheck="false" autocapitalize="off" placeholder="Scuttle Crab, Hunker Down, 3 Defy, Orianna, Exquisite, …"></textarea>${dcManyBad.length ? `<p class="dcBad">Couldn't read: ${esc(dcManyBad.slice(0, 10).join(' · '))}${dcManyBad.length > 10 ? ' …' : ''}</p>` : ''}<div class="dcRow"><button class="primary w2" id="dcManyGo">Add these</button></div></details>`
      + `<p class="note">${n} card${n === 1 ? '' : 's'} scanned · ${dc.list.src === 'paste' ? 'pasted list' : 'list from your collection file'} · any printing counts.</p>`
      + DeckCheck.render(dc.list, res, c => c && DATA && DATA.img && c.m ? imgOf(c, 120) : '');
  }
  function dcStart(list) { dc = { list, scans: [], t: Date.now() }; dcSave(); dcRefresh(); render(); dcRender(); dcUi.sheet.scrollTop = 0; }
  function dcEnd(close) { dc = null; dcSave(); dcRefresh(); render(); showLast(''); if (close) dcClose(); else dcRender(); }
  function dcOpenSheet() { dcXp = null; dcUi.sheet.hidden = false; document.body.classList.add('cvOn'); dcRender(); dcUi.sheet.scrollTop = 0; }
  function dcClose() { dcUi.sheet.hidden = true; if (mc.cv.hidden && mc.det.hidden) document.body.classList.remove('cvOn'); }
  function dcAddTyped() {
    const inp = $('#dcIn'); if (!inp || !inp.value.trim()) return;
    const c = findManual(inp.value); if (!c) { toast('No card matches that. Pick one from the suggestions.'); return; }
    const rec = addCard(c); afterAdd(c, rec, 'Added by hand'); markHandled(c.i);
    const again = $('#dcIn'); if (again) { again.value = ''; again.focus(); }
  }
  dcUi.body.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.deck) { const box = my && my.coll.boxes.find(x => x.id === b.dataset.deck); if (box) dcStart(Object.assign(DeckCheck.fromDeck(box), { src: 'coll' })); return; }
    if (b.dataset.xp) { dcXp = b.dataset.xp; dcRender(); dcUi.body.scrollTop = 0; return; }
    if (b.dataset.xfmt) { settings.xpFmt = b.dataset.xfmt; store.set('settings', settings); dcRender(); return; }
    const xbox = () => dcXp && my && my.coll.boxes.find(x => x.id === dcXp);
    switch (b.id) {
      case 'xpBack': dcXp = null; dcRender(); return;
      case 'xpCopy': { const x = xbox(); if (!x) return; const t = DeckCheck.exportText(x, settings.xpFmt || 'head');
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(`Copied ${x.name}'s list`), () => { const ta = $('#xpText'); if (ta) { ta.focus(); ta.select(); } toast('Couldn’t copy: the text is selected, use Copy'); }); return; }
      case 'xpShare': { const x = xbox(); if (x) navigator.share({ title: x.name, text: DeckCheck.exportText(x, settings.xpFmt || 'head') }).catch(() => {}); return; }
      case 'xpTxt': { const x = xbox(); if (!x) return; const url = URL.createObjectURL(new Blob([DeckCheck.exportText(x, settings.xpFmt || 'head')], { type: 'text/plain' }));
        const a = document.createElement('a'); a.href = url; a.download = `${x.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'deck'}-list.txt`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return; }
      case 'dcPasteGo': {
        dcPaste = $('#dcPaste').value; store.set('deckcheckPaste', dcPaste);
        const p = DeckCheck.parse(dcPaste); dcBad = p.bad;
        if (!p.entries.length) { toast('No cards found in that list.'); dcRender(); return; }
        if (p.bad.length) toast(`Couldn't read ${p.bad.length} line${p.bad.length === 1 ? '' : 's'}; checking the rest.`);
        dcStart({ name: $('#dcPasteName').value.trim() || 'Pasted list', entries: p.entries, proxy: {}, src: 'paste' }); return;
      }
      case 'dcScan': dcClose(); toast(`Scanning into the ${dc.list.name} check`); return;
      case 'dcCopy': { const t = DeckCheck.missingText(dc.list, dcRes()); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied the missing list'), () => toast('Couldn’t copy')); return; }
      case 'dcClear': confirmAsk(`Clear the ${dc.scans.length} cards scanned for ${dc.list.name}?`, 'Clear', () => { dc.scans = []; dcSave(); dcRefresh(); render(); showLast(''); }); return;
      case 'dcChange': if (dc.scans.length) confirmAsk(`Pick another deck? The ${dc.scans.length} cards scanned for ${dc.list.name} are cleared.`, 'Other deck', () => dcEnd(false)); else dcEnd(false); return;
      case 'dcStop': if (dc.scans.length) confirmAsk(`Stop checking ${dc.list.name}? Its ${dc.scans.length} scanned cards are cleared, and new cards go into your binders again.`, 'Stop', () => dcEnd(true)); else dcEnd(true); return;
      case 'dcAddBtn': dcAddTyped(); return;
      case 'dcManyGo': { const r = DeckCheck.parseMany($('#dcMany').value); dcManyBad = r.bad;
        if (!r.ids.length) { toast('No cards found'); dcRender(); return; }
        dc.scans.push(...r.ids); dcSave(); dcRefresh(); render(); dcRender(); chime('meta');
        toast(`Added ${r.ids.length} card${r.ids.length === 1 ? '' : 's'}${r.bad.length ? `; couldn't read ${r.bad.length}` : ''}`); return; }
    }
  });
  dcUi.body.addEventListener('change', e => { // the chosen champion for Export (kept with the opened collection until it's reopened)
    if (e.target.id !== 'xpChamp') return;
    const x = dcXp && my && my.coll.boxes.find(b => b.id === dcXp); if (x) { x.champ = e.target.value; dcRender(); }
  });
  dcUi.body.addEventListener('keydown', e => { if (e.target.id === 'dcIn' && e.key === 'Enter') { e.preventDefault(); dcAddTyped(); } });
  dcUi.undo.onclick = () => { if (dcOn()) dcUndo(); };
  dcUi.done.onclick = dcClose;
  dcUi.open.onclick = dcUi.barList.onclick = dcOpenSheet;
  dcUi.barStop.onclick = () => { if (!dcOn()) return; if (dc.scans.length) confirmAsk(`Stop checking ${dc.list.name}? Its ${dc.scans.length} scanned cards are cleared, and new cards go into your binders again.`, 'Stop', () => dcEnd(true)); else dcEnd(true); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dcUi.sheet.hidden) dcClose(); });

  function mcInit() {
    mc.set.innerHTML = '<option value="">All sets</option>' + SET_ORDER.slice().reverse().map(c => `<option value="${c}">${esc(SET_NAMES[c] || c)}</option>`).join('');
    mc.sort.value = store.get('cvSort', 'name');
    myReindex(); mcStatus();
  }

  /* ---- read display ---- */
  function showRead(card, state, added, code, chips) {
    ui.readCode.textContent = card ? `${card.c} · ${card.r}` : (code || '');
    ui.readName.textContent = card ? card.n : (code ? 'Code not in card list' : '');
    ui.readState.textContent = state || '';
    ui.read.classList.toggle('added', !!added);
    ui.read.classList.remove('dup');
    ui.readChips.innerHTML = chips || '<span></span><span></span><span></span>';
    if (!card && !code) ui.pile.hidden = true;
    if (card && DATA && DATA.img && card.m) setImg(ui.readImg, card, 240);
    else if (!card) { ui.readImg.hidden = true; }
  }
  function say(txt) {
    if (settings.say !== '1' || !window.speechSynthesis) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.rate = 1.15; speechSynthesis.speak(u); } catch (e) { /* no speech */ }
  }
  // Everything that happens after a card goes into the list: read panel, value flag, sound, speech, Foil button.
  const STAR = '<svg class="ic"><use href="#i-foil"/></svg>';
  // The three stat chips under a card's name: play label, copies in the list (normal / foil), price.
  function chipsFor(card, rec) {
    const rows = Object.values(tally).filter(x => x.id === rec.id);
    const haveN = rows.reduce((a, x) => a + x.normal, 0), haveF = rows.reduce((a, x) => a + x.foil, 0);
    const NORM = '<svg class="ic nrm"><use href="#i-card"/></svg>';
    const have = `<b class="cn${haveN ? '' : ' z'}" aria-label="${haveN} normal">${NORM}${haveN}</b><b class="cn${haveF ? '' : ' z'}" aria-label="${haveF} foil">${STAR}${haveF}</b>`;
    const pr = card ? priceOf(card.i) : undefined, flag = +settings.val, rich = flag && pr != null && pr >= flag;
    const cl = classify(card);
    return [
      cl ? `<span class="t-${cl.k}">${esc(cl.label)}</span>` : `<span class="t-none">${card ? 'No play data' : ''}</span>`,
      `<span class="have">${have}</span>`,
      `<span class="${priceTier(pr)}">${pr != null ? money(pr) + (rich ? ' ★' : '') : ''}</span>`
    ].join('');
  }
  // The sound (pile chime, or value/meta chime with the pile cue off) and spoken name for a card that just came in.
  function cueFor(card) {
    const pr = card ? priceOf(card.i) : undefined, flag = +settings.val, rich = flag && pr != null && pr >= flag;
    const cl = classify(card), pl = pileOf(card);
    const played = cl && (cl.k === 'meta' || cl.k === 'play');
    if (!card) beep(false);
    else if (pl && pl.p === 'deck') chime('deck');
    else if (settings.pile !== '0' && pl && settings.sort !== 'play') {
      chime(pl.tl ? 'money' : pl.tier === 'dbl' ? 'dbl' : pl.tier === 'slv' ? 'slv' : 'plain');
      if (played) setTimeout(() => chime('blip'), pl.tl ? 520 : 330);
    }
    else if (settings.pile !== '0' && pl) chime(pl.p === 'top' ? 'money' : pl.p === 'meta' ? 'meta' : pl.p === 'misc' ? 'misc' : 'plain');
    else chime(rich ? 'money' : played ? 'meta' : 'plain');
    say((card ? card.n : 'Unknown code') + (rich ? ', worth ' + Math.round(pr) + ' dollars' : ''));
  }
  function afterAdd(card, rec, state, quiet) {
    if (!rec) return;
    if (rec.dc) { dcAfter(card, rec, state, quiet); return; }
    const chips = chipsFor(card, rec);
    showRead(card, state, true, card ? '' : rec.id, chips);
    showOwn($('#readOwn'), card);
    const pl = pileOf(card); showPile(pl);
    onPile.push({ id: rec.id || (card && card.i), pull: pullCue(pl) }); if (onPile.length > 60) onPile.shift();
    if (rec.foil) ui.readName.insertAdjacentHTML('beforeend', `<span class="nameStar" aria-label="foil">${STAR}</span>`);
    lastRec = rec; lastCard = card; lastState = state; qFollow(card);
    render();
    const canFoil = !!card && card.f === 'b';
    ui.foilLast.disabled = !canFoil;
    ui.foilLast.setAttribute('aria-pressed', !!rec.foil);
    ui.foilLast.querySelector('span').textContent = canFoil ? (rec.foil ? 'Foil ✓' : 'Make foil') : card && card.f === 'f' ? 'Foil only' : 'No foil';
    if (quiet) return;
    cueFor(card); flash();
  }
  // Foil button in the read panel: switches the copy that was just added between normal and foil.
  ui.foilLast.onclick = () => {
    if (!lastRec || !lastCard) return;
    setFoil(lastRec, !lastRec.foil);
    afterAdd(lastCard, lastRec, lastRec.foil ? 'Changed to foil' : 'Changed to normal', true);
  };

  /* ---- geometry ---- */
  function defaultGeom(vw, vh) {
    const A = 63 / 88;
    let gh = 0.86 * vh, gw = gh * A;
    if (gw > 0.9 * vw) { gw = 0.9 * vw; gh = gw / A; }
    const gx = (vw - gw) / 2, gy = (vh - gh) / 2;
    const card = { x: gx / vw, y: gy / vh, w: gw / vw, h: gh / vh };
    return { card, box: boxFromCard(card, DEF_REL) };
  }
  // The code box is kept relative to the card (boxRel), so it moves and scales with the card outline.
  const DEF_REL = { x: 0.02, y: 0.88, w: 0.56, h: 0.115 }; // bottom-left strip, where the set code and number are printed
  function boxFromCard(card, rel) {
    rel = rel || (geom && geom.boxRel) || DEF_REL;
    return { x: card.x + card.w * rel.x, y: card.y + card.h * rel.y, w: card.w * rel.w, h: card.h * rel.h };
  }
  const relTo = (card, q) => ({ x: (q.x - card.x) / card.w, y: (q.y - card.y) / card.h, w: q.w / card.w, h: q.h / card.h });
  /* Battlefields are landscape cards: their code ("SFD • 216/221") is in the bottom-left corner of the landscape card,
     about 3.1–4.3 mm up from the long edge and 3.1–16.5 mm in (measured on Riot's card images; a normal card's code
     sits 2.2–3.4 mm up). Dropped upright into the box, that corner lands top-left (card turned clockwise, text reads
     downwards) or bottom-right (turned counter-clockwise, text reads upwards). These boxes are worked out from the
     calibrated code box in millimetres (card 63 × 88 mm), so they follow the same calibration and card outline.
     dir: -1 = turn the crop counter-clockwise to read it, 1 = clockwise. */
  function bfRels() {
    const r = (geom && geom.boxRel) || DEF_REL;
    // v3.1: a few millimetres of extra margin on every side, so the code stays inside when the card sits a little off
    const left = Math.max(0, Math.min(r.x * 63 - 0.3, 1.5)), right = Math.min(40, Math.max((r.x + r.w) * 63, 24));
    const yb = Math.max(0, Math.min((1 - r.y - r.h) * 88 + 0.9, 1.8)), yt = Math.min(Math.max((1 - r.y) * 88 + 0.9, yb + 3, 6.8), 8.6);
    const w = (yt - yb) / 63, h = (right - left) / 88;
    return [{ x: yb / 63, y: left / 88, w, h, dir: -1 }, { x: (63 - yt) / 63, y: (88 - right) / 88, w, h, dir: 1 }];
  }
  const isBattlefield = c => !!(c && c.t === 'B');

  /* ---- following the card: find its edges against the white box, so the outline tracks a rising stack ---- */
  const detC = document.createElement('canvas');
  let lastDet = null, lockedAt = 0, lastDetSave = 0;
  function detectCard() {
    const v = ui.video; if (!v.videoWidth || !geom) return null;
    const W = 120, H = Math.round(W * v.videoHeight / v.videoWidth);
    detC.width = W; detC.height = H;
    const g = detC.getContext('2d', { willReadFrequently: true });
    g.drawImage(v, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), S = new Float32Array(W * H);
    for (let i = 0, j = 0; i < L.length; i++, j += 4) {
      const r = d[j], gg = d[j + 1], b = d[j + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      L[i] = (r + gg + b) / 3; S[i] = mx ? (mx - mn) / mx : 0;
    }
    const sorted = Float32Array.from(L).sort(), white = sorted[Math.floor(sorted.length * 0.95)];
    if (white < 110) return null; // no bright background to measure against
    const dark = i => L[i] < white * 0.72 || S[i] > 0.3;
    // Search area: the inside of the white box if you've set one, otherwise the whole picture.
    const A = geom.area || { x: 0, y: 0, w: 1, h: 1 };
    const ax0 = Math.max(0, Math.round(A.x * W)), ax1 = Math.min(W - 1, Math.round((A.x + A.w) * W) - 1);
    const ay0 = Math.max(0, Math.round(A.y * H)), ay1 = Math.min(H - 1, Math.round((A.y + A.h) * H) - 1);
    // walk in from the area's edge: after at least 3 white pixels, the first 2 non-white pixels in a row are the card's edge
    const scan = (from, to, at) => { const st = from < to ? 1 : -1; let wrun = 0; for (let k = from; k !== to; k += st) { if (!dark(at(k))) wrun++; else if (wrun >= 3 && dark(at(k + st))) return k; else wrun = 0; } return -1; };
    const med = a => { a = a.filter(x => x >= 0).sort((p, q) => p - q); return a.length >= 5 ? a[a.length >> 1] : -1; };
    // scan lines through the middle of where the card was last seen (or the middle of the area)
    const inA = q => q && q.x >= A.x - 0.02 && q.y >= A.y - 0.02 && q.x + q.w <= A.x + A.w + 0.02 && q.y + q.h <= A.y + A.h + 0.02;
    const c = inA(geom.card) ? geom.card : { x: A.x + A.w * 0.2, y: A.y + A.h * 0.2, w: A.w * 0.6, h: A.h * 0.6 };
    const fr = [0.2, 0.27, 0.34, 0.41, 0.5, 0.59, 0.66, 0.73, 0.8];
    const ys = fr.map(f => Math.min(ay1, Math.max(ay0, Math.round((c.y + c.h * f) * H))));
    const xs = fr.map(f => Math.min(ax1, Math.max(ax0, Math.round((c.x + c.w * f) * W))));
    const left = med(ys.map(y => scan(ax0, ax1, k => y * W + k)));
    const rgt = med(ys.map(y => scan(ax1, ax0, k => y * W + k)));
    const top = med(xs.map(x => scan(ay0, ay1, k => k * W + x)));
    const bot = med(xs.map(x => scan(ay1, ay0, k => k * W + x)));
    if (left < 0 || rgt < 0 || top < 0 || bot < 0 || rgt <= left || bot <= top) return null;
    const q = { x: left / W, y: top / H, w: (rgt + 1 - left) / W, h: (bot + 1 - top) / H };
    const ar = (q.w * v.videoWidth) / (q.h * v.videoHeight);
    if (q.h < 0.12 || q.w < 0.08 || ar < 0.62 || ar > 0.82 || !inA(q)) return null; // not card-shaped: keep the saved outline
    if (tooSmall(q)) return null; // v3.1: smaller than a card can be in the white box (it found an edge inside the card)
    return q;
  }
  /* v3.1: a card always fills a good part of the white box, so an outline smaller than MIN_CARD of the box's area is a
     misread (an edge inside the card art or the frame) and is ignored. Without a white box, the old size limits apply. */
  const MIN_CARD = 0.12;
  function tooSmall(q) { const A = geom && geom.area; return !!(A && q && q.w * q.h < MIN_CARD * A.w * A.h); }
  function fixTinyOutline() { // an outline saved before v3.1 may already be too small: put a card-sized one in the box
    if (!geom || !geom.area || !tooSmall(geom.card)) return;
    const A = geom.area, v = ui.video, vr = (v.videoWidth || 1) / (v.videoHeight || 1);
    let h = A.h * 0.8, w = h * (63 / 88) / vr; if (w > A.w * 0.8) { w = A.w * 0.8; h = w * vr * 88 / 63; }
    geom.card = { x: A.x + (A.w - w) / 2, y: A.y + (A.h - h) / 2, w, h }; geom.box = boxFromCard(geom.card); store.set('geom', geom);
  }
  // Called before each read: lock on when two looks in a row agree, then move the outline and code box to the card.
  function followCard() {
    if (settings.auto !== '1' || edit) return;
    const q = detectCard();
    if (!q) { lastDet = null; return; }
    const near = (a, b) => a && Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02 && Math.abs(a.w - b.w) < 0.025 && Math.abs(a.h - b.h) < 0.025;
    if (near(lastDet, q)) {
      geom.card = q; geom.box = boxFromCard(q); lockedAt = performance.now();
      if (lockedAt - lastDetSave > 4000) { store.set('geom', geom); lastDetSave = lockedAt; }
    }
    lastDet = q;
  }
  /* ---- zoom ---- */
  // Real camera zoom when the phone offers it (more pixels on the code); otherwise the picture is enlarged on screen only.
  let zoom = Math.max(1, +settings.zoom || 1), hwZoom = null; // hwZoom: {min,max} when the camera supports zoom
  const cssZoom = () => hwZoom ? 1 : zoom;
  function zoomRange() { return hwZoom ? [Math.max(1, hwZoom.min), Math.min(hwZoom.max, 8)] : [1, 4]; }
  let zoomBusy = false, zoomWant = null;
  const scaleGeom = (k, q) => ({ x: 0.5 + (q.x - 0.5) * k, y: 0.5 + (q.y - 0.5) * k, w: q.w * k, h: q.h * k });
  function setZoom(z, fromPinch) {
    const [lo, hi] = zoomRange();
    z = Math.round(Math.min(hi, Math.max(lo, z)) * 20) / 20;
    const prev = zoom; zoom = z; settings.zoom = String(z); store.set('settings', settings);
    if (hwZoom && stream) {
      // the camera crops around the centre, so the outline and code box scale around the centre too (a pinch does this once at the end)
      if (!fromPinch && geom && z !== prev) { geom.card = scaleGeom(z / prev, geom.card); geom.box = scaleGeom(z / prev, geom.box); if (geom.area) geom.area = scaleGeom(z / prev, geom.area); store.set('geom', geom); }
      applyHw(z);
    }
    ui.video.style.transform = cssZoom() > 1 ? `scale(${cssZoom()})` : '';
    pending = null; lastMotion = performance.now(); // wait for the picture to settle before reading again
    showZoom(); drawOverlay();
  }
  async function applyHw(z) {
    if (zoomBusy) { zoomWant = z; return; }
    zoomBusy = true;
    try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: z }] }); } catch (e) { /* ignore */ }
    zoomBusy = false;
    if (zoomWant != null) { const w = zoomWant; zoomWant = null; if (w !== z) applyHw(w); }
  }
  function showZoom() {
    ui.zoomPill.textContent = zoom.toFixed(1) + '×';
    ui.zoomPill.hidden = !(running && (zoom > 1.001 || pinch));
  }
  ui.zoomPill.onclick = () => setZoom(1);
  /* ---- flash (v3.1): the phone's torch, where Safari lets a web page turn it on (iOS 17.4 and later) ---- */
  let torchOn = false;
  async function setTorch(on, quiet) {
    const t = stream && stream.getVideoTracks()[0];
    if (!t) return;
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); torchOn = on; }
    catch (e) { torchOn = false; if (!quiet) toast('This camera has no flash the page can turn on. Try another camera in Settings.'); }
    settings.torch = torchOn ? '1' : '0'; store.set('settings', settings);
    ui.torch.setAttribute('aria-pressed', torchOn); ui.torch.title = torchOn ? 'Flash on' : 'Flash off';
  }
  ui.torch.onclick = () => { setTorch(!torchOn); lastMotion = performance.now(); };
  async function setupZoom() { // after the camera starts
    hwZoom = null;
    try {
      const t = stream && stream.getVideoTracks()[0], c = t && t.getCapabilities ? t.getCapabilities() : null;
      if (c && c.zoom && c.zoom.max > c.zoom.min) {
        hwZoom = { min: c.zoom.min, max: c.zoom.max };
        await t.applyConstraints({ advanced: [{ zoom: Math.min(zoom, hwZoom.max) }] });
      }
    } catch (e) { hwZoom = null; }
    ui.video.style.transform = cssZoom() > 1 ? `scale(${cssZoom()})` : '';
    showZoom();
  }

  function vidRect() { // where the video frame sits inside the stage (object-fit: contain, plus on-screen zoom)
    const v = ui.video, cw = ui.stage.clientWidth, ch = ui.stage.clientHeight;
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const s = Math.min(cw / vw, ch / vh) * cssZoom();
    return { s, ox: (cw - vw * s) / 2, oy: (ch - vh * s) / 2, vw, vh, cw, ch };
  }
  // The type-in bar sits in the black strip under the picture when there's room, otherwise just below the camera view.
  function placeQuick() {
    const r = vidRect(), room = running ? r.ch - (r.oy + r.vh * r.s) : r.ch;
    const inside = room >= 44;
    if (inside && ui.quickWrap.parentNode !== ui.stage) { ui.stage.appendChild(ui.quickWrap); ui.quickWrap.classList.add('inStage'); }
    if (!inside && ui.quickWrap.parentNode === ui.stage) { ui.stage.after(ui.quickWrap); ui.quickWrap.classList.remove('inStage'); }
  }
  window.addEventListener('resize', () => placeQuick());
  const toScreen = (q, r) => ({ x: r.ox + q.x * r.vw * r.s, y: r.oy + q.y * r.vh * r.s, w: q.w * r.vw * r.s, h: q.h * r.vh * r.s });
  function drawOverlay() {
    const c = ui.overlay, dpr = window.devicePixelRatio || 1, r = vidRect();
    if (c.width !== Math.round(r.cw * dpr) || c.height !== Math.round(r.ch * dpr)) { c.width = Math.round(r.cw * dpr); c.height = Math.round(r.ch * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.cw, r.ch);
    if (!geom || !running) return;
    const rect = (q, col, dash, w) => { const a = toScreen(q, r); g.strokeStyle = col; g.lineWidth = w || 2; g.setLineDash(dash || []); g.strokeRect(a.x, a.y, a.w, a.h); return a; };
    if (!edit) {
      if (settings.auto === '1' && geom.area) rect(geom.area, 'rgba(226,176,74,.45)', [3, 5], 1.5);
      const locked = settings.auto === '1' && performance.now() - lockedAt < 2500;
      rect(geom.card, locked ? 'rgba(95,201,138,.9)' : 'rgba(255,255,255,.55)', locked ? [] : [8, 6]); rect(geom.box, '#4fb6d8'); return;
    }
    // editing: the shape being edited in gold with corner handles; the other one faint
    if (edit.mode === 'area') { rect(geom.card, 'rgba(255,255,255,.35)', [8, 6]); rect(edit.q, '#e2b04a', [], 3); }
    else if (edit.mode === 'card') { rect(edit.q, '#e2b04a', [], 3); rect(boxFromCard(edit.q), 'rgba(79,182,216,.7)'); }
    else { rect(geom.card, 'rgba(255,255,255,.35)', [8, 6]); rect(edit.q, '#e2b04a', [], 3); }
    const a = toScreen(edit.q, r); g.setLineDash([]); g.fillStyle = '#e2b04a';
    for (const [x, y] of [[a.x, a.y], [a.x + a.w, a.y], [a.x, a.y + a.h], [a.x + a.w, a.y + a.h]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
  }

  /* ---- adjusting the outline / code box: drag to move, drag a corner to resize, drag elsewhere to draw new; ✓ saves ---- */
  let edit = null, act = null; // edit: { mode, q }  act: current finger action
  function startDraw(mode) {
    if (!running) { toast('Start the camera first'); return; }
    const areaDefault = { x: Math.max(0, geom.card.x - geom.card.w * 0.2), y: Math.max(0, geom.card.y - geom.card.h * 0.15), w: Math.min(1, geom.card.w * 1.4), h: Math.min(1, geom.card.h * 1.3) };
    edit = { mode, q: Object.assign({}, mode === 'card' ? geom.card : mode === 'area' ? (geom.area || clamp01(areaDefault)) : geom.box) };
    ui.drawTxt.textContent = mode === 'area'
      ? 'Search area: cover the inside of your white box. Auto looks for the card only inside it. Drag inside to move, drag a corner to resize. Tap ✓ to save.'
      : mode === 'card'
      ? 'Card outline: drag inside to move it, drag a corner to resize, or drag anywhere else to draw a new one. Tap ✓ to save.'
      : 'Code box: drag inside to move it, drag a corner to resize, or drag anywhere else to draw a new one around the set code and number. Tap ✓ to save.';
    ui.stage.classList.add('drawing'); ui.drawtip.style.display = 'block';
    drawOverlay();
  }
  function endDraw() { edit = null; act = null; ui.stage.classList.remove('drawing'); ui.drawtip.style.display = 'none'; drawOverlay(); }
  ui.drawOk.onclick = () => {
    if (!edit) return;
    const q = edit.q;
    if (q.w < 0.04 || q.h < 0.02) { toast('Too small, make it bigger'); return; }
    if (edit.mode === 'area') { geom.area = q; lastDet = null; toast('Search area saved. Auto looks for the card only inside it.'); }
    else if (edit.mode === 'card') { geom.card = q; geom.box = boxFromCard(q); toast('Card outline saved. The code box moved with it.'); }
    else { geom.box = q; geom.boxRel = relTo(geom.card, q); toast('Code box saved. It will follow the card.'); }
    store.set('geom', geom); endDraw(); resetRead();
  };
  ui.drawCancel.onclick = () => { endDraw(); toast('No changes'); };
  ui.outline.onclick = () => startDraw(settings.auto === '1' ? 'area' : 'card');
  const showAuto = () => {
    const on = settings.auto === '1';
    ui.autoBtn.setAttribute('aria-pressed', on);
    ui.outline.lastChild.textContent = on ? 'Area' : 'Outline';
    ui.outline.title = on ? 'Set the area Auto searches: the inside of your white box' : 'Set the card outline by hand';
  };
  ui.autoBtn.onclick = () => { settings.auto = settings.auto === '1' ? '0' : '1'; store.set('settings', settings); showAuto(); lastDet = null; lockedAt = 0;
    toast(settings.auto === '1' ? 'Auto: the outline follows the card against the white box' : 'Auto off: the outline stays where you set it'); };
  showAuto();
  ui.box.onclick = () => startDraw('box');
  ui.resetGeom.onclick = () => {
    const v = ui.video;
    if (running && v.videoWidth) { geom = defaultGeom(v.videoWidth, v.videoHeight); geom.ar = +(v.videoWidth / v.videoHeight).toFixed(3); }
    else geom = null; // rebuilt from the default when the camera starts
    store.set('geom', geom); if (edit) endDraw();
    resetRead(); toast('Card outline and code box reset');
  };
  function toVideo(ev) {
    const r = vidRect(), b = ui.stage.getBoundingClientRect();
    const x = (ev.clientX - b.left - r.ox) / (r.vw * r.s), y = (ev.clientY - b.top - r.oy) / (r.vh * r.s);
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
  }
  const clamp01 = q => { const w = Math.min(q.w, 1), h = Math.min(q.h, 1); return { x: Math.min(1 - w, Math.max(0, q.x)), y: Math.min(1 - h, Math.max(0, q.y)), w, h }; };
  const span = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

  // Fingers on the camera view: one finger edits (while adjusting); two fingers pinch to zoom.
  const fingers = new Map(); let pinch = null;
  const fdist = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  ui.stage.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button')) return;
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { ui.stage.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (fingers.size === 2 && running) { act = null; pinch = { d: fdist(), z: zoom }; showZoom(); return; }
    if (!edit || fingers.size > 1) return;
    const r = vidRect(), b = ui.stage.getBoundingClientRect(), px = ev.clientX - b.left, py = ev.clientY - b.top;
    const a = toScreen(edit.q, r), p = toVideo(ev), q = edit.q;
    const corners = [[a.x, a.y, { x: q.x + q.w, y: q.y + q.h }], [a.x + a.w, a.y, { x: q.x, y: q.y + q.h }], [a.x, a.y + a.h, { x: q.x + q.w, y: q.y }], [a.x + a.w, a.y + a.h, { x: q.x, y: q.y }]];
    const hit = corners.find(([cx, cy]) => Math.hypot(px - cx, py - cy) < 30);
    if (hit) act = { type: 'corner', fixed: hit[2] };
    else if (px > a.x && px < a.x + a.w && py > a.y && py < a.y + a.h) act = { type: 'move', start: p, from: Object.assign({}, q) };
    else act = { type: 'new', start: p };
  });
  ui.stage.addEventListener('pointermove', ev => {
    if (!fingers.has(ev.pointerId)) return;
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && fingers.size === 2) { setZoom(pinch.z * fdist() / pinch.d, true); return; }
    if (!edit || !act) return;
    const p = toVideo(ev);
    if (act.type === 'move') edit.q = clamp01({ x: act.from.x + p.x - act.start.x, y: act.from.y + p.y - act.start.y, w: act.from.w, h: act.from.h });
    else if (act.type === 'corner') edit.q = span(act.fixed, p);
    else edit.q = span(act.start, p);
    drawOverlay();
  });
  const fingerUp = ev => {
    fingers.delete(ev.pointerId);
    if (pinch && fingers.size < 2) {
      const z0 = pinch.z; pinch = null;
      if (hwZoom && geom && zoom !== z0) { // scale the outline once for the whole pinch
        const k = zoom / z0;
        geom.card = scaleGeom(k, geom.card); geom.box = scaleGeom(k, geom.box); if (geom.area) geom.area = scaleGeom(k, geom.area); store.set('geom', geom); if (edit) edit.q = scaleGeom(k, edit.q);
      }
      showZoom(); drawOverlay();
    }
    if (!fingers.size) act = null;
  };
  ui.stage.addEventListener('pointerup', fingerUp);
  ui.stage.addEventListener('pointercancel', fingerUp);
  // Stop Safari from zooming the whole page when pinching the camera view.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => ui.stage.addEventListener(t, e => e.preventDefault()));

  /* ---- OCR ---- */
  /* v3.0: two readers. While one reads a frame, the other reads the next one, so the second matching read that
     confirms a card arrives about one read later instead of two. Both start loading at once. */
  const pool = [];
  async function makeWorker() {
    const base = new URL('tess/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, {
      workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''),
      workerBlobURL: false, gzip: true
    });
    await w.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/*a ',
      tessedit_pageseg_mode: '6',
      preserve_interword_spaces: '1'
    });
    const warm = document.createElement('canvas'); warm.width = 200; warm.height = 60;
    const wg = warm.getContext('2d'); wg.fillStyle = '#fff'; wg.fillRect(0, 0, 200, 60); wg.fillStyle = '#000'; wg.font = 'bold 28px sans-serif'; wg.fillText('OGN 001/298', 8, 40);
    await w.recognize(warm); // first recognize is slow; do it before the first card
    w.busy = false;
    return w;
  }
  async function initOCR() {
    const second = makeWorker().then(w => { pool.push(w); }, e => console.warn('second reader failed to load; scanning with one', e));
    worker = await makeWorker(); pool.unshift(worker);
    second.catch(() => {});
  }
  const work = document.createElement('canvas');
  // Crop a region, scale it so the text is a comfortable size, grayscale, stretch contrast,
  // and invert when the text is light on a dark background.
  function prep(src, sx, sy, sw, sh, targetW) {
    const scale = Math.min(4, Math.max(1, (targetW || 1400) / sw));
    const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
    work.width = w + 40; work.height = h + 40;
    const g = work.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, sx, sy, sw, sh, 20, 20, w, h);
    const im = g.getImageData(20, 20, w, h), d = im.data, n = w * h;
    const hist = new Uint32Array(256); const gray = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) { const v = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) | 0; gray[i] = v; hist[v]++; }
    // stretch between the darkest and brightest 0.1% (text is often a tiny share of the box)
    let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.001) break; }
    acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.001) break; }
    let med = 0; acc = 0; for (; med < 255; med++) { acc += hist[med]; if (acc > n / 2) break; }
    const inv = med < (lo + hi) / 2, span = Math.max(1, hi - lo);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      let v = ((gray[i] - lo) * 255 / span); v = v < 0 ? 0 : v > 255 ? 255 : v; if (inv) v = 255 - v;
      d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
    }
    g.fillStyle = '#fff'; g.fillRect(0, 0, work.width, work.height);
    g.putImageData(im, 20, 20);
    return work;
  }
  // Crop a region, turn it a quarter turn (dir -1 counter-clockwise, 1 clockwise) so sideways text reads normally, then prep it.
  const rotC = document.createElement('canvas');
  function prepRot(src, sx, sy, sw, sh, dir, targetW) {
    rotC.width = Math.max(1, Math.round(sh)); rotC.height = Math.max(1, Math.round(sw));
    const g = rotC.getContext('2d'); g.save();
    if (dir < 0) { g.translate(0, sw); g.rotate(-Math.PI / 2); } else { g.translate(sh, 0); g.rotate(Math.PI / 2); }
    g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh); g.restore();
    return prep(rotC, 0, 0, rotC.width, rotC.height, targetW);
  }
  async function ocr(canvas, psm) {
    if (psm) await worker.setParameters({ tessedit_pageseg_mode: psm });
    const r = await worker.recognize(canvas);
    if (psm) await worker.setParameters({ tessedit_pageseg_mode: '6' });
    return r.data.text || '';
  }
  function showDebug(canvas, text) {
    if (settings.dbg !== '1') return;
    const d = ui.dbgCanvas; d.width = canvas.width; d.height = canvas.height; d.getContext('2d').drawImage(canvas, 0, 0);
    ui.dbgText.textContent = 'OCR text: ' + JSON.stringify(text.trim());
  }

  /* ---- live loop ---- */
  const thumb = document.createElement('canvas'); thumb.width = 24; thumb.height = 32;
  // lastAddedId: last card in the list (for the back-to-back rule). heldId: card still sitting under the camera since it was handled.
  let prevThumb = null, lastMotion = 0, armed = true, lastAddedId = null, heldId = null, pending = null, lastAddAt = 0;
  const SETTLE_MS = 180, STAGGER_MS = 70, LIVE_W = 800; // v3.0: was 350 ms settle and a 1400 px wide read
  let emptyRun = 0, zooms = 0;
  /* v3.2: what's on the physical stack, newest last. When the top card is one you pull off to sleeve (or for a deck),
     the camera then sees the card under it again; that card is recognised as uncovered and not counted twice. */
  let onPile = [];
  const pullCue = pl => !!pl && (pl.p === 'deck' || pl.tier === 'slv' || pl.tier === 'dbl' || pl.p === 'top');
  // emptyRun: reads in a row that found nothing; after a few, scan gently (one reader, slower) until something moves
  function resetRead() { emptyRun = 0; pending = null; armed = true; heldId = null; lastAddedId = log.length ? log[log.length - 1].id : null; } // the card under the camera is never counted again just because the camera restarted or the outline changed
  function motionCheck() {
    const v = ui.video; if (!v.videoWidth || !geom) return 0;
    const q = geom.card, g = thumb.getContext('2d', { willReadFrequently: true });
    g.drawImage(v, q.x * v.videoWidth, q.y * v.videoHeight, q.w * v.videoWidth, q.h * v.videoHeight, 0, 0, 24, 32);
    const d = g.getImageData(0, 0, 24, 32).data, cur = new Uint8Array(24 * 32);
    for (let i = 0, j = 0; i < cur.length; i++, j += 4) cur[i] = (d[j] + d[j + 1] + d[j + 2]) / 3;
    let diff = 0;
    if (prevThumb) { for (let i = 0; i < cur.length; i++) diff += Math.abs(cur[i] - prevThumb[i]); diff /= cur.length; }
    prevThumb = cur;
    return diff;
  }
  function loop() {
    if (!running) return;
    const now = performance.now();
    const diff = motionCheck();
    if (diff > +settings.move) {
      lastMotion = now; emptyRun = 0;
      if (!armed) { armed = true; pending = null; ui.readState.textContent = 'New card? Waiting for it to settle…'; ui.pile.classList.add('stale'); }
    }
    drawOverlay();
    const settled = now - lastMotion > SETTLE_MS;
    const idleWait = (!armed && heldId) ? 1200 : 0; // same card sitting there: check less often
    const quiet = emptyRun >= 6, busyN = pool.filter(w => w.busy).length;
    const free = quiet && busyN ? null : pool.find(w => !w.busy);
    const gap = quiet ? 350 : busyN ? Math.max(STAGGER_MS, idleWait) : idleWait; // the second reader takes a later frame
    if (settled && free && !edit && ui.pad.hidden && kp.el.hidden && now - lastOcrAt > gap) liveOCR(free);
    setTimeout(() => requestAnimationFrame(loop), 25);
  }
  /* One read covers the code box and, when battlefields are on, both sideways battlefield corners, stacked into one
     image (v3.0). A battlefield no longer waits for the normal box to miss twice first. Each strip is read at
     800 px wide (code text about 28 px tall), which is what the reader works best at and much faster than 1400. */
  /* The strips go to the reader as a raw grayscale image (PGM) instead of a canvas: a canvas has to be encoded as a PNG
     on the main thread and decoded again in the reader for every read, which cost about as much as the read itself. */
  const grayC = document.createElement('canvas');
  function prepGray(src, sx, sy, sw, sh, dir, targetW, sharp) {
    let w0 = sw, h0 = sh;
    if (dir) { w0 = sh; h0 = sw; }
    const scale = Math.min(4, Math.max(0.5, targetW / w0));
    const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
    grayC.width = w; grayC.height = h;
    const g = grayC.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.save();
    if (dir < 0) { g.translate(0, h); g.rotate(-Math.PI / 2); g.drawImage(src, sx, sy, sw, sh, 0, 0, h, w); }
    else if (dir > 0) { g.translate(w, 0); g.rotate(Math.PI / 2); g.drawImage(src, sx, sy, sw, sh, 0, 0, h, w); }
    else g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    g.restore();
    const d = g.getImageData(0, 0, w, h).data, n = w * h, gray = new Uint8Array(n), hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < n; i++, j += 4) { const v = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; gray[i] = v; hist[v]++; }
    let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.001) break; }
    acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.001) break; }
    let med = 0; acc = 0; for (; med < 255; med++) { acc += hist[med]; if (acc > n / 2) break; }
    const inv = med < (lo + hi) / 2, span = Math.max(1, hi - lo), lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) { let x = (v - lo) * 255 / span; x = x < 0 ? 0 : x > 255 ? 255 : x; lut[v] = inv ? 255 - x : x; }
    for (let i = 0; i < n; i++) gray[i] = lut[gray[i]];
    if (sharp) { // unsharp mask: crisper stroke edges on small, soft text (the battlefield zoom read)
      const o = new Uint8Array(gray);
      for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const s = 5 * o[i] - o[i - 1] - o[i + 1] - o[i - w] - o[i + w];
        gray[i] = s < 0 ? 0 : s > 255 ? 255 : s;
      }
    }
    return { w, h, gray };
  }
  function pgmStack(parts) {
    const PAD = 20, GAP = 16, SW = Math.max(...parts.map(p => p.w)) + PAD * 2, SH = parts.reduce((s, p) => s + p.h, 0) + GAP * (parts.length - 1) + PAD * 2;
    const head = new TextEncoder().encode(`P5\n${SW} ${SH}\n255\n`), buf = new Uint8Array(head.length + SW * SH);
    buf.set(head); buf.fill(255, head.length);
    const bands = []; let y = PAD;
    for (const p of parts) {
      for (let r = 0; r < p.h; r++) buf.set(p.gray.subarray(r * p.w, (r + 1) * p.w), head.length + (y + r) * SW + PAD);
      bands.push([y, y + p.h]); y += p.h + GAP;
    }
    return { pgm: buf, w: SW, h: SH, off: head.length, bands: parts.length > 1 ? bands : null };
  }
  const stripPgm = (src, sx, sy, sw, sh, dir, tw, sharp) => pgmStack([prepGray(src, sx, sy, sw, sh, dir, tw, sharp)]).pgm;
  function liveImage(v) {
    const W = v.videoWidth, H = v.videoHeight, px = q => [q.x * W, q.y * H, q.w * W, q.h * H];
    const parts = [prepGray(v, ...px(geom.box), 0, LIVE_W)];
    if (settings.bf !== '0') for (const r of bfRels()) parts.push(prepGray(v, ...px(boxFromCard(geom.card, r)), r.dir, LIVE_W));
    return pgmStack(parts);
  }
  function showDebugPgm(im, text) {
    if (settings.dbg !== '1') return;
    const d = ui.dbgCanvas; d.width = im.w; d.height = im.h;
    const g = d.getContext('2d'), id = g.createImageData(im.w, im.h);
    for (let i = 0, j = 0; i < im.w * im.h; i++, j += 4) { const v = im.pgm[im.off + i]; id.data[j] = id.data[j + 1] = id.data[j + 2] = v; id.data[j + 3] = 255; }
    g.putImageData(id, 0, 0); ui.dbgText.textContent = 'OCR text: ' + JSON.stringify(text.trim());
  }
  function readHit(r, bands) {
    const allowUnk = settings.unk === '1';
    if (!bands) return RS.parse(IX, r.data.text || '', allowUnk);
    let normal = null, bf = null, lead = -1;
    for (const bl of r.data.blocks || []) for (const pa of bl.paragraphs || []) for (const ln of pa.lines || []) {
      const cy = (ln.bbox.y0 + ln.bbox.y1) / 2, k = bands.findIndex(([a, b]) => cy >= a - 8 && cy < b + 8);
      if (k === 0) { if (!normal) normal = RS.parse(IX, ln.text, allowUnk); }
      else if (k > 0 && !bf) { // a sideways read only counts if it is a battlefield
        const h = RS.parse(IX, ln.text, false);
        if (h && isBattlefield(h.card)) bf = h;
        else if (lead < 0 && /\d{2}.*\/|\/\s*\d{2}|[A-Z]{3}\s*\d{2}/.test(ln.text)) lead = k - 1; // looks like a code, didn't read: zoom in on it
      }
    }
    if (!normal && !bf) { const h = RS.parse(IX, r.data.text || '', false); if (h && h.card && !isBattlefield(h.card)) normal = h; } // lines can merge; fall back to the whole text
    const out = normal || bf;
    if (!out && lead >= 0) return { zoomCorner: lead };
    return out;
  }
  /* v3.1 battlefield zoom: when a sideways corner shows something code-like that didn't read, read just that corner
     again, bigger (more room around it, 1200 px wide) and sharpened. */
  function zoomCornerRead(w, v, k) {
    const W = v.videoWidth, H = v.videoHeight, r = bfRels()[k], b = boxFromCard(geom.card, r);
    const g = 0.25, q = { x: b.x - b.w * g, y: b.y - b.h * g * 0.4, w: b.w * (1 + 2 * g), h: b.h * (1 + 0.8 * g) };
    const x = Math.max(0, q.x * W), y = Math.max(0, q.y * H), x2 = Math.min(W, (q.x + q.w) * W), y2 = Math.min(H, (q.y + q.h) * H);
    return w.recognize(stripPgm(v, x, y, x2 - x, y2 - y, r.dir, 1200, true)).then(res => { const h = RS.parse(IX, res.data.text || '', false); return h && isBattlefield(h.card) ? h : null; });
  }
  async function liveOCR(w) {
    try { followCard(); } catch (e) { /* keep the saved outline */ }
    const v = ui.video; if (!v.videoWidth || !geom) return;
    w.busy = true; const t0 = lastOcrAt = performance.now();
    try {
      const im = liveImage(v), bands = im.bands;
      const r = await w.recognize(im.pgm, {}, bands ? { text: true, blocks: true } : { text: true });
      showDebugPgm(im, r.data.text || '');
      if (lastMotion > t0 - 60) return; // the card moved during this read; the result may be stale
      let hit = readHit(r, bands);
      if (hit && hit.zoomCorner != null) { hit = await zoomCornerRead(w, v, hit.zoomCorner); zooms++; if (lastMotion > t0 - 60) return; }
      if (!hit) { emptyRun++; if (armed) ui.readState.textContent = 'Looking for the code…'; return; }
      emptyRun = 0;
      const id = hit.card ? hit.card.i : hit.unknownId;
      const need = hit.card ? +settings.need : 3;
      if (pending && pending.id === id) pending.n++; else pending = { id, n: 1 };
      const sameStill = !armed && id === heldId;
      if (sameStill) { pending = null; return; }
      if (pending.n < need) { if (id !== lastAddedId) ui.readState.textContent = `Reading ${hit.card ? hit.card.n : hit.unknownCode}… ${pending.n}/${need}`; return; }
      pending = null;
      const top = onPile[onPile.length - 1], under = onPile[onPile.length - 2];
      if (top && top.pull && under && under.id === id && id !== lastAddedId) { // you pulled the top card off: this is the one under it
        onPile.pop(); armed = false; heldId = id; lastAddedId = id;
        ui.readState.textContent = `Card underneath (${hit.card ? hit.card.n : id}): not counted again. Drop the next card.`;
        return;
      }
      armed = false; lastAddAt = performance.now(); heldId = id;
      if (id === lastAddedId) { // same card as the one just added: a back-to-back repeat is never counted.
        showLast(lastState); // leave the panel as it was (Make foil and binder still apply to the last copy); no sound
        return;
      }
      lastAddedId = id;
      const rec = addCard(hit.card, { unknownId: hit.unknownId, unknownCode: hit.unknownCode, set: hit.set });
      afterAdd(hit.card, rec, hit.card ? 'Added. Drop the next card.' : 'Added a code that is not in the card list. Check it.');
    } catch (e) {
      console.error(e); ui.readState.textContent = 'OCR error: ' + (e && e.message || e);
    } finally { w.busy = false; }
  }

  /* ---- camera ---- */
  async function listCams() {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      ui.camSel.innerHTML = '<option value="">Ultra wide</option>' + devs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Camera ' + (i + 1))}</option>`).join('');
      ui.camSel.value = devs.some(d => d.deviceId === settings.cam) ? settings.cam : '';
    } catch (e) { /* ignore */ }
  }
  function setStart(label, icon) { ui.start.innerHTML = `<svg class="ic"><use href="#i-${icon}"/></svg>`; ui.start.setAttribute('aria-label', label); ui.start.title = label; }
  let wakeLock = null;
  async function startCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('No camera here', 'err');
      ui.hint.innerHTML = 'This page can\'t use the camera here. Open it from its <b>https://</b> address in Safari, or use <b>Photos</b>.';
      return;
    }
    stopCam();
    const N = settings.res === '2160' ? 3840 : 1920;
    const res = { width: { ideal: N }, height: { ideal: N } }; // square ideal: let the phone pick its native shape, no cropping
    // Default: the back ultra-wide camera (it focuses closest). Its id is looked up once camera access is allowed.
    const want = settings.cam || settings.uwId || '';
    const video = want ? Object.assign({ deviceId: { exact: want } }, res) : Object.assign({ facingMode: { ideal: 'environment' } }, res);
    try {
      try { stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
      catch (e) { if (!want || settings.cam) throw e; settings.uwId = ''; store.set('settings', settings); stream = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ facingMode: { ideal: 'environment' } }, res), audio: false }); }
      if (!settings.cam && !settings.uwId) {
        const uw = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'videoinput' && /ultra ?wide/i.test(d.label) && !/front/i.test(d.label));
        const cur = stream.getVideoTracks()[0];
        if (uw) { settings.uwId = uw.deviceId; store.set('settings', settings); }
        if (uw && cur && cur.getSettings().deviceId !== uw.deviceId) {
          stream.getTracks().forEach(t => t.stop());
          stream = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ deviceId: { exact: uw.deviceId } }, res), audio: false });
        }
      }
    } catch (e) {
      setStatus('Camera blocked', 'err');
      ui.hint.innerHTML = 'Camera access was refused (' + esc(e.name || 'error') + '). In Safari, tap <b>aA</b> → Website Settings → Camera → Allow, then try again. You can still use <b>Photos</b>.';
      return;
    }
    ui.video.srcObject = stream;
    try { await ui.video.play(); } catch (e) { /* autoplay */ }
    await new Promise(r => { if (ui.video.videoWidth) r(); else ui.video.onloadedmetadata = () => r(); });
    const ar = +(ui.video.videoWidth / ui.video.videoHeight).toFixed(3);
    if (!geom || geom.ar !== ar) { geom = defaultGeom(ui.video.videoWidth, ui.video.videoHeight); geom.ar = ar; store.set('geom', geom); }
    ui.hint.style.display = 'none';
    running = true; resetRead(); prevThumb = null;
    await setupZoom();
    ui.torch.hidden = false; torchOn = false; ui.torch.setAttribute('aria-pressed', 'false');
    if (settings.torch === '1') setTorch(true, true);
    fixTinyOutline();
    placeQuick();
    setStart('Pause', 'pause');
    setStatus('Scanning', 'on'); ui.status.title = `Camera ${ui.video.videoWidth}×${ui.video.videoHeight}`;
    const tip = 'Line the card up with the dashed outline. The blue box should sit over the code.';
    if (lastRec) ui.readState.textContent = tip; // keep showing the last card
    else { showRead(null, tip, false); ui.readCode.textContent = 'Ready'; }
    try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ }
    listCams();
    loop();
  }
  function stopCam() {
    running = false; setTimeout(placeQuick, 0); if (ui.zoomPill) ui.zoomPill.hidden = true; if (ui.torch) ui.torch.hidden = true; torchOn = false;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    try { if (wakeLock) wakeLock.release(); } catch (e) { /* ignore */ }
    wakeLock = null;
  }
  ui.start.onclick = () => {
    if (settings.say === '1' && window.speechSynthesis) { try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) { /* ignore */ } }
    if (actx && actx.state === 'suspended') actx.resume();
    if (!actx && settings.snd === '1') { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* ignore */ } }
    if (running) { stopCam(); setStart('Resume camera', 'camera'); setStatus('Paused'); drawOverlay(); }
    else startCam();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) { stopCam(); setStart('Resume camera', 'camera'); setStatus('Paused'); } });

  ui.foil.onclick = () => { foilBatch = !foilBatch; ui.foil.setAttribute('aria-pressed', foilBatch); $('#kpBatch').setAttribute('aria-pressed', foilBatch); toast(foilBatch ? 'Commons and uncommons now count as foil' : 'Commons and uncommons now count as normal'); };
  ui.nextFoil.onclick = () => setNextFoil(!nextFoil);
  ui.undo.onclick = undo;
  ui.redo.onclick = redo;
  ui.again.onclick = () => {
    if (dcOn()) { const id = dc.scans[dc.scans.length - 1], c = id && IX && IX.byId.get(id); if (c) { const rec = addCard(c); afterAdd(c, rec, 'Added another copy', true); } return; }
    const last = log[log.length - 1]; if (!last) return;
    const card = IX.byId.get(last.id);
    if (card) { const rec = addCard(card, { foil: last.foil, binder: last.binder }); afterAdd(card, rec, 'Added another copy', true); }
    else { const e = tally[last.key]; if (e) { e[last.foil ? 'foil' : 'normal']++; log.push(Object.assign({}, last, { t: Date.now() })); redoStack = []; save(); render(); showLast('Added another copy'); } }
  };

  /* ---- settings ---- */
  const bind = (el, key, onchange) => { el.value = settings[key]; el.onchange = () => { settings[key] = el.value; store.set('settings', settings); if (onchange) onchange(); }; };
  bind(ui.camSel, 'cam', () => { if (running) startCam(); });
  bind(ui.resSel, 'res', () => { if (running) startCam(); });
  bind(ui.needSel, 'need'); bind(ui.moveSel, 'move'); bind(ui.unkSel, 'unk'); bind(ui.bfSel, 'bf'); bind(ui.sndSel, 'snd');
  bind(ui.valSel, 'val', () => { render(); usageNote(); });
  bind(ui.pileSel, 'pile', () => { if (settings.pile === '0') ui.pile.hidden = true; else if (lastCard) showPile(pileOf(lastCard)); });
  bind(ui.metaTopSel, 'metaTop'); bind(ui.capSel, 'cap');
  const sortMode = () => { document.body.classList.toggle('sortDom', settings.sort !== 'play'); if (lastCard && !dcOn()) showPile(pileOf(lastCard)); render(); usageNote(); };
  bind(ui.sortSel, 'sort', sortMode); bind(ui.slvSel, 'slv', sortMode); bind(ui.dblSel, 'dbl', sortMode); bind(ui.tlSel, 'tl', sortMode); sortMode();
  bind(ui.junkSel, 'junk', () => { render(); usageNote(); }); bind(ui.metaSel, 'meta', () => { render(); usageNote(); });
  bind(ui.sayName, 'say', () => { if (settings.say === '1') say('Card names on'); });
  bind(ui.dbgSel, 'dbg', () => { ui.debug.style.display = settings.dbg === '1' ? 'block' : 'none'; });
  ui.debug.style.display = settings.dbg === '1' ? 'block' : 'none';

  /* ---- photos ---- */
  ui.photoIn.onchange = async () => {
    const files = [...ui.photoIn.files]; ui.photoIn.value = '';
    if (!files.length) return;
    if (!worker) { toast('Still loading the reader, try again in a moment'); return; }
    const wasRunning = running; if (running) { stopCam(); }
    ui.photoLog.innerHTML = `<div>Reading ${files.length} photo${files.length > 1 ? 's' : ''}…</div>`;
    const lines = [];
    let ok = 0;
    for (const f of files) {
      let bmp;
      try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
      catch (e) { try { bmp = await createImageBitmap(f); } catch (e2) { lines.push(`<div>${esc(f.name)}: can't open this image</div>`); continue; } }
      const W = bmp.width, H = bmp.height;
      const tries = [];
      if (geom) tries.push([geom.box.x * W, geom.box.y * H, geom.box.w * W, geom.box.h * H, 0]);
      tries.push([0, H * 0.82, W * 0.62, H * 0.18, 0]);           // card filling the photo
      tries.push([0, H * 0.55, W * 0.7, H * 0.45, '11']);          // card smaller in the photo
      if (settings.bf !== '0') { // a battlefield photographed upright: its code is sideways in the top-left or bottom-right
        if (geom) for (const r of bfRels()) { const q = boxFromCard(geom.card, r); tries.push([q.x * W, q.y * H, q.w * W, q.h * H, 0, r.dir]); }
        tries.push([0, 0, W * 0.2, H * 0.62, 0, -1]);
        tries.push([W * 0.8, H * 0.38, W * 0.2, H * 0.62, 0, 1]);
      }
      let hit = null, text = '';
      for (const [x, y, w, h, psm, dir] of tries) {
        const c = dir ? prepRot(bmp, x, y, w, h, dir, 1400) : prep(bmp, x, y, w, h, psm ? 2200 : 1400);
        text = await ocr(c, psm || undefined);
        showDebug(c, text);
        hit = RS.parse(IX, text, settings.unk === '1' && !dir);
        if (hit && dir && !isBattlefield(hit.card)) hit = null;
        if (hit) break;
      }
      if (bmp.close) bmp.close();
      if (hit) { const rec = addCard(hit.card, { unknownId: hit.unknownId, unknownCode: hit.unknownCode, set: hit.set }); afterAdd(hit.card, rec, 'Added from a photo', true); ok++; lines.push(`<div>${esc(f.name)}: <b>${esc(hit.card ? hit.card.n : hit.unknownId)}</b> (${esc(hit.card ? hit.card.c : hit.unknownCode)})</div>`); }
      else lines.push(`<div>${esc(f.name)}: no code found. Add it by hand.</div>`);
      ui.photoLog.innerHTML = `<div>Read ${lines.length} of ${files.length}…</div>` + lines.join('');
    }
    ui.photoLog.innerHTML = `<div>Done: found ${ok} of ${files.length}.</div>` + lines.join('');
    if (ok) beep(true);
    if (wasRunning) startCam();
  };

  /* ---- boot ---- */
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* optional */ }
  (async () => {
    render();
    try {
      DATA = await (await fetch('cards.json', { cache: 'no-cache' })).json();
      IX = RS.makeIndex(DATA);
      qFillSets(); placeQuick(); kpFillSets(); kp.open.disabled = false;
      byName = new Map(); for (const c of DATA.cards) { const k = normName(c.n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(c); }
      mcInit();
      DeckCheck.setCards(DATA.cards); dcRefresh();
      usageNote(); fetchUsage();
      ui.cardList.innerHTML = DATA.cards.map(c => `<option value="${esc(c.c + ' · ' + c.n)}"></option>`).join('');
      ui.dataNote.textContent = `Card list: ${DATA.cards.length} printings from ${DATA.sets.map(s => s.name).join(', ')} (${DATA.source}, ${DATA.fetched}). Promo cards are not in it; add those by hand.`;
      render();
    } catch (e) { setStatus('Card list failed to load', 'err'); return; }
    try {
      setStatus('Loading…');
      await initOCR();
      setStatus('Ready');
      ui.start.disabled = false;
    } catch (e) {
      console.error(e); setStatus('Reader failed to load', 'err');
      ui.hint.textContent = 'The text reader could not load: ' + (e && e.message || e);
    }
    window.addEventListener('resize', drawOverlay);
  })();
  (async () => { // prices: TCGplayer market prices, refreshed daily in a public file
    let d = null;
    try { const r = await fetch(PRICE_URL, { cache: 'no-cache' }); if (r.ok) { d = await r.json(); store.set('prices', { updated: d.updated, prices: d.prices }); } } catch (e) { /* offline */ }
    if (!d) d = store.get('prices', null);
    if (d && d.prices) {
      PRICES = d.prices; priceDate = d.updated || '';
      ui.priceNote.textContent = `Prices: TCGplayer market prices from ${priceDate}, via github.com/rleutz/riftbound-prices. One price per card, so foil commons may be worth more than shown.`;
    } else ui.priceNote.textContent = 'Prices: could not load (no connection). Scanning still works.';
    render();
  })();
  /* ---- version, refresh, and update check ---- */
  // A Home Screen app has no reload button: tapping the version number reloads, and a newer version on the site shows an Update button.
  const verEl = document.getElementById('appVer'), updBtn = document.getElementById('updateBtn');
  if (verEl) verEl.textContent = 'v' + APP_VERSION;
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  // Load the page from a fresh address so the phone can't reuse an older copy it kept.
  const hardReload = () => { location.replace(location.pathname + '?u=' + Date.now()); };
  if (verEl) { verEl.setAttribute('role', 'button'); verEl.setAttribute('aria-label', 'Version ' + APP_VERSION + '. Tap to reload'); verEl.onclick = hardReload; }
  if (updBtn) updBtn.onclick = hardReload;
  if (location.search.includes('u=')) history.replaceState(null, '', location.pathname); // tidy the address after a refresh
  async function checkUpdate() {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const v = String((await r.json()).version || '');
      if (v && newer(v, APP_VERSION)) { updBtn.textContent = 'Update v' + v; updBtn.hidden = false; }
    } catch (e) { /* offline: try again next time */ }
  }
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });

  window.__rs = { get lastMotion() { return lastMotion; }, bfRels, boxFromCard, prepRot, isBattlefield, prep, ocr, settings, get prices() { return PRICES; }, get worker() { return worker; }, get workers() { return pool; }, get onPile() { return onPile; }, get zooms() { return zooms; }, readHit, tooSmall, zoomCornerRead, liveImage, stripPgm, get tally() { return tally; }, get log() { return log; }, csv, textList, RS, get IX() { return IX; }, get geom() { return geom; }, set geom(g) { geom = g; } };
}
