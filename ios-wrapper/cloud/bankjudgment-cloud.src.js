/*!
 * bankjudgment-cloud.src.js — 「통장심판(BANK JUDGMENT)」 iOS(Apple 로그인 + 클라우드 백업) 모듈
 *
 * · esbuild 로 IIFE 번들(www/bankjudgment-cloud.js)을 만들어 iOS 앱 번들에 로컬 포함한다.
 * · Capacitor 네이티브(iOS 앱)에서만 window.BankJudgmentCloud 를 정의한다.
 *   웹 브라우저(github.io)에서는 아무것도 정의하지 않는다 (index.html 은 로컬 전용으로 동작).
 * · Firebase 프로젝트: bank-judgment-app (asia-northeast3 서울) · Auth(Apple) + Cloud Firestore REST
 *     users/{uid}                                : 프로필/백업 메타
 *     users/{uid}/backups/latest · backups/prev  : 장부 백업 2슬롯
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │ ⚠ Firebase 프로젝트를 만든 뒤 아래 FIREBASE_CONFIG 의 REPLACE_… 값을   │
 * │   Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹 앱) 구성 값으로 채워 주세요. │
 * │   (값이 비어 있으면 available:false, reason:'notConfigured' 로 안전하게 │
 * │    비활성 상태가 되며 앱은 로컬 전용으로 동작한다.)                     │
 * │   자세한 순서: RELEASE-CHECKLIST.md                                     │
 * └─────────────────────────────────────────────────────────────────────────┘
 *
 * · Apple 로그인: @capacitor-community/apple-sign-in (네이티브 ASAuthorization)
 *     Apple 에는 nonce = SHA-256(rawNonce) 해시를, Firebase 에는 rawNonce 원문을 넘긴다.
 * · 오류 처리: 사용자가 실제로 취소한 경우(ASAuthorizationError.canceled = 1001)만 'cancel'.
 *     오류 코드 1000 (ASAuthorizationError.unknown — entitlement 누락 등)을 포함한
 *     나머지 Apple 오류는 절대 'cancel'로 삼키지 않고 { code:'apple_error', appleCode, message } 로 돌려준다.
 *     (patch-ios.mjs 가 @capacitor-community/apple-sign-in Plugin.swift 를 하드닝해
 *      취소는 code 'canceled', 그 외는 code 'apple-<NSError.code>' 로 전달한다.)
 * · 모든 함수는 실패 시 가짜 성공 없이 { ok:false, code } 를 돌려준다.
 *     code: cancel · apple_error · offline · auth · differentAccount · tooBig · noBackup · corrupt · busy · unavailable · notConfigured · unknown
 */
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, getAuth, indexedDBLocalPersistence, OAuthProvider,
  signInWithCredential, signOut as fbSignOut, onAuthStateChanged, deleteUser
} from 'firebase/auth';

/* ══════════════ Firebase 설정 (프로젝트 생성 후 채우는 곳) ══════════════ */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCNww5GFNhZHJUW_CoucRWChmSKVdQu7k4',
  authDomain: 'bank-judgment-app.firebaseapp.com',
  projectId: 'bank-judgment-app',
  storageBucket: 'bank-judgment-app.firebasestorage.app',
  messagingSenderId: '904468711803',
  appId: '1:904468711803:web:422c49fb5bb6971fc155de'
};
const APPLE_CLIENT_ID = 'com.anna.bankjudgment';
const APPLE_SCOPES = ''; // 이메일·이름은 요청하지 않음 (Apple → Firebase 사용자 ID 만 사용 · 수집 최소화)

const APP_VERSION = '1.0.0';
const JSON_ENC_MAX_BYTES = 400000;   // encoding:'json' 일 때 JSON 원문 UTF-8 바이트 상한
const B64_MAX_CHARS = 700000;        // encoding:'gzip+base64' 일 때 payload 문자열 상한

(function () {
  'use strict';

  var Cap = window.Capacitor;
  var isNative = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  if (!isNative) return; // 웹 브라우저: 클라우드 모듈 비활성 (로컬 전용)

  function isConfigured() {
    var k = String(FIREBASE_CONFIG.apiKey || '');
    var a = String(FIREBASE_CONFIG.appId || '');
    return k && k.indexOf('REPLACE') !== 0 && a && a.indexOf('REPLACE') !== 0;
  }

  /* ---------- 미설정(placeholder) 상태: 앱은 로컬 전용으로 그대로 동작 ---------- */
  if (!isConfigured()) {
    var stub = function () { return Promise.resolve({ ok: false, code: 'notConfigured' }); };
    window.BankJudgmentCloud = {
      available: false,
      configured: false,
      reason: 'notConfigured',
      version: APP_VERSION,
      onState: function () {},
      offState: function () {},
      restoreSession: function () { return Promise.resolve({ signedIn: false, uid: '' }); },
      signIn: stub, signOut: stub, ensureProfile: stub,
      saveBackup: stub, loadBackups: stub, loadBackupPayload: stub, deleteAccount: stub
    };
    return;
  }

  /* ---------- Firebase 초기화 (auth only · IndexedDB 지속) ---------- */
  var app = initializeApp(FIREBASE_CONFIG);
  var auth;
  try {
    auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
  } catch (e) {
    try { auth = getAuth(app); } catch (e2) { auth = null; }
  }
  if (!auth) return;

  var st = { ready: false, signedIn: false, uid: '' };
  var listeners = [];
  var signingIn = false;
  var busy = false;

  function snapshot() { return { signedIn: st.signedIn, uid: st.uid }; }
  function emit() {
    var s = snapshot();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](s); } catch (e) { /* ignore */ }
    }
  }
  try {
    onAuthStateChanged(auth, function (u) {
      st.ready = true;
      st.signedIn = !!u;
      st.uid = u ? u.uid : '';
      emit();
    });
  } catch (e) { /* ignore */ }

  /* ---------- 유틸 ---------- */
  function randomNonce() {
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', s = '';
    var a = new Uint8Array(32);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (var i = 0; i < 32; i++) a[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < 32; j++) s += A[a[j] % A.length];
    return s;
  }
  function utf8Bytes(s) { return new TextEncoder().encode(s); }
  function b64FromBytes(u8) {
    var CH = 0x8000, out = '';
    for (var i = 0; i < u8.length; i += CH) out += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(out);
  }
  function bytesFromB64(s) {
    var bin = atob(s);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function gzipBytes(u8) {
    var cs = new CompressionStream('gzip');
    var w = cs.writable.getWriter();
    w.write(u8); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }
  function gunzipBytes(u8) {
    var ds = new DecompressionStream('gzip');
    var w = ds.writable.getWriter();
    w.write(u8); w.close();
    return new Response(ds.readable).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }
  function sha256Hex(str) {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
        var u = new Uint8Array(buf), hex = '';
        for (var i = 0; i < u.length; i++) hex += u[i].toString(16).padStart(2, '0');
        return hex;
      });
    }
    return Promise.reject(new Error('sha256-unavailable'));
  }

  /* ---------- payload 인코딩 (규칙 상한과 일치) ---------- */
  async function encodePayload(jsonStr) {
    var raw = utf8Bytes(jsonStr);
    if (raw.length <= JSON_ENC_MAX_BYTES) {
      return { encoding: 'json', payload: jsonStr, bytes: raw.length };
    }
    if (typeof CompressionStream !== 'function' || typeof DecompressionStream !== 'function') {
      return { error: 'tooBig' };
    }
    try {
      var b64 = b64FromBytes(await gzipBytes(raw));
      if (b64.length > B64_MAX_CHARS) return { error: 'tooBig' };
      return { encoding: 'gzip+base64', payload: b64, bytes: b64.length };
    } catch (e) { return { error: 'tooBig' }; }
  }
  async function decodePayload(encoding, payload) {
    if (encoding === 'json') return payload;
    if (encoding === 'gzip+base64') {
      if (typeof DecompressionStream !== 'function') {
        throw Object.assign(new Error('unsupported'), { code: 'corrupt' });
      }
      var bytes = await gunzipBytes(bytesFromB64(payload));
      return new TextDecoder().decode(bytes);
    }
    throw Object.assign(new Error('corrupt'), { code: 'corrupt' });
  }

  /* ---------- Firestore REST ---------- */
  var FS_BASE = 'https://firestore.googleapis.com/v1/projects/' + FIREBASE_CONFIG.projectId + '/databases/(default)/documents/';
  function idToken(force) {
    var u = auth.currentUser;
    if (!u) return Promise.reject(Object.assign(new Error('signedOut'), { code: 'auth' }));
    return u.getIdToken(!!force);
  }
  function fsUrl(path) {
    return FS_BASE + path.split('/').map(encodeURIComponent).join('/') + '?key=' + encodeURIComponent(FIREBASE_CONFIG.apiKey);
  }
  async function fsFetch(path, init) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, 15000);
    try {
      var tok = await idToken(false);
      var headers = Object.assign({ Authorization: 'Bearer ' + tok }, (init && init.headers) || {});
      var res;
      try {
        res = await fetch(fsUrl(path), Object.assign({ cache: 'no-store' }, init || {}, { headers: headers, signal: ctl.signal }));
      } catch (e) {
        throw Object.assign(new Error('network'), { code: 'offline' });
      }
      return res;
    } finally { clearTimeout(t); }
  }
  function V_s(v) { return { stringValue: String(v == null ? '' : v) }; }
  function V_i(v) { return { integerValue: String(Math.round(Number(v) || 0)) }; }
  function V_ts(ms) { return { timestampValue: new Date(ms).toISOString() }; }
  function V_map(obj) {
    var f = {};
    Object.keys(obj).forEach(function (k) { f[k] = V_i(obj[k]); });
    return { mapValue: { fields: f } };
  }
  function D_s(f, k) { return f && f[k] && typeof f[k].stringValue === 'string' ? f[k].stringValue : ''; }
  function D_i(f, k) { return f && f[k] ? Number(f[k].integerValue || 0) : 0; }
  function D_ts(f, k) { return f && f[k] && f[k].timestampValue ? new Date(f[k].timestampValue).getTime() : 0; }
  function D_map(f, k) {
    var out = {};
    var m = (f && f[k] && f[k].mapValue && f[k].mapValue.fields) || {};
    Object.keys(m).forEach(function (kk) { out[kk] = Number(m[kk].integerValue || 0); });
    return out;
  }
  function D_tsVal(f, k, fallbackMs) {
    var raw = f && f[k] && f[k].timestampValue;
    return raw ? { timestampValue: raw } : V_ts(fallbackMs);
  }

  async function fsGetDoc(path) {
    var r = await fsFetch(path, { method: 'GET' });
    if (r.status === 404) return null;
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { code: 'auth' });
    if (!r.ok) throw Object.assign(new Error('fs-' + r.status), { code: 'unknown' });
    var j = await r.json();
    return j && j.fields ? j.fields : null;
  }
  async function fsPatchDoc(path, fields) {
    var mask = Object.keys(fields).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
    var r = await fsFetch(path + '&' + mask, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: fields })
    });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { code: 'auth' });
    if (!r.ok) throw Object.assign(new Error('fs-' + r.status), { code: 'unknown' });
    return r.json();
  }
  async function fsDeleteDoc(path) {
    var r = await fsFetch(path, { method: 'DELETE' });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { code: 'auth' });
    if (r.status === 404) return true;
    if (!r.ok) throw Object.assign(new Error('fs-' + r.status), { code: 'unknown' });
    return true;
  }

  /* ---------- Apple 로그인 오류 매핑 ----------
     사용자가 실제로 취소한 경우만 'cancel'. 오류 1000(ASAuthorizationError.unknown) 등은
     코드·메시지를 그대로 보존해 UI 가 명확한 토스트로 안내한다. */
  function mapAppleError(e) {
    var ec = (e && e.code != null) ? String(e.code) : '';
    var em = String((e && e.message) || '');
    if (ec === 'canceled' || ec === 'cancel' || ec === '1001') return { ok: false, code: 'cancel' };
    if (/cancel/i.test(ec) || /cancel/i.test(em)) return { ok: false, code: 'cancel' };
    var appleCode = '';
    var am = ec.match(/^apple-(\d+)$/) || ec.match(/^(100\d)$/) || em.match(/AuthorizationError[^0-9]{0,40}(\d{4})/i) || em.match(/\berror\s+(100\d)\b/i);
    if (am) appleCode = am[1];
    return { ok: false, code: 'apple_error', errorCode: ec || 'unknown', appleCode: appleCode, message: em };
  }
  function mapAuthError(e) {
    var c = String((e && e.code) || '');
    var m = String((e && e.message) || '');
    if (c === 'auth/network-request-failed' || /network/i.test(m)) return { ok: false, code: 'offline', firebaseCode: c, message: m };
    if (c === 'auth/canceled-popup-closed') return { ok: false, code: 'cancel' };
    if (c === 'auth/requires-recent-login' || c === 'auth/invalid-credential' || c === 'auth/user-token-expired' ||
        c === 'auth/account-exists-with-different-credential' || c === 'auth/operation-not-allowed' ||
        c === 'auth/invalid-oauth-client-id' || c === 'auth/invalid-oauth-provider' || c === 'auth/missing-or-invalid-nonce') {
      return { ok: false, code: 'auth', firebaseCode: c, message: m };
    }
    return { ok: false, code: 'unknown', firebaseCode: c, message: m };
  }

  async function signIn() {
    if (signingIn) return { ok: false, code: 'busy' };
    signingIn = true;
    try {
      var P = (window.Capacitor && window.Capacitor.Plugins) || {};
      var ASI = P.SignInWithApple;
      if (!ASI || typeof ASI.authorize !== 'function') return { ok: false, code: 'unavailable' };
      var rawNonce, hashed;
      try {
        rawNonce = randomNonce();
        hashed = await sha256Hex(rawNonce);
      } catch (e) { return { ok: false, code: 'unknown', message: 'sha256-unavailable' }; }
      var res;
      try {
        res = await ASI.authorize({
          clientId: APPLE_CLIENT_ID,
          redirectURI: '',
          scopes: APPLE_SCOPES,
          state: rawNonce.slice(0, 16),
          nonce: hashed
        });
      } catch (e) {
        var mapped = mapAppleError(e);
        if (mapped.code === 'cancel') return { ok: false, code: 'cancel' };
        return mapped;
      }
      var idTokenStr = res && res.response && res.response.identityToken;
      if (!idTokenStr) {
        return { ok: false, code: 'apple_error', errorCode: 'no_token', appleCode: '', message: 'Apple에서 identityToken을 받지 못했습니다.' };
      }
      var provider = new OAuthProvider('apple.com');
      var cred = provider.credential({ idToken: idTokenStr, rawNonce: rawNonce });
      var uc = await signInWithCredential(auth, cred);
      st.ready = true;
      st.signedIn = true;
      st.uid = uc && uc.user ? uc.user.uid : '';
      emit();
      return { ok: true, uid: st.uid };
    } catch (e) {
      return mapAuthError(e);
    } finally { signingIn = false; }
  }

  async function signOut() {
    try { await fbSignOut(auth); } catch (e) { return { ok: false, code: 'unknown' }; }
    st.signedIn = false; st.uid = '';
    emit();
    return { ok: true };
  }

  /* ---------- 프로필 users/{uid} ---------- */
  async function ensureProfile(now) {
    var uid = st.uid || (auth.currentUser && auth.currentUser.uid);
    if (!uid) return { ok: false, code: 'auth' };
    var ts = now || Date.now();
    try {
      var cur = await fsGetDoc('users/' + uid);
      if (!cur) {
        await fsPatchDoc('users/' + uid, {
          schema: V_i(1),
          createdAt: V_ts(ts),
          updatedAt: V_ts(ts),
          lastBackupAt: V_ts(ts),
          appVersion: V_s(APP_VERSION)
        });
      } else {
        await fsPatchDoc('users/' + uid, {
          schema: V_i(1),
          createdAt: D_tsVal(cur, 'createdAt', ts),
          updatedAt: V_ts(ts),
          lastBackupAt: D_tsVal(cur, 'lastBackupAt', ts),
          appVersion: V_s(APP_VERSION)
        });
      }
      return { ok: true };
    } catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; }
  }

  /* ---------- 백업 저장 (latest · prev) ---------- */
  function metaOf(slot, f) {
    if (!f) return null;
    return {
      slot: slot,
      createdAt: D_ts(f, 'createdAt'),
      updatedAt: D_ts(f, 'updatedAt'),
      bytes: D_i(f, 'bytes'),
      encoding: D_s(f, 'encoding'),
      checksum: D_s(f, 'checksum'),
      counts: D_map(f, 'counts'),
      appVersion: D_s(f, 'appVersion')
    };
  }
  function backupFieldsFrom(uid, f) {
    return {
      schema: V_i(1),
      uid: V_s(uid),
      createdAt: D_tsVal(f, 'createdAt', Date.now()),
      updatedAt: D_tsVal(f, 'updatedAt', Date.now()),
      appVersion: V_s(D_s(f, 'appVersion') || APP_VERSION),
      encoding: V_s(D_s(f, 'encoding')),
      bytes: V_i(D_i(f, 'bytes')),
      checksum: V_s(D_s(f, 'checksum')),
      counts: { mapValue: { fields: (f.counts && f.counts.mapValue && f.counts.mapValue.fields) || { records: V_i(0) } } },
      payload: V_s(D_s(f, 'payload'))
    };
  }
  async function saveBackup(arg) {
    var uid = st.uid || (auth.currentUser && auth.currentUser.uid);
    if (!uid) return { ok: false, code: 'auth' };
    if (busy) return { ok: false, code: 'busy' };
    if (!arg || typeof arg.jsonStr !== 'string' || typeof arg.checksum !== 'string') return { ok: false, code: 'unknown' };
    busy = true;
    try {
      var enc = await encodePayload(arg.jsonStr);
      if (enc.error) return { ok: false, code: enc.error };
      var latestPath = 'users/' + uid + '/backups/latest';
      var prevPath = 'users/' + uid + '/backups/prev';
      var old;
      try { old = await fsGetDoc(latestPath); }
      catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; }
      if (old && D_s(old, 'checksum') === arg.checksum) {
        return {
          ok: true, skipped: true, at: D_ts(old, 'createdAt') || Date.now(),
          checksum: arg.checksum, counts: D_map(old, 'counts')
        };
      }
      var now = Date.now();
      var counts = arg.counts || {};
      try {
        if (old) await fsPatchDoc(prevPath, backupFieldsFrom(uid, old)); // 직전 백업 = 예전 latest 복사
        await fsPatchDoc(latestPath, {
          schema: V_i(1),
          uid: V_s(uid),
          createdAt: V_ts(now),
          updatedAt: V_ts(now),
          appVersion: V_s(APP_VERSION),
          encoding: V_s(enc.encoding),
          bytes: V_i(enc.bytes),
          checksum: V_s(arg.checksum),
          counts: V_map({ records: counts.records || 0 }),
          payload: V_s(enc.payload)
        });
      } catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; }
      await ensureProfile(now).catch(function () {});
      return { ok: true, at: now, checksum: arg.checksum, counts: counts, encoding: enc.encoding, bytes: enc.bytes };
    } catch (e) {
      return { ok: false, code: (e && e.code) || 'unknown' };
    } finally { busy = false; }
  }

  async function loadBackups() {
    var uid = st.uid || (auth.currentUser && auth.currentUser.uid);
    if (!uid) return { ok: false, code: 'auth' };
    try {
      var pair = await Promise.all([
        fsGetDoc('users/' + uid + '/backups/latest'),
        fsGetDoc('users/' + uid + '/backups/prev')
      ]);
      return {
        ok: true,
        latest: pair[0] ? metaOf('latest', pair[0]) : null,
        prev: pair[1] ? metaOf('prev', pair[1]) : null
      };
    } catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; }
  }

  async function loadBackupPayload(slot) {
    var uid = st.uid || (auth.currentUser && auth.currentUser.uid);
    if (!uid) return { ok: false, code: 'auth' };
    if (slot !== 'latest' && slot !== 'prev') return { ok: false, code: 'noBackup' };
    try {
      var f = await fsGetDoc('users/' + uid + '/backups/' + slot);
      if (!f) return { ok: false, code: 'noBackup' };
      var encoding = D_s(f, 'encoding');
      var payload = D_s(f, 'payload');
      var meta = metaOf(slot, f);
      var jsonStr;
      try { jsonStr = await decodePayload(encoding, payload); }
      catch (e) { return { ok: false, code: 'corrupt' }; }
      var hash = '';
      try { hash = await sha256Hex(jsonStr); } catch (e) { hash = ''; }
      if (!hash || hash !== meta.checksum) return { ok: false, code: 'corrupt' };
      var parsed;
      try { parsed = JSON.parse(jsonStr); } catch (e) { return { ok: false, code: 'corrupt' }; }
      return { ok: true, payload: parsed, meta: meta, encoding: encoding };
    } catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; }
  }

  /* ---------- 계정 삭제 (App Store 5.1.1(v)) ----------
     Apple 재인증(새 nonce) → Firestore 3문서 삭제 → Firebase Auth deleteUser → signOut */
  async function deleteAccount() {
    var uid = st.uid || (auth.currentUser && auth.currentUser.uid);
    if (!uid) return { ok: false, code: 'auth' };
    if (busy) return { ok: false, code: 'busy' };
    var before = uid;
    busy = true;
    try {
      var fresh;
      try { fresh = await signIn(); } catch (e) { fresh = mapAuthError(e); }
      if (!fresh || !fresh.ok) return fresh || { ok: false, code: 'unknown' };
      if (fresh.uid !== before) return { ok: false, code: 'differentAccount' };
      try {
        await idToken(true);
        await fsDeleteDoc('users/' + before + '/backups/latest');
        await fsDeleteDoc('users/' + before + '/backups/prev');
        await fsDeleteDoc('users/' + before);
      } catch (e) { return { ok: false, code: (e && e.code) || 'unknown' }; } // Firestore 실패 → Auth 계정은 유지
      try {
        var u = auth.currentUser;
        if (u) await deleteUser(u);
      } catch (e) {
        var mapped = mapAuthError(e);
        return { ok: false, code: (mapped && mapped.code) || 'unknown' };
      }
      try { await fbSignOut(auth); } catch (e) { /* 이미 삭제됨 */ }
      st.signedIn = false; st.uid = '';
      emit();
      return { ok: true };
    } finally { busy = false; }
  }

  /* ---------- 노출 ---------- */
  window.BankJudgmentCloud = {
    available: true,
    configured: true,
    version: APP_VERSION,
    onState: function (cb) { if (typeof cb === 'function' && listeners.indexOf(cb) === -1) listeners.push(cb); },
    offState: function (cb) { listeners = listeners.filter(function (x) { return x !== cb; }); },
    restoreSession: function () {
      var ready = (auth && typeof auth.authStateReady === 'function') ? auth.authStateReady() : Promise.resolve();
      return Promise.resolve(ready).then(snapshot).catch(snapshot);
    },
    signIn: signIn,
    signOut: signOut,
    ensureProfile: ensureProfile,
    saveBackup: saveBackup,
    loadBackups: loadBackups,
    loadBackupPayload: loadBackupPayload,
    deleteAccount: deleteAccount,
    _test: {
      mapAppleError: mapAppleError,
      encodePayload: encodePayload,
      decodePayload: decodePayload,
      randomNonce: randomNonce,
      isConfigured: isConfigured,
      config: FIREBASE_CONFIG,
      appleClientId: APPLE_CLIENT_ID,
      limits: { JSON_ENC_MAX_BYTES: JSON_ENC_MAX_BYTES, B64_MAX_CHARS: B64_MAX_CHARS }
    }
  };
  try {
    window.__bankJudgmentCloudInfo = {
      version: APP_VERSION,
      projectId: FIREBASE_CONFIG.projectId,
      appleClientId: APPLE_CLIENT_ID,
      region: 'asia-northeast3'
    };
  } catch (e) { /* ignore */ }
})();
