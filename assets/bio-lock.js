/* Face ID / fingerprint sign-in (Dec 2026).
   Works on the Case Manager sign-in and on the separate Billing sign-in.
   After a normal sign-in with username and password, the device offers
   "Use Face ID / fingerprint next time". From then on the sign-in screen
   shows a button that asks for the face or finger and signs in.

   How: the device's own lock (Face ID / Touch ID on iPad and iPhone, Windows
   Hello on a PC, fingerprint in Chrome on Android) is used through the
   browser's passkey system (WebAuthn). The username and password are kept on
   this device only, encrypted with a key the browser will not hand out, and
   used only after the face or finger has been accepted. Nothing goes to Drive
   or GitHub. Change a password and the device simply asks for it once more.

   Each page says where its sign-in form is:
     CharpeBio({ scope, form, user, pass, ok: fn → signed in?, submit: fn }) */
(function () {
  'use strict';
  var NS = 'cs_bio_';
  var DBN = 'charpe-bio', ST = 'keys';

  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; }
  function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function get(k) { try { return JSON.parse(localStorage.getItem(NS + k) || 'null'); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(NS + k); else localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {} }

  /* the encryption key: made once per device, kept in IndexedDB, cannot be read out */
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(ST); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  async function key(make) {
    var db = await idb();
    var k = await new Promise(function (res) { var t = db.transaction(ST).objectStore(ST).get('k'); t.onsuccess = function () { res(t.result || null); }; t.onerror = function () { res(null); }; });
    if (k || !make) return k;
    k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await new Promise(function (res, rej) { var t = db.transaction(ST, 'readwrite'); t.objectStore(ST).put(k, 'k'); t.oncomplete = res; t.onerror = function () { rej(t.error); }; });
    return k;
  }
  async function seal(obj) {
    var k = await key(true), iv = rnd(12);
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function open(box) {
    var k = await key(false); if (!k) throw new Error('no key');
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(unb64(box.iv)) }, k, unb64(box.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  /* is there a face / finger reader the browser can use here? */
  var availP = null;
  function available() {
    if (availP) return availP;
    availP = (async function () {
      try {
        if (!window.PublicKeyCredential || !window.isSecureContext || !crypto.subtle || !window.indexedDB) return false;
        return !!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      } catch (e) { return false; }
    })();
    return availP;
  }
  function label() {
    var ua = navigator.userAgent || '';
    if (/iPad|iPhone|Macintosh/.test(ua) && 'ontouchend' in document) return 'Face ID / Touch ID';
    if (/Windows/.test(ua)) return 'Windows Hello';
    if (/Android/.test(ua)) return 'fingerprint';
    if (/Macintosh/.test(ua)) return 'Touch ID';
    return 'Face ID / fingerprint';
  }

  /* one passkey per device serves both sign-ins */
  async function makeCred(user) {
    var c = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Charpe Suite' },
      user: { id: rnd(16), name: user || 'charpe', displayName: (user || 'Charpe') + ' — Charpe Suite' },
      challenge: rnd(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none'
    } });
    var id = b64(c.rawId);
    set('cred', { id: id, at: Date.now() });
    return id;
  }
  async function verify() {
    var cr = get('cred'); if (!cr) throw new Error('not set up');
    var a = await navigator.credentials.get({ publicKey: {
      challenge: rnd(32), timeout: 60000, userVerification: 'required',
      allowCredentials: [{ type: 'public-key', id: unb64(cr.id), transports: ['internal', 'hybrid'] }]
    } });
    if (!a || !a.response || !(new Uint8Array(a.response.authenticatorData)[32] & 4)) throw new Error('not verified');
    return true;
  }

  var CSS = '.bio-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:11px;margin:4px 0 12px;font:inherit;font-weight:700;font-size:14px;border-radius:7px;border:1.5px solid #1a2744;background:#fff;color:#1a2744;cursor:pointer}' +
    '.bio-btn:active{transform:scale(.99)}.bio-btn svg{width:20px;height:20px}.bio-sub{display:flex;justify-content:space-between;font-size:11px;color:#888;margin:-8px 0 10px}.bio-sub a{color:#888;cursor:pointer;text-decoration:underline}' +
    '.bio-msg{font-size:12px;color:#b3261e;margin:-4px 0 10px;text-align:center}' +
    '.bio-offer{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;background:#1a2744;color:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:min(94vw,520px);font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}' +
    '.bio-offer b{font-weight:700}.bio-offer button{font:inherit;font-weight:700;border:0;border-radius:7px;padding:8px 12px;cursor:pointer}.bio-offer .y{background:#b8932a;color:#1a2744}.bio-offer .n{background:transparent;color:#cfd6e4}';
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9v4h-1M9.5 15.5c1.4 1.2 3.6 1.2 5 0"/></svg>';

  window.CharpeBio = function (cfg) {
    var $ = function (s) { return document.querySelector(s); };
    var form = null;
    if (!document.getElementById('bio-css')) { var st = document.createElement('style'); st.id = 'bio-css'; st.textContent = CSS; document.head.appendChild(st); }
    var typed = null, viaBio = false;

    function enrolled() { return !!(get('cred') && get(cfg.scope)); }
    function forget(msg) { set(cfg.scope, null); paint(msg); }

    /* the button on the sign-in screen */
    function paint(msg) {
      var w = document.getElementById('bio-w-' + cfg.scope);
      if (w) w.remove();
      available().then(function (ok) {
        if (!ok || !enrolled()) { if (msg) note(msg); return; }
        var u = (get(cfg.scope) || {}).u || '';
        w = document.createElement('div'); w.id = 'bio-w-' + cfg.scope;
        w.innerHTML = '<button type="button" class="bio-btn">' + ICON + 'Sign in with ' + label() + '</button>' +
          '<div class="bio-sub"><span>' + (u ? 'as ' + u.replace(/[<&]/g, '') : '') + '</span><a>turn off on this device</a></div>' + (msg ? '<div class="bio-msg">' + msg + '</div>' : '');
        form.insertBefore(w, form.firstChild);
        w.querySelector('.bio-btn').onclick = go;
        w.querySelector('a').onclick = function () { if (confirm('Stop using ' + label() + ' to sign in here on this device? You can turn it on again after the next sign-in.')) { forget(); offerOff(false); } };
      });
    }
    function note(msg) {
      var n = document.createElement('div'); n.className = 'bio-msg'; n.id = 'bio-w-' + cfg.scope; n.textContent = msg;
      form.insertBefore(n, form.firstChild);
    }

    async function go() {
      var btn = document.querySelector('#bio-w-' + cfg.scope + ' .bio-btn');
      try {
        if (btn) btn.disabled = true;
        await verify();
        var c = await open(get(cfg.scope));
        var u = $(cfg.user), p = $(cfg.pass);
        if (u) u.value = c.u; if (p) p.value = c.p;
        viaBio = true;
        cfg.submit();
        var t0 = Date.now();
        (function check() {
          if (cfg.ok()) { viaBio = false; return; }
          if (Date.now() - t0 < 4000) { setTimeout(check, 150); return; }
          viaBio = false;
          if (p) p.value = '';
          forget('The password has changed — sign in with it once, then turn ' + label() + ' on again.');
        })();
      } catch (e) {
        if (btn) btn.disabled = false;
        var m = String(e && (e.name || e.message) || '');
        if (/NotAllowed|Abort/i.test(m)) return;           /* cancelled */
        if (/no key|not set up|OperationError|InvalidState/i.test(m)) { forget(label() + ' sign-in was reset on this device — sign in with the password and turn it on again.'); return; }
        alert(label() + ' did not work here: ' + m);
      }
    }

    /* after a sign-in with the password: offer to remember it on this device */
    var offerEl = null;
    function offerOff(show) { if (offerEl) { offerEl.remove(); offerEl = null; } return show; }
    function offer() {
      if (!typed || !typed.p || viaBio) return;
      var saved = get(cfg.scope);
      if (saved && get('cred')) {         /* already on: keep the stored password current */
        seal(typed).then(function (box) { box.u = typed.u; set(cfg.scope, box); }).catch(function () {});
        return;
      }
      if (get('no_' + cfg.scope)) return;
      available().then(function (ok) {
        if (!ok) return;
        var t = typed;
        offerOff();
        offerEl = document.createElement('div'); offerEl.className = 'bio-offer';
        offerEl.innerHTML = '<span>Use <b>' + label() + '</b> to sign in to ' + (cfg.scope === 'billing' ? 'Billing' : 'Charpe Suite') + ' next time on this device?</span><button class="y" type="button">Turn on</button><button class="n" type="button">Not now</button><button class="n" type="button" data-never="1">Never</button>';
        document.body.appendChild(offerEl);
        var y = offerEl.querySelector('.y');
        y.onclick = async function () {
          y.disabled = true;
          try {
            if (!get('cred')) await makeCred(t.u);
            else await verify();
            var box = await seal(t); box.u = t.u; set(cfg.scope, box);
            offerOff();
            if (cfg.toast) cfg.toast(label() + ' is on for this device'); else alert(label() + ' is on for this device.');
          } catch (e) {
            y.disabled = false;
            var m = String(e && (e.name || e.message) || '');
            if (!/NotAllowed|Abort/i.test(m)) alert('Could not turn on ' + label() + ': ' + m);
          }
        };
        offerEl.querySelectorAll('.n').forEach(function (b) { b.onclick = function () { if (b.dataset.never) set('no_' + cfg.scope, 1); offerOff(); }; });
        setTimeout(function () { offerOff(); }, 30000);
      });
    }

    /* watch the form: remember what was typed for a moment, then see whether the sign-in went through */
    function onSubmit() {
      var u = $(cfg.user), p = $(cfg.pass);
      typed = { u: u ? u.value.trim() : '', p: p ? p.value : '' };
      var t0 = Date.now();
      (function wait() {
        if (cfg.ok()) { offer(); setTimeout(function () { typed = null; }, 30500); return; }
        if (Date.now() - t0 < 4000) setTimeout(wait, 150); else typed = null;
      })();
    }

    /* the sign-in form can be drawn late or redrawn (first-time setup): follow it */
    function bind() {
      var f = $(cfg.form);
      if (f && f !== form) { form = f; form.addEventListener('submit', onSubmit, true); paint(); }
    }
    bind();
    /* signing out brings the screen back: show the button again */
    var was = cfg.ok();
    setInterval(function () { bind(); var now = cfg.ok(); if (was && !now && form) paint(); was = now; }, 1500);
  };
})();
