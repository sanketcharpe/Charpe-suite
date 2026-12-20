/* Letter → case (Dec 2026).
   On the Letter page of Billing: pick the court (CAT, MAT, Labour / Industrial Court, or all), type the
   case number or a party name, and the case is traced — everything the Case Manager holds, plus a fresh
   fetch from the court site (CAT and MAT need no CAPTCHA; Labour / Industrial Courts go through the
   official eCourts CAPTCHA, shown right here). Ticked parts go into the letter: addressee, subject,
   a status paragraph and the dates of hearing. Orders can be enclosed through 📎 Enclose orders.

   From the Case Manager, ✉ Send letter on a case opens this page with that case already picked:
   window.CharpeLetterCase(id). */
(function () {
  'use strict';
  var A = window.CBapp;
  if (!A) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = A.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };
  function db() { return A.db; }
  function toast(m) { A.toast(m); }
  function dmy(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || ''); }
  function today() { return A.todayISO(); }

  /* ---------------- the Case Manager's data ---------------- */
  function cases() {
    var c = [];
    try { c = JSON.parse(localStorage.getItem('cpm_c') || '[]') || []; } catch (e) {}
    return c.filter(function (x) { return x && !x.del; });
  }
  function caseById(id) { return cases().find(function (c) { return c.id === id; }) || null; }
  function ctit(c) { var pl = c.pl || '', de = c.de || ''; return pl && de ? pl + ' Vs. ' + de : (pl || de || ''); }
  function casesWin() {
    try {
      var f = window.parent && window.parent !== window ? window.parent.document.getElementById('fCases') : null;
      return f ? f : null;
    } catch (e) { return null; }
  }
  /* the Case Manager page (in the shell), loaded if it is not yet */
  async function cm(fn) {
    var f = casesWin(); if (!f) return null;
    if (!f.getAttribute('src')) f.setAttribute('src', 'cases.html');
    var t0 = Date.now();
    while (!(f.contentWindow && f.contentWindow[fn || 'cmUpdateCase']) && Date.now() - t0 < 20000) await new Promise(function (r) { setTimeout(r, 400); });
    return f.contentWindow && f.contentWindow[fn || 'cmUpdateCase'] ? f.contentWindow : null;
  }
  function host() { try { return window.CharpeHost || (window.parent !== window && window.parent.CharpeHost) || null; } catch (e) { return null; } }

  /* ---------------- courts ---------------- */
  var COURTS = {
    cat: { label: 'CAT', rx: /central\s+administrative|\bC\.?\s*A\.?\s*T\b/i, name: 'Central Administrative Tribunal, Mumbai Bench (circuit sitting at Nagpur)', hon: "Hon'ble Tribunal", nocap: true },
    mat: { label: 'MAT', rx: /maharashtra\s+administrative|\bM\.?\s*A\.?\s*T\b/i, name: 'Maharashtra Administrative Tribunal, Nagpur Bench', hon: "Hon'ble Tribunal", nocap: true },
    li:  { label: 'Labour / Industrial Court', rx: /lab(o|ou)r\s+(court|tribunal)|industrial\s+(court|tribunal)/i, name: 'Industrial Court, Nagpur', hon: "Hon'ble Court" },
    all: { label: 'All courts', rx: /./, hon: "Hon'ble Court" }
  };
  function courtOf(c) {
    var t = String(c.court || '');
    if (COURTS.cat.rx.test(t)) return 'cat';
    if (COURTS.mat.rx.test(t)) return 'mat';
    if (COURTS.li.rx.test(t)) return 'li';
    return '';
  }
  function honOf(c) {
    var k = courtOf(c);
    if (k) return COURTS[k].hon;
    return /tribunal/i.test(c.court || '') ? "Hon'ble Tribunal" : "Hon'ble Court";
  }

  /* ---------------- search ---------------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim(); }
  function numParts(q) {
    var m = String(q).match(/(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)?\d{2})\b/i);
    if (m) return { n: String(+m[1]), y: m[2].length === 2 ? '20' + m[2] : m[2] };
    m = String(q).match(/\b(\d{1,6})\b/);
    return m ? { n: String(+m[1]), y: '' } : null;
  }
  function search(q, court) {
    q = String(q || '').trim(); if (q.length < 2) return [];
    var rx = COURTS[court || 'all'].rx, np = numParts(q);
    var w = norm(q.replace(/(\d{1,6})\s*(?:\/|of|-)\s*\d{2,4}/i, ' ')).split(' ').filter(function (x) { return x.length > 1 && !/^(no|vs|v|the|and|of|oa|ulp|ta|ra|cp|ma)$/.test(x); });
    return cases().filter(function (c) { return rx.test(c.court || '') || (court === 'all'); }).map(function (c) {
      var s = 0, cn = String(c.cn || '');
      if (np) {
        var cm2 = cn.match(/(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)\d{2})/i);
        if (cm2 && String(+cm2[1]) === np.n && (!np.y || cm2[2] === np.y)) s += np.y ? 10 : 6;
        else if (new RegExp('(^|\\D)0*' + np.n + '(\\D|$)').test(cn)) s += 2;
      }
      var hay = norm(cn + ' ' + ctit(c) + ' ' + (c.cl || '') + ' ' + (c.cnr || ''));
      w.forEach(function (x) { if (hay.indexOf(x) >= 0) s += 3; });
      if (!np && !w.length) s = 0;
      return { c: c, s: s };
    }).filter(function (x) { return x.s >= 3; }).sort(function (a, b) {
      return b.s - a.s || String(b.c.nd || '').localeCompare(String(a.c.nd || ''));
    }).slice(0, 10).map(function (x) { return x.c; });
  }

  /* ---------------- the bills of a case, and its addressee ---------------- */
  function refMatches(ref, c) {
    if (window.CBAI && window.CBAI._refMatches) return window.CBAI._refMatches(ref, c);
    var m = String(c.cn || '').match(/(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)\d{2})/i); if (!m) return false;
    return new RegExp('(^|\\D)0*' + (+m[1]) + '\\s*(\\/|OF|-)\\s*' + m[2] + '(\\D|$)', 'i').test(String(ref || ''));
  }
  function billsOf(c) {
    return (db().invoices || []).filter(function (v) { return refMatches(v.reference, c); })
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }
  function lettersOf(c) {
    return (db().letters || []).filter(function (l) { return l.status !== 'draft' && (l.caseId === c.id || refMatches(l.text || '', c)); })
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }
  function addressee(c, bills) {
    var last = bills[bills.length - 1], src = '';
    if (last && last.billTo) { src = 'last bill ' + last.number; return { lines: lines(last.billTo), src: src }; }
    var name = String(c.cl || '').toLowerCase().trim();
    if (name) {
      var hit = (db().clients || []).find(function (k) { var n = String(k.name || '').toLowerCase(); return n && (n === name || n.indexOf(name) >= 0 || name.indexOf(n) >= 0); });
      if (hit) return { lines: lines(hit.address || hit.name), src: 'client directory' };
    }
    return { lines: [], src: '' };
  }
  function lines(t) {
    var l = String(t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    if (l.length === 1 && l[0].length > 34 && l[0].indexOf(',') > -1) { var i = l[0].indexOf(','); l = [l[0].slice(0, i + 1), l[0].slice(i + 1).trim()]; }
    return l;
  }

  /* ---------------- what goes into the letter ---------------- */
  function subjectOf(c) {
    var k = courtOf(c), court = c.court || (k ? COURTS[k].name : '');
    return (c.cn ? c.cn + ' — ' : '') + ctit(c) + (court ? ', before the ' + court.replace(/^the\s+/i, '') : '') + '.';
  }
  function lastHearing(c) {
    var td = today(), best = null;
    ((c.eco && c.eco.hh) || []).forEach(function (h) { var d = h.bd || h.d; if (d && d <= td && (!best || d > best.d)) best = { d: d, t: h.biz || h.p || '' }; });
    if (c.pd && c.pd <= td && (!best || c.pd >= best.d)) best = { d: c.pd, t: c.ps || (best && best.d === c.pd ? best.t : '') };
    return best;
  }
  function statusPara(c) {
    var hon = honOf(c), lh = lastHearing(c), e = c.eco || {}, s = [];
    var nd = c.nd && c.nd >= today() ? c.nd : (e.next && e.next >= today() ? e.next : '');
    var ns = nd === c.nd ? (c.ns || '') : (e.stage || '');
    if (/disposed/i.test(c.st || '') || e.dispFlag) {
      s.push('The above matter has been disposed of by the ' + hon + (e.decision ? ' on ' + dmy(e.decision) : '') + (e.disposal ? ' (' + e.disposal + ')' : '') + '.');
    } else {
      if (lh) s.push('The above matter was last listed before the ' + hon + ' on ' + dmy(lh.d) + (lh.t ? ' (' + clip(lh.t).replace(/\.$/, '') + ')' : '') + '.');
      if (nd) s.push((lh ? 'It is' : 'The above matter is') + ' now fixed on ' + dmy(nd) + (ns ? ' for ' + clip(ns).replace(/\.$/, '').replace(/^for\s+/i, '') : '') + '.');
      else s.push((lh ? 'The' : 'The') + ' next date in the matter is yet to be notified by the ' + hon + '.');
    }
    return s.join(' ');
  }
  function clip(t) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > 160 ? t.slice(0, 157) + '…' : t; }
  function hearingsPara(c) {
    var out = {}, td = today();
    ((c.eco && c.eco.hh) || []).forEach(function (h) { var d = h.bd || h.d; if (d && d <= td) out[d] = clip(h.biz || h.p || ''); });
    (c.hist || []).forEach(function (h) { if (h.pd && h.pd <= td && !out[h.pd]) out[h.pd] = clip(h.ps || h.note || ''); });
    var ds = Object.keys(out).sort();
    if (!ds.length) return '';
    return 'The matter has been listed on ' + ds.map(function (d) { return dmy(d) + (out[d] ? ' (' + out[d] + ')' : ''); }).join(', ') + '.';
  }

  /* ---------------- the panel ---------------- */
  var CSS = '#lc-card .lc-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#lc-card select,#lc-card input[type=text]{font:inherit;padding:7px 9px;border:1px solid #c9d0da;border-radius:7px;box-sizing:border-box}' +
    '#lc-card input[type=text]{flex:1;min-width:150px}#lc-res{margin-top:6px}#lc-res .lc-hit{padding:7px 9px;border:1px solid #e1e5ec;border-radius:7px;margin-top:5px;cursor:pointer;font-size:12.5px;line-height:1.35}' +
    '#lc-res .lc-hit:hover{background:#f3f7fd;border-color:#9fb2d0}#lc-res .lc-hit small{color:#6b7686}#lc-det{margin-top:8px;font-size:12.5px;line-height:1.45}' +
    '#lc-det .lc-box{border:1px solid #dfe5ee;border-radius:8px;padding:9px 11px;background:#fafcff}#lc-det .lc-g{display:grid;grid-template-columns:auto 1fr;gap:2px 10px}#lc-det .lc-g b{color:#6b7686;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding-top:2px}' +
    '#lc-det .lc-put label{display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-size:12.5px;text-transform:none;letter-spacing:0;font-weight:400;color:inherit}#lc-det .lc-put input{width:auto;margin-top:2px}' +
    '#lc-det .lc-warn{background:#fff8e6;border:1px solid #f0d48a;border-radius:6px;padding:6px 9px;margin-top:6px}#lc-card,#lc-det .lc-box,#lc-det label,#lc-det .lc-warn,#lc-res .lc-warn{white-space:normal;overflow-wrap:anywhere;min-width:0;max-width:100%;box-sizing:border-box}#lc-det .lc-prev{white-space:pre-wrap;color:#444;background:#fff;border:1px dashed #d4dae4;border-radius:6px;padding:6px 8px;margin-top:4px;font-size:12px}';
  var PICK = null;   /* the case picked */

  function mount() {
    var side = $('#view-letter .m5-side'); if (!side || $('#lc-card')) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var card = document.createElement('div'); card.className = 'card'; card.id = 'lc-card';
    card.innerHTML = '<h2>Case for this letter</h2>' +
      '<div class="lc-row"><select id="lc-court" title="Court">' +
      ['cat', 'mat', 'li', 'all'].map(function (k) { return '<option value="' + k + '">' + COURTS[k].label + '</option>'; }).join('') + '</select>' +
      '<input type="text" id="lc-q" placeholder="Case no. or party name" autocomplete="off"></div>' +
      '<div id="lc-res"></div><div id="lc-det"></div>';
    side.insertBefore(card, side.firstChild);
    try { var last = localStorage.getItem('cb_lc_court'); if (last && COURTS[last]) $('#lc-court').value = last; } catch (e) {}
    var q = $('#lc-q');
    q.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); var f = $('#lc-res .lc-hit'); if (f) f.click(); } });
    q.addEventListener('input', results);
    $('#lc-court').addEventListener('change', function () { try { localStorage.setItem('cb_lc_court', this.value); } catch (e) {} results(); });
  }

  function results() {
    var q = $('#lc-q').value.trim(), court = $('#lc-court').value, box = $('#lc-res');
    if (q.length < 2) { box.innerHTML = ''; return; }
    var list = search(q, court);
    if (!list.length) {
      var np = numParts(q);
      box.innerHTML = '<div class="lc-warn" style="background:#fff8e6;border:1px solid #f0d48a;border-radius:6px;padding:6px 9px;font-size:12.5px">No ' + (court === 'all' ? '' : esc(COURTS[court].label) + ' ') + 'case in the Case Manager matches “' + esc(q) + '”.' +
        (court !== 'all' && court !== 'li' && np && np.y ? '<div style="margin-top:6px"><button class="btn sm" id="lc-add" type="button">＋ Add it and fetch from ' + esc(COURTS[court].label) + '</button></div>' : '') +
        (court === 'li' && np && np.y ? '<div style="margin-top:6px"><button class="btn sm" id="lc-add" type="button">＋ Add it to the Case Manager</button><div class="hint" style="margin-top:4px">Then Fetch now on the case finds its CNR on eCourts with one CAPTCHA.</div></div>' : '') +
        (!np || !np.y ? '<div class="hint" style="margin-top:4px">To add a new case, type its number with the year, e.g. O.A. 297/2026.</div>' : '') + '</div>';
      var ab = $('#lc-add'); if (ab) ab.onclick = function () { addCase(q, court); };
      return;
    }
    box.innerHTML = list.map(function (c, i) {
      return '<div class="lc-hit" data-i="' + i + '"><b>' + esc(c.cn || '—') + '</b> — ' + esc(ctit(c)) + '<br><small>' + esc(c.court || '') + (c.nd ? ' · next ' + dmy(c.nd) : '') + '</small></div>';
    }).join('');
    $$('#lc-res .lc-hit').forEach(function (el) { el.onclick = function () { pick(list[+el.dataset.i]); }; });
  }

  function pick(c) {
    if (!c) return;
    PICK = c.id;
    $('#lc-res').innerHTML = '';
    $('#lc-q').value = c.cn || ctit(c);
    var k = courtOf(c); if (k && $('#lc-court').value !== 'all') $('#lc-court').value = k;
    paint();
  }

  async function paint(fetchMsg) {
    var det = $('#lc-det'), c = PICK && caseById(PICK);
    if (!det) return;
    if (!c) { det.innerHTML = ''; return; }
    var e = c.eco || {}, bills = billsOf(c), lets = lettersOf(c), ad = addressee(c, bills), lh = lastHearing(c);
    var w = await cm('cmCaseInfo'), info = w && w.cmCaseInfo ? w.cmCaseInfo(c.id) : null;
    if (PICK !== c.id) return;
    var orders = info ? (info.orders || []) : [], lastOrd = orders.filter(function (o) { return o.d; }).sort(function (a, b) { return String(b.d).localeCompare(String(a.d)); })[0];
    var row = function (l, v) { return v ? '<b>' + l + '</b><span>' + v + '</span>' : ''; };
    var stale = c.nd && c.nd < today() && !/disposed/i.test(c.st || '');
    det.innerHTML = '<div class="lc-box"><div class="lc-g">' +
      row('Case', '<b>' + esc(c.cn || '') + '</b>') + row('Parties', esc(ctit(c))) + row('Court', esc(c.court || '')) +
      row('Judge', esc(c.jd || e.judge || '')) + row('Client', esc(c.cl || '')) + row('CNR', esc(c.cnr || '')) +
      row('Last date', lh ? dmy(lh.d) + (lh.t ? ' — ' + esc(clip(lh.t)) : '') : '') +
      row('Next date', c.nd ? '<b>' + dmy(c.nd) + '</b>' + (c.ns ? ' — ' + esc(c.ns) : '') + (stale ? ' <span style="color:#b3261e">(passed)</span>' : '') : '<span style="color:#b3261e">none entered</span>') +
      row('Court site', e.at ? 'read ' + esc(info && info.atText || dmy(String(e.at).slice(0, 10))) + (e.stage ? '<br>stage: ' + esc(e.stage) : '') + (e.next ? '<br>next: ' + dmy(e.next) : '') : '<span style="color:#a15c00">never fetched</span>') +
      row('Orders', orders.length ? orders.length + ' on record' + (lastOrd ? ' · latest ' + dmy(lastOrd.d) : '') + (info && info.pending ? ' · ' + info.pending + ' not downloaded' : '') : (info ? 'none yet' : '')) +
      row('Bills', bills.length ? bills.length + ' · last ' + esc(bills[bills.length - 1].number) + ' of ' + dmy(bills[bills.length - 1].date) : '') +
      row('Letters', lets.length ? lets.length + ' · last No. ' + esc(lets[lets.length - 1].no || '') + ' of ' + dmy(lets[lets.length - 1].date) : '') +
      '</div>' +
      '<div class="lc-row" style="margin-top:8px"><button class="btn sm" id="lc-fetch" type="button">⟳ Fetch latest from the court</button>' +
      '<button class="btn sm ghost" id="lc-open" type="button" title="Open this case in the Case Manager">Open case</button>' +
      '<button class="btn sm ghost" id="lc-x" type="button">✕</button></div><div id="lc-upd" style="margin-top:6px">' + (fetchMsg || '') + '</div>' +
      (!w ? '<div class="lc-warn">Open Charpe Suite from its home page to fetch from the court and see the orders.</div>' : '') +
      '</div>' +
      '<div class="lc-box lc-put" style="margin-top:8px"><div style="font-weight:600;margin-bottom:2px">Put into the letter</div>' +
      '<label><input type="checkbox" id="lc-pa"' + (ad.lines.length ? ' checked' : ' disabled') + '> Addressee' + (ad.lines.length ? ' <small style="color:#6b7686">(from ' + esc(ad.src) + ')</small>' : ' <small style="color:#6b7686">(none on record)</small>') + '</label>' +
      '<label><input type="checkbox" id="lc-ps" checked> Subject: ' + esc(subjectOf(c)) + '</label>' +
      '<label><input type="checkbox" id="lc-pt" checked> Status paragraph</label><div class="lc-prev" id="lc-tp">' + esc(statusPara(c)) + '</div>' +
      (hearingsPara(c) ? '<label><input type="checkbox" id="lc-ph"> All dates of hearing</label>' : '') +
      '<div class="lc-row" style="margin-top:8px"><button class="btn sm primary" id="lc-go" type="button">Put into the letter</button>' +
      '<button class="btn sm" id="lc-enc" type="button">📎 Enclose orders</button></div></div>';
    $('#lc-x').onclick = function () { PICK = null; det.innerHTML = ''; $('#lc-q').value = ''; };
    $('#lc-open').onclick = function () { openInCases(c.id); };
    $('#lc-fetch').onclick = function () { fetchNow(c); };
    $('#lc-go').onclick = function () { put(c, ad); };
    $('#lc-enc').onclick = function () {
      ensureLetter(function () { var b = $('#en-btn'); if (b) b.click(); else toast('Reload the page once to enclose orders'); });
    };
    if (stale && w && info && info.kind !== 'none' && !fetchMsg) $('#lc-upd').innerHTML = '<div class="lc-warn">The next date on record has passed — press <b>⟳ Fetch latest</b> before writing the status.</div>';
  }

  async function fetchNow(c) {
    var w = await cm('cmUpdateCase'), box = $('#lc-upd');
    if (!w) { box.innerHTML = '<div class="lc-warn">Open Charpe Suite from its home page (not the billing page alone) to fetch from the court.</div>'; return; }
    var info = w.cmCaseInfo(c.id);
    if (info && info.kind === 'none') {
      box.innerHTML = '<div class="lc-warn">' + esc(info.why) + ' <button class="btn sm" id="lc-cnr" type="button">Find it in the Case Manager</button></div>';
      $('#lc-cnr').onclick = function () { openInCases(c.id, true); };
      return;
    }
    $('#lc-fetch').disabled = true;
    try {
      await w.cmUpdateCase(c.id, box);
      var keep = box.innerHTML;
      setTimeout(function () { if (PICK === c.id) paint(keep); }, 1200);
    } catch (e) { var b = $('#lc-fetch'); if (b) b.disabled = false; }
  }

  function openInCases(id, fetch) {
    var h = host(), f = casesWin();
    if (!h || !f || !f.contentWindow) { toast('Open Charpe Suite from its home page to open the case'); return; }
    h.go('cases');
    setTimeout(function () {
      try {
        var w = f.contentWindow;
        if (w.csOpen) { w.csOpen(id); if (fetch) { var b = w.document.querySelector('#csp [data-a="fetch"]'); if (b) b.click(); } }
      } catch (e) {}
    }, 250);
  }

  async function addCase(q, court) {
    var w = await cm('normCase');
    if (!w || !w.C || !w.saveAll) { toast('Open Charpe Suite from its home page to add cases'); return; }
    var cn = q.trim(), pl = '', de = '';
    var m = cn.match(/^(.*?\d{1,6}\s*(?:\/|of|-)\s*(?:19|20)?\d{2})\s*[-—,:]?\s*(.*)$/i);
    if (m) { cn = m[1].trim(); var pt = m[2].split(/\s+(?:v\/s|vs\.?|v\.)\s+/i); pl = (pt[0] || '').trim(); de = (pt[1] || '').trim(); }
    if (!/[a-z]/i.test(cn.replace(/\d/g, ''))) cn = (court === 'li' ? 'Complaint (ULP) No. ' : 'O.A. No. ') + cn;
    var courtName = court === 'li' ? prompt('Which court? (as you want it in the Case Manager)', 'Industrial Court, Nagpur') : COURTS[court].name;
    if (!courtName) return;
    if (!confirm('Add ' + cn + ' (' + courtName + ') to the Case Manager' + (court !== 'li' ? ' and fetch it from the court site' : '') + '?')) return;
    var nc = w.normCase({ cn: cn, court: courtName, pl: pl, de: de });
    nc.added = w.td ? w.td() : today(); nc.addedBy = 'Billing (letter)';
    if (w.touch) w.touch(nc);
    w.C.push(nc); w.saveAll();
    try { if (w.refresh) w.refresh(); } catch (e) {}
    try { var h = host(); if (h && h.nudge) h.nudge(); } catch (e) {}
    toast('Added to the Case Manager');
    PICK = nc.id; $('#lc-res').innerHTML = '';
    await paint();
    if (court !== 'li') fetchNow(caseById(nc.id) || nc);
  }

  /* a letter must be on the page first */
  function ensureLetter(then) {
    var l = window.CBL && window.CBL.current && window.CBL.current();
    if (l) { then(); return; }
    var b = $('#m5-new-gen'); if (b) b.click();
    setTimeout(function () { if (window.CBL.current()) then(); }, 150);
  }

  function put(c, ad) {
    var p = { caseId: c.id };
    if ($('#lc-pa') && $('#lc-pa').checked && ad.lines.length) p.addr = ad.lines;
    if ($('#lc-ps').checked) p.subj = subjectOf(c);
    var paras = [];
    if ($('#lc-pt').checked) paras.push(statusPara(c));
    if ($('#lc-ph') && $('#lc-ph').checked) paras.push(hearingsPara(c));
    if (paras.length) p.paras = paras;
    if (!p.addr && !p.subj && !p.paras) { toast('Tick what should go into the letter'); return; }
    ensureLetter(function () {
      if (!window.CBL.applyCase) { toast('Reload the page once to use this'); return; }
      window.CBL.applyCase(p);
      toast('Case details put into the letter — check the wording');
    });
  }

  /* ---------------- from the Case Manager: ✉ Send letter ---------------- */
  var PENDING = null;   /* asked for before Billing was signed in: done again once it is */
  window.CharpeLetterCase = function (id) {
    mount();
    PENDING = id;
    A.go('letter');
    var c = caseById(id);
    if (!c) { toast('That case is not in the Case Manager'); return; }
    var l = window.CBL && window.CBL.current && window.CBL.current();
    if (!l) { var b = $('#m5-new-gen'); if (b) b.click(); }
    var k = courtOf(c); $('#lc-court').value = k || 'all';
    pick(c);
    if (window.CBL && window.CBL.current && window.CBL.current()) PENDING = null;
    setTimeout(function () { var card = $('#lc-card'); if (card) card.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
  };

  function boot() {
    mount();
    var id = null;
    try { id = sessionStorage.getItem('__charpe_letter_case'); if (id) sessionStorage.removeItem('__charpe_letter_case'); } catch (e) {}
    var m = String(location.hash || '').match(/lettercase=([\w-]+)/);
    if (m) { id = m[1]; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
    if (id) setTimeout(function () { window.CharpeLetterCase(id); }, 400);
  }
  if (A.hooks) A.hooks.push(function () {
    mount();
    if (PENDING) { var id = PENDING; setTimeout(function () { if (PENDING === id) window.CharpeLetterCase(id); }, 300); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
