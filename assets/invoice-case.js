/* Invoice → case (Dec 2026).
   On the Invoice page of Billing: type a case number or a party name, pick the case, and its details
   are fetched from the Case Manager (and, on ⟳, freshly from the court site). "Fill the invoice" puts in
   the Reference and the Client / Bill To (from the last bill of that case, else the client directory),
   and the hearings not yet charged in any earlier bill can be added as Effective / Non-effective lines —
   dates in the note, non-effective capped at 5 (for CAT, 5 for the whole case across all bills). */
(function () {
  'use strict';
  var A = window.CBapp;
  if (!A) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = A.esc;
  function db() { return A.db; }
  function toast(m) { A.toast(m); }
  function today() { return A.todayISO(); }
  function dmy(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || ''); }
  function clip(t, n) { t = String(t || '').replace(/\s+/g, ' ').trim(); n = n || 140; return t.length > n ? t.slice(0, n - 1) + '…' : t; }

  /* ---------------- the Case Manager's data ---------------- */
  function cases() {
    var c = [];
    try { c = JSON.parse(localStorage.getItem('cpm_c') || '[]') || []; } catch (e) {}
    return c.filter(function (x) { return x && !x.del; });
  }
  function caseById(id) { return cases().find(function (c) { return c.id === id; }) || null; }
  function ctit(c) { var pl = c.pl || '', de = c.de || ''; return pl && de ? pl + ' vs. ' + de : (pl || de || ''); }
  function isCat(c) { return /administrative\s+tribunal|\bC\.?\s*A\.?\s*T\b/i.test(String(c.court || '')) && !/maharashtra/i.test(String(c.court || '')); }
  function cnKey(s) {
    if (window.CBAI && window.CBAI._cnKey) return window.CBAI._cnKey(s);
    s = String(s || '').toUpperCase();
    var m = s.match(/(\d{1,6})\s*(?:\/|OF|-)\s*((?:19|20)\d{2})/);
    return { t: s.replace(/\bNO\b\.?/g, '').replace(/[^A-Z]/g, ''), n: m ? String(+m[1]) : '', y: m ? m[2] : '' };
  }
  function refMatches(ref, c) {
    if (window.CBAI && window.CBAI._refMatches) return window.CBAI._refMatches(ref, c);
    var k = cnKey(c.cn); if (!k.n) return false;
    return new RegExp('(^|\\D)0*' + k.n + '\\s*(\\/|OF|-)\\s*' + k.y + '(\\D|$)', 'i').test(String(ref || ''));
  }

  /* ---------------- search: case number, party names, client, CNR ---------------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim(); }
  function numParts(q) {
    var m = String(q).match(/(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)?\d{2})\b/i);
    if (m) return { n: String(+m[1]), y: m[2].length === 2 ? '20' + m[2] : m[2] };
    m = String(q).match(/\b(\d{1,6})\b/);
    return m ? { n: String(+m[1]), y: '' } : null;
  }
  function search(q) {
    q = String(q || '').trim(); if (q.length < 2) return [];
    var np = numParts(q);
    var w = norm(q.replace(/(\d{1,6})\s*(?:\/|of|-)\s*\d{2,4}/i, ' ').replace(/\b\d{1,6}\b/g, ' ')).split(' ')
      .filter(function (x) { return x.length > 1 && !/^(no|vs|v|the|and|of)$/.test(x); });
    return cases().map(function (c) {
      var s = 0, cn = String(c.cn || ''), hit = 0;
      if (np) {
        var m = cn.match(/(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)\d{2})/i);
        if (m && String(+m[1]) === np.n && (!np.y || m[2] === np.y)) s += np.y ? 10 : 6;
        else if (new RegExp('(^|\\D)0*' + np.n + '(\\D|$)').test(cn)) s += 2;
        else return { c: c, s: 0 };
      }
      var hay = norm(cn + ' ' + (c.pl || '') + ' ' + (c.de || '') + ' ' + (c.cl || '') + ' ' + (c.cnr || '') + ' ' + (c.court || ''));
      w.forEach(function (x) { if (hay.indexOf(x) >= 0) { s += 3; hit++; } });
      if (w.length && !hit && !np) s = 0;
      return { c: c, s: s };
    }).filter(function (x) { return x.s >= 3; }).sort(function (a, b) {
      return b.s - a.s || String(b.c.nd || '').localeCompare(String(a.c.nd || ''));
    }).slice(0, 12).map(function (x) { return x.c; });
  }

  /* ---------------- earlier bills of the case ---------------- */
  var NE = /non[\s-]*effective/i, EF = /(^|[^a-z-])effective/i;
  function itemDates(it) {
    var out = [];
    String((it.name || '') + ' ' + (it.note || '')).replace(/revised\s+rate\s+(?:from|w\.?e\.?f\.?)\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}/gi, ' ')
      .replace(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/g, function (m, d, mo, y) {
        var iso = y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2); if (out.indexOf(iso) < 0) out.push(iso); return m; });
    return out;
  }
  function history(c) {
    var bills = (db().invoices || []).filter(function (v) { return refMatches(v.reference, c); })
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var dates = {}, ne = 0, last = '', tpl = { ef: null, ne: null };
    bills.forEach(function (v) {
      (v.items || []).forEach(function (it) {
        var nm = String(it.name || '');
        if (NE.test(nm)) { ne += Number(it.qty) || 0; tpl.ne = it; }
        else if (EF.test(nm)) tpl.ef = it;
        itemDates(it).forEach(function (d) { dates[d] = v.number; if (d > last) last = d; });
      });
    });
    return { bills: bills, dates: dates, ne: ne, last: last, tpl: tpl };
  }
  function catTpl(rx, notRx) {
    var l = (db().catalog || []).filter(function (k) { return rx.test(k.name || '') && !(notRx && notRx.test(k.name || '')); });
    return l[l.length - 1] || null;
  }
  function hearings(c) {
    var out = {}, td = today();
    ((c.eco && c.eco.hh) || []).forEach(function (h) { var d = h.bd || h.d; if (d && d <= td) out[d] = (out[d] ? out[d] + ' / ' : '') + (h.biz || h.p || ''); });
    (c.hist || []).forEach(function (h) { if (h.pd && h.pd <= td && !out[h.pd]) out[h.pd] = h.ps || h.note || ''; });
    if (c.pd && c.pd <= td && !out[c.pd]) out[c.pd] = c.ps || '';
    return Object.keys(out).sort().map(function (d) { return { d: d, t: clip(out[d], 160) }; });
  }
  function guessKind(t) {
    if (/heard|argu|judg|final order|disposed|evidence|cross|reply filed|written statement filed|admitted/i.test(t)) return 'ef';
    return 'ne';
  }
  function billTo(c, h) {
    var last = h.bills[h.bills.length - 1];
    if (last && (last.billTo || last.clientId)) return { clientId: last.clientId || '', billTo: last.billTo || '', src: 'last bill ' + last.number };
    var name = String(c.cl || '').toLowerCase().trim();
    if (name) {
      var hit = (db().clients || []).find(function (k) { var n = String(k.name || '').toLowerCase(); return n && (n === name || n.indexOf(name) >= 0 || name.indexOf(n) >= 0); });
      if (hit) return { clientId: hit.id, billTo: hit.address || hit.name, src: 'client directory' };
    }
    return { clientId: '', billTo: '', src: '' };
  }
  function reference(c, h) {
    var last = h.bills[h.bills.length - 1];
    if (last && last.reference && h.bills.length) {
      var all = cases().filter(function (k) { return refMatches(last.reference, k); });
      if (all.length <= 1) return { text: last.reference, src: 'last bill ' + last.number };
    }
    return { text: [c.cn, ctit(c)].filter(Boolean).join(' — '), src: 'Case Manager' };
  }

  /* ---------------- the Case Manager page (for fetching from the court) ---------------- */
  function casesFrame() { try { return window.parent && window.parent !== window ? window.parent.document.getElementById('fCases') : null; } catch (e) { return null; } }
  async function cm(fn) {
    var f = casesFrame(); if (!f) return null;
    if (!f.getAttribute('src')) f.setAttribute('src', 'cases.html');
    var t0 = Date.now();
    while (!(f.contentWindow && f.contentWindow[fn]) && Date.now() - t0 < 20000) await new Promise(function (r) { setTimeout(r, 400); });
    return f.contentWindow && f.contentWindow[fn] ? f.contentWindow : null;
  }

  /* ---------------- the panel ---------------- */
  var CSS = '#ic-card .ic-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#ic-card input[type=text]{flex:1;min-width:160px}' +
    '#ic-res .ic-hit{padding:7px 9px;border:1px solid #e1e5ec;border-radius:7px;margin-top:5px;cursor:pointer;font-size:12.5px;line-height:1.35;background:#fff}' +
    '#ic-res .ic-hit:hover,#ic-res .ic-hit.on{background:#f3f7fd;border-color:#9fb2d0}#ic-res .ic-hit small{color:#6b7686}' +
    '#ic-det{margin-top:8px;font-size:12.5px;line-height:1.45}#ic-det .ic-box{border:1px solid #dfe5ee;border-radius:8px;padding:9px 11px;background:#fafcff;margin-top:8px}' +
    '#ic-det .ic-g{display:grid;grid-template-columns:auto 1fr;gap:2px 10px}#ic-det .ic-g b.l{color:#6b7686;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.3px;padding-top:1px}' +
    '#ic-det label{display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-size:12.5px;text-transform:none;letter-spacing:0;font-weight:400;color:inherit}#ic-det label input{width:auto;margin-top:2px}' +
    '#ic-det .ic-warn{background:#fff8e6;border:1px solid #f0d48a;border-radius:6px;padding:6px 9px;margin-top:6px}' +
    '#ic-det table{width:100%;border-collapse:collapse;margin-top:4px}#ic-det td{padding:4px 4px;border-top:1px solid #edf0f4;vertical-align:top}' +
    '#ic-det td select{font:inherit;font-size:12px;padding:3px 4px;width:auto}#ic-det td.d{white-space:nowrap;font-weight:600}#ic-det td.t{color:#4b5563}' +
    '#ic-det tr.billed td{color:#9aa3ae}#ic-det .ic-ref{background:#fff;border:1px dashed #cfd6e0;border-radius:6px;padding:5px 8px;margin:2px 0 0 22px;white-space:pre-wrap}' +
    '#ic-card,#ic-det *{overflow-wrap:anywhere;min-width:0}';
  var PICK = null;

  function mount() {
    var first = $('#view-build .split > div > .card'); if (!first || $('#ic-card')) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var card = document.createElement('div'); card.className = 'card'; card.id = 'ic-card';
    card.innerHTML = '<h2>Find the case</h2>' +
      '<div class="ic-row"><input type="text" id="ic-q" placeholder="Case no. (e.g. 297/2026) or party name" autocomplete="off" spellcheck="false">' +
      '<button class="btn sm ghost" id="ic-clear" type="button" title="Clear">✕</button></div>' +
      '<div class="hint" style="margin-top:4px">Searches every case in the Case Manager — number, parties, our client or CNR.</div>' +
      '<div id="ic-res"></div><div id="ic-det"></div>';
    first.parentNode.insertBefore(card, first);
    var q = $('#ic-q');
    q.addEventListener('input', results);
    q.addEventListener('keydown', function (e) {
      e.stopPropagation();
      var hits = $$('#ic-res .ic-hit'), on = hits.findIndex(function (h) { return h.classList.contains('on'); });
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!hits.length) return;
        var n = e.key === 'ArrowDown' ? Math.min(hits.length - 1, on + 1) : Math.max(0, on - 1);
        hits.forEach(function (h, i) { h.classList.toggle('on', i === n); });
      } else if (e.key === 'Enter') {
        e.preventDefault(); var h = hits[on > -1 ? on : 0]; if (h) h.click();
      } else if (e.key === 'Escape') { $('#ic-res').innerHTML = ''; }
    });
    $('#ic-clear').onclick = function () { PICK = null; q.value = ''; $('#ic-res').innerHTML = ''; $('#ic-det').innerHTML = ''; q.focus(); };
  }

  function results() {
    var q = $('#ic-q').value.trim(), box = $('#ic-res');
    if (q.length < 2) { box.innerHTML = ''; return; }
    var list = search(q);
    if (!list.length) { box.innerHTML = '<div class="hint" style="margin-top:6px;color:#a15c00">No case in the Case Manager matches “' + esc(q) + '”. Try the number with its year, or one party\'s surname.</div>'; return; }
    box.innerHTML = list.map(function (c, i) {
      return '<div class="ic-hit" data-i="' + i + '"><b>' + esc(c.cn || '—') + '</b> — ' + esc(ctit(c)) +
        '<br><small>' + esc(c.court || '') + (c.cl ? ' · client: ' + esc(c.cl) : '') + (/disposed/i.test(c.st || '') ? ' · disposed' : (c.nd ? ' · next ' + dmy(c.nd) : '')) + '</small></div>';
    }).join('');
    $$('#ic-res .ic-hit').forEach(function (el) { el.onclick = function () { pick(list[+el.dataset.i]); }; });
  }

  function pick(c) {
    if (!c) return;
    PICK = c.id;
    $('#ic-res').innerHTML = '';
    $('#ic-q').value = (c.cn || '') + (ctit(c) ? ' — ' + ctit(c) : '');
    paint();
  }

  function paint(msg) {
    var det = $('#ic-det'), c = PICK && caseById(PICK);
    if (!det) return;
    if (!c) { det.innerHTML = ''; return; }
    var h = history(c), bt = billTo(c, h), rf = reference(c, h), cat = isCat(c), e = c.eco || {};
    var hs = hearings(c), un = hs.filter(function (x) { return !h.dates[x.d] && (!h.last || x.d > h.last); });
    var row = function (l, v) { return v ? '<b class="l">' + l + '</b><span>' + v + '</span>' : ''; };
    var lastB = h.bills[h.bills.length - 1];
    var neLeft = cat ? Math.max(0, 5 - h.ne) : 5;
    det.innerHTML =
      '<div class="ic-box"><div class="ic-g">' +
        row('Case', '<b>' + esc(c.cn || '') + '</b>') + row('Parties', esc(ctit(c))) + row('Court', esc(c.court || '')) +
        row('Our client', esc(c.cl || '')) + row('Status', esc(c.st || '')) +
        row('Next date', c.nd ? dmy(c.nd) + (c.ns ? ' — ' + esc(c.ns) : '') : '') +
        row('Court site', e.at ? 'read ' + dmy(String(e.at).slice(0, 10)) + (e.stage ? ' · ' + esc(e.stage) : '') : '<span style="color:#a15c00">never fetched</span>') +
        row('Earlier bills', h.bills.length ? h.bills.length + ' · last ' + esc(lastB.number) + ' of ' + dmy(lastB.date) + (h.last ? ' · charged up to ' + dmy(h.last) : '') : 'none — this is the first bill') +
        (cat ? row('Non-effective', h.ne + ' charged so far · ' + neLeft + ' of 5 left for this case') : '') +
      '</div>' +
      '<div class="ic-row" style="margin-top:8px"><button class="btn sm" id="ic-fetch" type="button">⟳ Fetch latest from the court</button></div>' +
      '<div id="ic-upd" style="margin-top:4px">' + (msg || '') + '</div></div>' +

      '<div class="ic-box"><div style="font-weight:600">Put into the invoice</div>' +
        '<label><input type="checkbox" id="ic-pr" checked> Reference <small style="color:#6b7686">(from ' + esc(rf.src) + ')</small></label>' +
        '<div class="ic-ref">' + esc(rf.text) + '</div>' +
        '<label><input type="checkbox" id="ic-pc"' + (bt.billTo || bt.clientId ? ' checked' : ' disabled') + '> Client / Bill to' +
          (bt.src ? ' <small style="color:#6b7686">(from ' + esc(bt.src) + ')</small>' : ' <small style="color:#a15c00">(none on record — pick the client below)</small>') + '</label>' +
        (bt.billTo ? '<div class="ic-ref">' + esc(bt.billTo) + '</div>' : '') +
        (hs.length ? '<div style="font-weight:600;margin-top:8px">Dates of hearing' + (un.length ? ' — ' + un.length + ' not yet billed' : ' — all already billed') + '</div>' +
          '<table>' + hs.slice().reverse().slice(0, 40).map(function (x) {
            var billed = h.dates[x.d] || (h.last && x.d <= h.last);
            return '<tr class="' + (billed ? 'billed' : '') + '"><td class="d">' + dmy(x.d) + '</td><td class="t">' + esc(x.t || '—') + '</td><td>' +
              (billed ? '<small>' + esc(h.dates[x.d] ? 'in ' + h.dates[x.d] : 'before last bill') + '</small>' :
                '<select data-d="' + x.d + '"><option value="ef"' + (guessKind(x.t) === 'ef' ? ' selected' : '') + '>Effective</option><option value="ne"' + (guessKind(x.t) === 'ne' ? ' selected' : '') + '>Non-effective</option><option value="">Leave out</option></select>') +
              '</td></tr>';
          }).join('') + '</table>' : '<div class="hint" style="margin-top:6px">No dates of hearing on record for this case.</div>') +
        '<div class="ic-row" style="margin-top:9px"><button class="btn sm primary" id="ic-go" type="button">Fill the invoice</button>' +
          (un.length ? '<span class="hint">unbilled dates are added as lines</span>' : '') + '</div>' +
      '</div>';
    $('#ic-fetch').onclick = function () { fetchNow(c); };
    $('#ic-go').onclick = function () { fill(c, h, bt, rf); };
  }

  async function fetchNow(c) {
    var box = $('#ic-upd'), w = await cm('cmUpdateCase');
    if (!w) { box.innerHTML = '<div class="ic-warn">Open Charpe Suite from its home page (not the billing page alone) to fetch from the court.</div>'; return; }
    var info = w.cmCaseInfo ? w.cmCaseInfo(c.id) : null;
    if (info && info.kind === 'none') { box.innerHTML = '<div class="ic-warn">' + esc(info.why || 'This case cannot be fetched yet.') + '</div>'; return; }
    $('#ic-fetch').disabled = true;
    try {
      await w.cmUpdateCase(c.id, box);
      var keep = box.innerHTML;
      setTimeout(function () { if (PICK === c.id) paint(keep); }, 1200);
    } catch (e) { var b = $('#ic-fetch'); if (b) b.disabled = false; }
  }

  /* one line per kind; dates in the note */
  function line(kind, dates, h, cat, c) {
    if (!dates.length) return null;
    var t = h.tpl[kind] || (kind === 'ne' ? catTpl(NE) : catTpl(EF, NE));
    var name = t ? t.name : (kind === 'ne' ? 'Non-effective hearing' : 'Effective hearing');
    var qty = dates.length, extra = '';
    if (kind === 'ne') {
      var cap = cat ? Math.max(0, 5 - h.ne) : 5;
      if (qty > cap) {
        extra = cat ? (cap ? ' — non-effective hearings in this case have crossed 5, so only ' + cap + ' more charged' : ' — 5 non-effective hearings already charged for this case, none charged here')
                    : ' — since more than 5, only charges for 5 sittings';
        qty = cap;
      }
    }
    return { name: name, hsn: (t && t.hsn) || '', rate: Number(t && t.rate) || 0, qty: qty,
      note: (kind === 'ne' ? 'Non-effective' : 'Effective') + ' on ' + dates.map(dmy).join(', ') + extra,
      clerkable: t ? t.clerkable !== false : true };
  }

  function fill(c, h, bt, rf) {
    var d = A.currentDraft(); if (!d) { toast('Open the invoice form first'); return; }
    var did = [];
    if ($('#ic-pr').checked) { d.reference = rf.text; did.push('reference'); }
    if ($('#ic-pc') && $('#ic-pc').checked && (bt.billTo || bt.clientId)) {
      if (bt.clientId && (db().clients || []).some(function (k) { return k.id === bt.clientId; })) d.clientId = bt.clientId;
      if (bt.billTo) d.billTo = bt.billTo;
      did.push('client');
    }
    var pick = { ef: [], ne: [] };
    $$('#ic-det select[data-d]').forEach(function (s) { if (s.value) pick[s.value].push(s.dataset.d); });
    var lines = ['ef', 'ne'].map(function (k) { return line(k, pick[k].sort(), h, isCat(c), c); }).filter(Boolean);
    if (lines.length) {
      d.items = (d.items || []).filter(function (it) { return (it.name && it.name.trim()) || Number(it.rate); });
      lines.forEach(function (l) { d.items.push(l); });
      did.push(lines.length + ' hearing line' + (lines.length > 1 ? 's' : ''));
    }
    if (!did.length) { toast('Tick what should go into the invoice'); return; }
    d.caseId = c.id;
    A.fillForm();
    var zero = lines.some(function (l) { return !l.rate; });
    toast('Filled: ' + did.join(', ') + (zero ? ' — put in the rate where it shows 0' : ' — check the rates and dates'));
  }

  window.CBcaseFind = { search: search, ctit: ctit, byId: caseById, billTo: function (c) { return billTo(c, history(c)); } };

  /* ---------------- from the Case Manager: an invoice for a case ---------------- */
  window.CharpeInvoiceCase = function (id) {
    mount(); A.go('build');
    var c = caseById(id); if (!c) { toast('That case is not in the Case Manager'); return; }
    pick(c);
    setTimeout(function () { var k = $('#ic-card'); if (k) k.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
