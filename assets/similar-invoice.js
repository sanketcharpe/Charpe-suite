/* Similar invoice (Dec 2026).
   Pick an earlier bill as the pattern. Its case number, parties, Bill to and every date in it are listed,
   each with a box for the new value (or pick the new case and its number, parties and Bill to fill in).
   Only what you change is substituted — wherever it appears: Reference, Bill to, particulars and notes.
   Items, rates, clerkage and layout stay as in the pattern. The bill saves under the next number. */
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
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim(); }

  /* ---------------- what can be substituted ---------------- */
  var CN_RX = /([A-Za-z][A-Za-z.() ]{0,40}?\s*(?:No\.?\s*)?)?(\d{1,6}\s*(?:\/|of|-)\s*(?:19|20)\d{2})/i;
  function parts(v) {
    var ref = String(v.reference || ''), out = { cn: '', parties: '', dates: [] };
    var m = ref.match(CN_RX);
    if (m) out.cn = ((m[1] || '') + m[2]).replace(/^[\s,;:—-]+/, '').trim();
    var after = m ? ref.slice(ref.indexOf(m[0]) + m[0].length) : ref;
    var pm = after.match(/^\s*[—–:,-]?\s*(.+?\s+(?:v\/s\.?|vs\.?|v\.|versus)\s+[^\n(]+?)\s*(?:[,(]|$)/i) || ref.match(/([^—–\n]+?\s+(?:v\/s\.?|vs\.?|v\.|versus)\s+[^\n(]+?)\s*(?:[,(]|$)/i);
    if (pm) out.parties = pm[1].trim();
    var seen = {};
    var txt = [ref].concat((v.items || []).map(function (it) { return (it.name || '') + ' ' + (it.note || ''); })).join('\n');
    txt.replace(/revised\s+rate\s+(?:from|w\.?e\.?f\.?)\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}/gi, ' ')
      .replace(/\b(\d{1,2})([\/.-])(\d{1,2})\2((?:19|20)\d{2})\b/g, function (x) { if (!seen[x]) { seen[x] = 1; out.dates.push(x); } return x; });
    return out;
  }
  function swap(text, pairs) {
    var t = String(text || '');
    pairs.forEach(function (p) { if (p.from && p.to !== null && p.to !== p.from) t = t.split(p.from).join(p.to); });
    return t;
  }
  function toDMY(s) {   /* accept 5/1/2027, 05-01-2027 or a date picker value */
    s = String(s || '').trim(); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return m[3] + '/' + m[2] + '/' + m[1];
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/); if (!m) return s;
    var y = m[3].length === 2 ? '20' + m[3] : m[3]; return ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) + '/' + y;
  }

  /* ---------------- the dialog ---------------- */
  var CSS = '.si-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:flex-start;justify-content:center;z-index:9500;padding:24px 12px;overflow:auto}' +
    '.si-box{background:#fff;border-radius:14px;max-width:760px;width:100%;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.3);font-size:13px}' +
    '.si-box h3{margin:0 0 4px;font-size:17px}.si-box .hint{margin-bottom:8px}.si-box input[type=text],.si-box textarea{width:100%;box-sizing:border-box;font:inherit;padding:6px 8px;border:1px solid #c9d0da;border-radius:7px}' +
    '.si-tbl{width:100%;border-collapse:collapse;margin-top:6px}.si-tbl th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.3px;color:#6b7686;padding:6px 4px;border-bottom:1px solid #e3e7ee}' +
    '.si-tbl td{padding:6px 4px;border-bottom:1px solid #f0f2f5;vertical-align:top}.si-tbl td.k{white-space:nowrap;font-weight:600;color:#374151;width:110px}.si-tbl td.o{width:38%;color:#4b5563;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.si-hit{padding:6px 9px;border:1px solid #e1e5ec;border-radius:7px;margin-top:4px;cursor:pointer;line-height:1.35}.si-hit:hover{background:#f3f7fd;border-color:#9fb2d0}.si-hit small{color:#6b7686}' +
    '.si-bt{display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}.si-sec{font-weight:600;margin-top:14px}';
  function style() { if ($('#si-css')) return; var st = document.createElement('style'); st.id = 'si-css'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(html) {
    style();
    var o = document.createElement('div'); o.className = 'si-ov'; o.innerHTML = '<div class="si-box">' + html + '</div>';
    o.addEventListener('mousedown', function (e) { if (e.target === o) o.remove(); });
    o.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') o.remove(); });
    document.body.appendChild(o); return o;
  }

  /* step 1 — which earlier bill is the pattern */
  function choose() {
    var all = (window.CBvisInv ? window.CBvisInv(db().invoices || []) : (db().invoices || [])).slice()
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    /* the bill on screen, and the latest few, come first */
    var top = [], cur = A.currentDraft(), eid = A.editingId && A.editingId();
    if (eid) { var ev = all.find(function (v) { return v.id === eid; }); if (ev) top.push({ v: ev, tag: 'Open on screen' }); }
    else if (cur && A.draftHasContent(cur)) top.push({ v: clone(cur), tag: 'On screen (not saved)' });
    all.filter(function (v) { return !top.length || v.id !== top[0].v.id; }).slice(0, 3).forEach(function (v) { top.push({ v: v, tag: 'Recent' }); });
    var card = function (x, i) {
      return '<div class="si-hit" data-t="' + i + '"><small style="font-weight:700;color:#1d4ed8;text-transform:uppercase;letter-spacing:.3px">' + esc(x.tag) + '</small><br>' +
        '<b>' + esc(x.v.number || '') + '</b> · ' + dmy(x.v.date) + ' — ' + esc(String(x.v.reference || '(no reference)').slice(0, 120)) +
        '<br><small>' + esc(String(x.v.billTo || '').replace(/\n/g, ', ').slice(0, 110)) + '</small></div>';
    };
    var o = overlay('<h3>Similar invoice — pick the bill to follow</h3>' +
      (top.length ? '<div data-top>' + top.map(card).join('') + '</div><div class="si-sec">Or search all bills</div>' : '') +
      '<div class="hint">Search by bill number, case number, party or client.</div>' +
      '<input type="text" data-q placeholder="e.g. INV-150, 106/2026, Kshirsagar, MSRTC Wardha" autocomplete="off"><div data-l style="max-height:55vh;overflow:auto;margin-top:6px"></div>' +
      '<div class="si-bt"><button class="btn" data-x>Cancel</button></div>');
    var q = $('[data-q]', o), l = $('[data-l]', o);
    function show() {
      var w = norm(q.value).split(' ').filter(Boolean);
      if (!w.length && top.length) { l.innerHTML = ''; return; }
      var list = all.filter(function (v) { var h = norm([v.number, v.reference, v.billTo].join(' ')); return w.every(function (x) { return h.indexOf(x) >= 0; }); }).slice(0, 25);
      l.innerHTML = list.length ? list.map(function (v, i) {
        return '<div class="si-hit" data-i="' + i + '"><b>' + esc(v.number || '') + '</b> · ' + dmy(v.date) + ' — ' + esc(String(v.reference || '').slice(0, 120)) +
          '<br><small>' + esc(String(v.billTo || '').replace(/\n/g, ', ').slice(0, 110)) + '</small></div>';
      }).join('') : '<div class="hint">No saved bill matches.</div>';
      $$('.si-hit', l).forEach(function (el) { el.onclick = function () { o.remove(); open(list[+el.dataset.i]); }; });
    }
    q.addEventListener('input', show); $('[data-x]', o).onclick = function () { o.remove(); };
    $$('[data-top] .si-hit', o).forEach(function (el) { el.onclick = function () { o.remove(); open(top[+el.dataset.t].v); }; });
    show(); setTimeout(function () { q.focus(); }, 30);
  }

  /* step 2 — what changes */
  function open(v) {
    if (!v) return;
    var p = parts(v), cf = window.CBcaseFind;
    var rows = [];
    if (p.cn) rows.push({ k: 'Case no.', id: 'cn', from: p.cn });
    if (p.parties) rows.push({ k: 'Parties', id: 'pt', from: p.parties });
    rows.push({ k: 'Bill to', id: 'bt', from: v.billTo || '', area: true });
    p.dates.forEach(function (d, i) { rows.push({ k: i ? '' : 'Dates', id: 'd' + i, from: d, date: true }); });
    var o = overlay('<h3>Similar invoice from ' + esc(v.number || '') + '</h3>' +
      '<div class="hint">Fill only what differs — leave a box empty to keep it as it is. Each change is made wherever it appears in the bill.</div>' +
      (cf ? '<div class="si-sec">New case <span style="font-weight:400;color:#6b7686">(optional — fills case no., parties and Bill to)</span></div>' +
        '<input type="text" data-cq placeholder="Case no. or party name" autocomplete="off"><div data-cr></div>' : '') +
      '<table class="si-tbl"><thead><tr><th></th><th>In ' + esc(v.number || 'the pattern') + '</th><th>New</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td class="k">' + esc(r.k) + '</td><td class="o">' + esc(r.from || '—') + '</td><td>' +
          (r.area ? '<textarea rows="3" data-r="' + r.id + '"></textarea>' : '<input type="text" data-r="' + r.id + '"' + (r.date ? ' placeholder="dd/mm/yyyy"' : '') + '>') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="si-sec">Reference <span style="font-weight:400;color:#6b7686">(as it will print — edit if needed)</span></div><textarea rows="2" data-ref></textarea>' +
      '<div class="si-bt"><button class="btn" data-x>Cancel</button><button class="btn primary" data-go>Make the invoice</button></div>');
    var ref = $('[data-ref]', o), refTouched = false;
    function val(id) { var el = $('[data-r="' + id + '"]', o); return el ? el.value.trim() : ''; }
    function pairs() {
      var ps = [];
      rows.forEach(function (r) {
        if (r.id === 'bt') return;
        var to = val(r.id); if (!to) return;
        ps.push({ from: r.from, to: r.date ? toDMY(to) : to });
        if (r.id === 'cn') {   /* the bare number too, for "ULP 106/2026" inside the particulars */
          var NB = /(\d{1,6})\s*(?:\/|of|-)\s*((?:19|20)\d{2})/i, a = r.from.match(NB), b = to.match(NB);
          if (a && b && a[0] !== r.from) {
            ps.push({ from: a[1] + '/' + a[2], to: b[1] + '/' + b[2] });
            if (a[0] !== a[1] + '/' + a[2]) ps.push({ from: a[0], to: b[1] + '/' + b[2] });
          }
        }
      });
      return ps.sort(function (a, b) { return b.from.length - a.from.length; });   /* longest first */
    }
    function refresh() { if (!refTouched) ref.value = swap(v.reference, pairs()); }
    $$('[data-r]', o).forEach(function (el) { el.addEventListener('input', refresh); });
    ref.addEventListener('input', function () { refTouched = true; });
    refresh();

    if (cf) {
      var cq = $('[data-cq]', o), cr = $('[data-cr]', o);
      cq.addEventListener('input', function () {
        var list = cf.search(cq.value);
        cr.innerHTML = list.slice(0, 6).map(function (c, i) {
          return '<div class="si-hit" data-i="' + i + '"><b>' + esc(c.cn || '') + '</b> — ' + esc(cf.ctit(c)) + '<br><small>' + esc(c.court || '') + '</small></div>';
        }).join('');
        $$('.si-hit', cr).forEach(function (el) {
          el.onclick = function () {
            var c = list[+el.dataset.i]; cr.innerHTML = ''; cq.value = (c.cn || '') + ' — ' + cf.ctit(c);
            var set = function (id, x) { var e = $('[data-r="' + id + '"]', o); if (e && x) e.value = x; };
            set('cn', c.cn); set('pt', cf.ctit(c));
            var b = cf.billTo(c); if (b && b.billTo && norm(b.billTo) !== norm(v.billTo)) { set('bt', b.billTo); o._clientId = b.clientId; }
            refTouched = false; refresh();
          };
        });
      });
    }
    $('[data-x]', o).onclick = function () { o.remove(); };
    $('[data-go]', o).onclick = function () {
      var ps = pairs(), d = clone(v), s = db().settings, nb = val('bt');
      d.id = null; ['legacy', 'sample', 'mod', '_srv', '_dev', 'paid', 'payments', 'receipts', 'savedAt'].forEach(function (k) { delete d[k]; });
      d.number = A.nextNumber ? A.nextNumber() : s.prefix + s.next; d.date = A.todayISO(); d.due = A.todayISO(); d.status = 'unpaid'; d.isDraft = true;
      d.reference = ref.value.trim();
      if (nb) {
        d.billTo = nb;
        var hit = o._clientId || ((db().clients || []).find(function (c) { return norm(c.address) === norm(nb) || norm(c.name) === norm(nb); }) || {}).id || '';
        d.clientId = hit;
      }
      d.items = (d.items || []).map(function (it) { it = clone(it); it.name = swap(it.name, ps); it.note = swap(it.note, ps); return it; });
      d.carriedFrom = v.number; d.touched = false;
      var cur = A.currentDraft();
      var busy = cur && !A.editingId() && cur.touched !== false && A.draftHasContent(cur);
      if (busy && !confirm('The bill on screen has not been saved. Replace it?')) return;
      o.remove();
      A.setDraft(d, null); A.go('build');
      toast('Similar invoice made from ' + v.number + ' — check the amounts, then Save invoice as ' + d.number);
    };
    setTimeout(function () { var f = $('[data-cq]', o) || $('[data-r]', o); if (f) f.focus(); }, 30);
  }
  window.CBsimilar = function (v) { if (v) open(v); else choose(); };

  /* the button on the Invoice page */
  function mount() {
    var row = $('#m5-startrow'); if (!row || $('#si-btn')) return;
    var b = document.createElement('button'); b.className = 'btn sm'; b.id = 'si-btn'; b.type = 'button';
    b.title = 'A new bill like an earlier one — change only the case, parties, Bill to and dates';
    b.textContent = 'Similar invoice…';
    b.onclick = function () { choose(); };
    var cp = $('#m5-copyprev', row); row.insertBefore(b, cp ? cp.nextSibling : row.firstChild);
    var bar = $('#m5-lastbar'), le = bar && bar.querySelector('[data-a="edit"]');
    if (bar && !$('#si-last')) {
      var s2 = document.createElement('button'); s2.className = 'btn sm'; s2.id = 'si-last'; s2.type = 'button'; s2.textContent = 'Similar bill';
      s2.title = 'Another bill like the one just saved'; s2.onclick = function () { var v = A.lastSaved(); if (v) open((db().invoices || []).find(function (x) { return x.id === v.id; }) || v); };
      bar.insertBefore(s2, le || null);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
