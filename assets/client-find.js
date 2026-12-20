/* Client finder (Dec 2026).
   Type a client's name (or any word of the address: "MSRTC", "Wardha", "Ordnance") and every addressee
   used before — in saved letters, saved bills and the client directory — comes up.
   · Letter page: use that addressee in the letter on screen, or start a new letter from any earlier
     letter written to that client (same body, today's date, a fresh number when saved).
   · Invoice page: use that client as Client / Bill to, or copy any earlier bill of that client. */
(function () {
  'use strict';
  var A = window.CBapp;
  if (!A) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = A.esc;
  function db() { return A.db; }
  function toast(m) { A.toast(m); }
  function dmy(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || ''); }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim(); }

  /* ---------------- addressees on record ---------------- */
  function letterAddr(l) {
    var d = document.createElement('div'); d.innerHTML = l.html || '';
    var ls = $$('.lt-addr', d).map(function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); })
      .filter(function (x) { return x && !/^to\s*[,:]?$/i.test(x); });
    if (!ls.length && l.text) {   /* older letters: the lines after "To," */
      var t = String(l.text).split('\n').map(function (x) { return x.trim(); }), i = t.findIndex(function (x) { return /^to\s*[,:]?$/i.test(x); });
      if (i > -1) for (var j = i + 1; j < t.length && t[j] && !/^(sub|ref|sir|respected|dear)/i.test(t[j]); j++) ls.push(t[j]);
    }
    return ls;
  }
  function lines(t) { return String(t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function keyOf(ls) { return norm(ls.join(' ')); }
  function subjOf(l) {
    var d = document.createElement('div'); d.innerHTML = l.html || '';
    var s = $('.lt-subj', d); var t = s ? s.textContent.replace(/^\s*(subject|ref\.?)\s*:\s*/i, '').trim() : '';
    if (!t) { var m = String(l.text || '').match(/(?:^|\n)\s*sub(?:ject)?\s*[:.\-]\s*([^\n]+)/i); t = m ? m[1].trim() : ''; }
    return t;
  }
  function index() {
    var G = {};
    function grp(ls, name) {
      var k = keyOf(ls); if (!k) return null;
      if (!G[k]) G[k] = { key: k, lines: ls, names: [], letters: [], bills: [], clientId: '' };
      if (name && G[k].names.indexOf(name) < 0) G[k].names.push(name);
      return G[k];
    }
    (db().clients || []).forEach(function (c) {
      var g = grp(lines(c.address || c.name), c.name); if (g) g.clientId = c.id;
    });
    var cn = {}; (db().clients || []).forEach(function (c) { cn[c.id] = c.name; });
    var inv = window.CBvisInv ? window.CBvisInv(db().invoices || []) : (db().invoices || []);
    inv.forEach(function (v) {
      var g = grp(lines(v.billTo), cn[v.clientId]); if (!g) return;
      g.bills.push(v); if (v.clientId && !g.clientId && cn[v.clientId]) g.clientId = v.clientId;
    });
    var lets = window.CBvisLet ? window.CBvisLet(db().letters || []) : (db().letters || []);
    lets.forEach(function (l) { var g = grp(letterAddr(l)); if (g) g.letters.push(l); });
    return Object.keys(G).map(function (k) {
      var g = G[k];
      g.letters.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      g.bills.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      g.last = [(g.letters[0] || {}).date || '', (g.bills[0] || {}).date || ''].sort().pop();
      return g;
    });
  }
  function search(q, want) {
    var w = norm(q).split(' ').filter(function (x) { return x.length > 1 && !/^(the|of|and|to)$/.test(x); });
    if (!w.length) return [];
    return index().filter(function (g) {
      if (want === 'letters' ? !(g.letters.length || g.bills.length || g.clientId) : !(g.bills.length || g.clientId || g.letters.length)) return false;
      var hay = g.key + ' ' + norm(g.names.join(' '));
      return w.every(function (x) { return hay.indexOf(x) >= 0; });
    }).sort(function (a, b) {
      var ua = want === 'letters' ? a.letters.length : a.bills.length, ub = want === 'letters' ? b.letters.length : b.bills.length;
      return (ub > 0) - (ua > 0) || String(b.last || '').localeCompare(String(a.last || '')) || ub - ua;
    }).slice(0, 10);
  }

  /* ---------------- styles ---------------- */
  var CSS = '.cf-card .cf-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.cf-card input[type=text]{flex:1;min-width:150px}' +
    '.cf-card .cf-hit{padding:7px 9px;border:1px solid #e1e5ec;border-radius:7px;margin-top:5px;cursor:pointer;font-size:12.5px;line-height:1.35;background:#fff}' +
    '.cf-card .cf-hit:hover,.cf-card .cf-hit.on{background:#f3f7fd;border-color:#9fb2d0}.cf-card .cf-hit small{color:#6b7686}' +
    '.cf-card .cf-box{border:1px solid #dfe5ee;border-radius:8px;padding:9px 11px;background:#fafcff;margin-top:8px;font-size:12.5px;line-height:1.45}' +
    '.cf-card .cf-addr{white-space:pre-wrap;background:#fff;border:1px dashed #cfd6e0;border-radius:6px;padding:5px 8px;margin:4px 0}' +
    '.cf-card table{width:100%;border-collapse:collapse;margin-top:6px}.cf-card td{padding:5px 4px;border-top:1px solid #edf0f4;vertical-align:top;font-size:12.5px}' +
    '.cf-card td.n{white-space:nowrap;font-weight:600}.cf-card td.a{white-space:nowrap;text-align:right}.cf-card td small{color:#6b7686}' +
    '.cf-card,.cf-card *{overflow-wrap:anywhere;min-width:0}';
  function style() { if ($('#cf-css')) return; var st = document.createElement('style'); st.id = 'cf-css'; st.textContent = CSS; document.head.appendChild(st); }

  /* ---------------- one card, used on both pages ---------------- */
  function card(id, title, hint, want, place, detail) {
    if ($('#' + id)) return;
    style();
    var k = document.createElement('div'); k.className = 'card cf-card'; k.id = id;
    k.innerHTML = '<h2>' + title + '</h2><div class="cf-row"><input type="text" placeholder="Client name or a word of the address" autocomplete="off" spellcheck="false">' +
      '<button class="btn sm ghost" type="button" data-x title="Clear">✕</button></div><div class="hint" style="margin-top:4px">' + hint + '</div>' +
      '<div data-res></div><div data-det></div>';
    place(k);
    var q = $('input', k), res = $('[data-res]', k), det = $('[data-det]', k), list = [];
    function show() {
      var t = q.value.trim(); det.innerHTML = '';
      if (t.length < 2) { res.innerHTML = ''; return; }
      list = search(t, want);
      if (!list.length) { res.innerHTML = '<div class="hint" style="margin-top:6px;color:#a15c00">No earlier client matches “' + esc(t) + '”.</div>'; return; }
      res.innerHTML = list.map(function (g, i) {
        var bits = [];
        if (g.letters.length) bits.push(g.letters.length + ' letter' + (g.letters.length > 1 ? 's' : ''));
        if (g.bills.length) bits.push(g.bills.length + ' bill' + (g.bills.length > 1 ? 's' : ''));
        if (g.clientId) bits.push('in client list');
        return '<div class="cf-hit" data-i="' + i + '"><b>' + esc(g.lines[0]) + '</b>' + (g.lines.length > 1 ? ', ' + esc(g.lines.slice(1).join(', ')) : '') +
          '<br><small>' + bits.join(' · ') + (g.last ? ' · last ' + dmy(g.last) : '') + '</small></div>';
      }).join('');
      $$('.cf-hit', res).forEach(function (el) { el.onclick = function () { res.innerHTML = ''; q.value = list[+el.dataset.i].lines[0]; detail(list[+el.dataset.i], det); }; });
    }
    q.addEventListener('input', show);
    q.addEventListener('keydown', function (e) {
      e.stopPropagation();
      var hits = $$('.cf-hit', res), on = hits.findIndex(function (h) { return h.classList.contains('on'); });
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!hits.length) return;
        var n = e.key === 'ArrowDown' ? Math.min(hits.length - 1, on + 1) : Math.max(0, on - 1);
        hits.forEach(function (h, i) { h.classList.toggle('on', i === n); });
      } else if (e.key === 'Enter') { e.preventDefault(); var h = hits[on > -1 ? on : 0]; if (h) h.click(); }
      else if (e.key === 'Escape') res.innerHTML = '';
    });
    $('[data-x]', k).onclick = function () { q.value = ''; res.innerHTML = ''; det.innerHTML = ''; q.focus(); };
  }

  /* ---------------- Letter page ---------------- */
  function ensureLetter(then) {
    var l = window.CBL && window.CBL.current && window.CBL.current();
    if (l) { then(); return; }
    var b = $('#m5-new-gen'); if (b) b.click();
    setTimeout(function () { if (window.CBL.current()) then(); }, 150);
  }
  function letterDetail(g, det) {
    var ls = g.letters.slice(0, 12);
    det.innerHTML = '<div class="cf-box"><div class="cf-addr">' + esc(g.lines.join('\n')) + '</div>' +
      '<div class="cf-row"><button class="btn sm primary" type="button" data-use>Use this addressee</button></div>' +
      (ls.length ? '<div style="font-weight:600;margin-top:10px">Earlier letters to this client</div><table>' + ls.map(function (l, i) {
        return '<tr><td class="n">' + (l.status === 'draft' ? 'Draft ' + esc(l.draftNo || '') : 'No. ' + esc(l.no || '')) + '<br><small>' + dmy(l.date) + '</small></td>' +
          '<td>' + esc((subjOf(l) || '(no subject)').slice(0, 140)) + (l.invoiceNo ? '<br><small>bill ' + esc(l.invoiceNo) + '</small>' : '') + '</td>' +
          '<td class="a"><button class="btn sm" type="button" data-from="' + i + '" title="A new letter with this letter\'s text, today\'s date and a new number">New from this</button></td></tr>';
      }).join('') + '</table>' + (g.letters.length > 12 ? '<div class="hint">Showing the latest 12 of ' + g.letters.length + '.</div>' : '')
        : '<div class="hint" style="margin-top:8px">No saved letter to this client yet' + (g.bills.length ? ' — the address comes from its bills' : '') + '.</div>') + '</div>';
    $('[data-use]', det).onclick = function () {
      ensureLetter(function () {
        if (!window.CBL.applyCase) { toast('Reload the page once to use this'); return; }
        window.CBL.applyCase({ addr: g.lines }); toast('Addressee put into the letter');
      });
    };
    $$('[data-from]', det).forEach(function (b) {
      b.onclick = function () {
        if (!window.CBL || !window.CBL.startFrom) { toast('Reload the page once to use this'); return; }
        window.CBL.startFrom(ls[+b.dataset.from]);
      };
    });
  }

  /* ---------------- Invoice page ---------------- */
  function invoiceDetail(g, det) {
    var bs = g.bills.slice(0, 12);
    det.innerHTML = '<div class="cf-box"><div class="cf-addr">' + esc(g.lines.join('\n')) + '</div>' +
      '<div class="cf-row"><button class="btn sm primary" type="button" data-use>Use as Client / Bill to</button></div>' +
      (bs.length ? '<div style="font-weight:600;margin-top:10px">Earlier bills to this client</div><table>' + bs.map(function (v, i) {
        var tot = ''; try { tot = A.money(A.totalOf(v)); } catch (e) {}
        return '<tr><td class="n">' + esc(v.number || '') + '<br><small>' + dmy(v.date) + '</small></td>' +
          '<td>' + esc(String(v.reference || '').slice(0, 140)) + (tot ? '<br><small>₹ ' + esc(tot) + '</small>' : '') + '</td>' +
          '<td class="a"><button class="btn sm" type="button" data-copy="' + i + '" title="Fill the form from this bill; it saves as a new bill with the next number">Copy this bill</button>' +
          (window.CBsimilar ? ' <button class="btn sm" type="button" data-sim="' + i + '" title="A bill like this one — change only the case, parties and dates">Similar</button>' : '') + '</td></tr>';
      }).join('') + '</table>' + (g.bills.length > 12 ? '<div class="hint">Showing the latest 12 of ' + g.bills.length + '.</div>' : '')
        : '<div class="hint" style="margin-top:8px">No saved bill to this client yet.</div>') + '</div>';
    $('[data-use]', det).onclick = function () {
      var d = A.currentDraft(); if (!d) { toast('Open the invoice form first'); return; }
      if (g.clientId && (db().clients || []).some(function (c) { return c.id === g.clientId; })) d.clientId = g.clientId;
      d.billTo = g.lines.join('\n');
      A.fillForm(); toast('Client put into the invoice');
    };
    $$('[data-sim]', det).forEach(function (b) { b.onclick = function () { window.CBsimilar(bs[+b.dataset.sim]); }; });
    $$('[data-copy]', det).forEach(function (b) {
      b.onclick = function () {
        if (!window.CBcopyInvoice) { toast('Reload the page once to use this'); return; }
        window.CBcopyInvoice(bs[+b.dataset.copy]);
      };
    });
  }

  function mount() {
    card('cf-let', 'Client from earlier letters', 'Finds every addressee used before — letters, bills and the client list.', 'letters', function (k) {
      var side = $('#view-letter .m5-side'); if (!side) return;
      var first = side.querySelector('.card:not(#lc-card)') || side.firstChild;
      side.insertBefore(k, first ? first.nextSibling : null);
    }, letterDetail);
    card('cf-inv', 'Find by client', 'Type the client — use its Bill to, or copy one of its earlier bills.', 'bills', function (k) {
      var ic = $('#ic-card'), first = $('#view-build .split > div > .card:not(#ic-card)');
      if (ic) ic.parentNode.insertBefore(k, ic.nextSibling);
      else if (first) first.parentNode.insertBefore(k, first);
    }, invoiceDetail);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else setTimeout(mount, 0);
})();
