#!/usr/bin/env node
/**
 * scripts/patch-ios.mjs — `cap add ios` 가 만든(또는 저장소에 준비된) Xcode 프로젝트에 「통장심판」 설정을 입힌다.
 * (여러 번 실행해도 안전 · idempotent)
 *
 *   1) Info.plist
 *      - CFBundleDevelopmentRegion = ko · CFBundleLocalizations = [ko, en]
 *      - CFBundleDisplayName = 통장심판
 *      - ITSAppUsesNonExemptEncryption = false (HTTPS 표준 암호화만 사용 → 수출 신고 질문 건너뜀)
 *      - UIUserInterfaceStyle = Dark (검정 화면 고정 → 상태 표시줄 밝은 글자)
 *      - UISupportedInterfaceOrientations = 세로(Portrait)만
 *      - NSPhotoLibraryAddUsageDescription (공유 시트 '사진에 저장' → 사진 앨범 쓰기 권한 문구 · 없으면 저장 순간 크래시)
 *   2) AppIcon.appiconset/AppIcon-512@2x.png ← assets/appicon-1024.png (1024×1024, 알파 없음 RGB)
 *   3) Splash.imageset/splash-2732x2732*.png ← assets/splash-2732x2732.png
 *   4) App/App.entitlements — Sign in with Apple 자격 증명
 *      - com.apple.developer.applesignin = [Default]
 *   5) App.xcodeproj/project.pbxproj
 *      - PRODUCT_BUNDLE_IDENTIFIER = com.anna.bankjudgment
 *      - TARGETED_DEVICE_FAMILY = 1 (iPhone 전용 — iPad 스크린샷·레이아웃 요구 제거)
 *      - MARKETING_VERSION = 1.0.0
 *      - CODE_SIGN_ENTITLEMENTS = App/App.entitlements (Debug/Release 2곳) + SystemCapabilities(SignInWithApple)
 *   6) (idempotent) @capacitor-community/apple-sign-in Swift 하드닝 (BANKJUDGMENT_PATCHED)
 *      - identityToken / authorizationCode force-unwrap 제거 (nil 이면 빈 문자열 → JS 가 apple_error 로 안내)
 *      - 사용자 취소(ASAuthorizationError.canceled = 1001)만 code 'canceled' 로 구분
 *      - 그 외 오류(오류 코드 1000 = ASAuthorizationError.unknown 포함)는
 *        message "domain:code description", code "apple-<code>" 로 그대로 전달해
 *        JS 가 'cancel' 로 삼키지 않고 코드·메시지를 토스트로 보여 준다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WRAPPER = path.resolve(__dirname, '..');
const APP = path.join(WRAPPER, 'ios', 'App');
const INFO = path.join(APP, 'App', 'Info.plist');
const PBX = path.join(APP, 'App.xcodeproj', 'project.pbxproj');
const ASSETS = path.join(APP, 'App', 'Assets.xcassets');
const ICON_DST = path.join(ASSETS, 'AppIcon.appiconset', 'AppIcon-512@2x.png');
const SPLASH_DIR = path.join(ASSETS, 'Splash.imageset');
const ICON_SRC = path.join(WRAPPER, 'assets', 'appicon-1024.png');
const SPLASH_SRC = path.join(WRAPPER, 'assets', 'splash-2732x2732.png');
const ENTITLEMENTS = path.join(APP, 'App', 'App.entitlements');
const ENTITLEMENTS_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
  '<plist version="1.0">',
  '<dict>',
  '\t<key>com.apple.developer.applesignin</key>',
  '\t<array>',
  '\t\t<string>Default</string>',
  '\t</array>',
  '</dict>',
  '</plist>',
  ''
].join('\n');
const APPLE_PLUGIN_SWIFT = path.join(WRAPPER, 'node_modules', '@capacitor-community', 'apple-sign-in', 'ios', 'Sources', 'SignInWithApple', 'Plugin.swift');

function fail(msg) { console.error('[patch-ios] ' + msg); process.exit(1); }
function pngSize(file) {
  const b = fs.readFileSync(file);
  const sig = b.subarray(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') return null;
  const colorType = b[25]; // 2 = RGB (알파 없음), 6 = RGBA
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType };
}

if (!fs.existsSync(INFO)) fail(`Xcode 프로젝트가 없습니다 (${APP}). 먼저 'npx cap add ios' 를 실행하세요.`);
if (!fs.existsSync(ICON_SRC)) fail(`아이콘 원본이 없습니다: ${ICON_SRC}`);
if (!fs.existsSync(SPLASH_SRC)) fail(`스플래시 원본이 없습니다: ${SPLASH_SRC}`);

const icon = pngSize(ICON_SRC);
if (!icon || icon.w !== 1024 || icon.h !== 1024) fail(`아이콘은 1024×1024 PNG 여야 합니다: ${JSON.stringify(icon)}`);
if (icon.colorType !== 2) fail(`아이콘에 알파 채널이 있습니다(colorType=${icon.colorType}). RGB(알파 없음)로 저장하세요.`);

let changed = [];

/* ---------- 1) Info.plist ---------- */
let xml = fs.readFileSync(INFO, 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ins = (x, block) => { const i = x.lastIndexOf('</dict>'); return x.slice(0, i) + block + x.slice(i); };

function setString(x, key, val) {
  const tag = `<key>${key}</key>`;
  if (!x.includes(tag)) return ins(x, `\t${tag}\n\t<string>${esc(val)}</string>\n`);
  const re = new RegExp(`(${tag}\\s*)<string>[\\s\\S]*?</string>`);
  if (!re.test(x)) return x; // 이미 bool 등 다른 타입이면 그대로 둠
  return x.replace(re, `$1<string>${esc(val)}</string>`);
}
function setBool(x, key, val) {
  const tag = `<key>${key}</key>`;
  const b = val ? '<true/>' : '<false/>';
  if (!x.includes(tag)) return ins(x, `\t${tag}\n\t${b}\n`);
  const re = new RegExp(`(${tag}\\s*)(<true/>|<false/>)`);
  return x.replace(re, `$1${b}`);
}
function setArray(x, key, values) {
  const tag = `<key>${key}</key>`;
  const block = `\t${tag}\n\t<array>\n${values.map((v) => `\t\t<string>${esc(v)}</string>`).join('\n')}\n\t</array>\n`;
  const re = new RegExp(`\\t?${tag}\\s*<array>[\\s\\S]*?</array>\\n?`);
  if (re.test(x)) return x.replace(re, block);
  return ins(x, block);
}

let next = xml;
next = setString(next, 'CFBundleDevelopmentRegion', 'ko');
next = setArray(next, 'CFBundleLocalizations', ['ko', 'en']);
next = setString(next, 'CFBundleDisplayName', '통장심판');
next = setBool(next, 'ITSAppUsesNonExemptEncryption', false);
next = setString(next, 'UIUserInterfaceStyle', 'Dark');
next = setArray(next, 'UISupportedInterfaceOrientations', ['UIInterfaceOrientationPortrait']);
// 공유 카드 PNG 를 iOS 공유 시트의 '사진에 저장'으로 앨범에 넣는다 → 쓰기 권한 문구 필수
next = setString(next, 'NSPhotoLibraryAddUsageDescription', '심문 결과 카드 이미지를 사진 앨범에 저장할 때 사용합니다.');
// 쓰지 않는 권한 문구 정리 (사진 읽기·카메라 API 는 쓰지 않는다)
next = next.replace(/\t<key>NSPhotoLibraryUsageDescription<\/key>\s*<string>[\s\S]*?<\/string>\n/g, '');
next = next.replace(/\t<key>NSCameraUsageDescription<\/key>\s*<string>[\s\S]*?<\/string>\n/g, '');
if (next !== xml) { fs.writeFileSync(INFO, next, 'utf8'); changed.push('Info.plist'); }

/* ---------- 2) App icon ---------- */
if (!fs.existsSync(path.dirname(ICON_DST))) fail(`AppIcon.appiconset 이 없습니다: ${path.dirname(ICON_DST)}`);
const prevIcon = fs.existsSync(ICON_DST) ? fs.readFileSync(ICON_DST) : null;
const newIcon = fs.readFileSync(ICON_SRC);
if (!prevIcon || !prevIcon.equals(newIcon)) { fs.writeFileSync(ICON_DST, newIcon); changed.push('AppIcon (1024)'); }

/* ---------- 3) Splash ---------- */
if (fs.existsSync(SPLASH_DIR)) {
  const splash = fs.readFileSync(SPLASH_SRC);
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    const dst = path.join(SPLASH_DIR, name);
    const prev = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    if (!prev || !prev.equals(splash)) { fs.writeFileSync(dst, splash); changed.push(name); }
  }
} else {
  console.warn('[patch-ios] Splash.imageset 이 없어 스플래시는 건너뜁니다(프로젝트 구조 확인 필요).');
}

/* ---------- 4) Sign in with Apple entitlements ---------- */
if (!fs.existsSync(ENTITLEMENTS) || fs.readFileSync(ENTITLEMENTS, 'utf8') !== ENTITLEMENTS_XML) {
  fs.writeFileSync(ENTITLEMENTS, ENTITLEMENTS_XML, 'utf8');
  changed.push('App.entitlements');
}

/* ---------- 5) project.pbxproj ---------- */
function addEntitlementSettings(pbxIn) {
  let out = pbxIn;
  if (!/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/.test(out)) {
    out = out.replace(/(\t\t\t\tINFOPLIST_FILE = App\/Info\.plist;\n)/g,
      '$1\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n');
  }
  if (!/com\.apple\.SignInWithApple = \{/.test(out)) {
    out = out.replace(/(ProvisioningStyle = Automatic;\n)(\t\t\t\t\t\};)/,
      '$1\t\t\t\t\t\tSystemCapabilities = {\n\t\t\t\t\t\t\tcom.apple.SignInWithApple = { enabled = 1; };\n\t\t\t\t\t\t};\n$2');
  }
  return out;
}
let pbx = fs.readFileSync(PBX, 'utf8');
let nextPbx = pbx
  .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, 'PRODUCT_BUNDLE_IDENTIFIER = com.anna.bankjudgment;')
  .replace(/TARGETED_DEVICE_FAMILY = "?1,2"?;/g, 'TARGETED_DEVICE_FAMILY = 1;')
  .replace(/MARKETING_VERSION = [0-9]+(?:\.[0-9]+)*;/g, 'MARKETING_VERSION = 1.0.0;');
nextPbx = addEntitlementSettings(nextPbx);
if (nextPbx !== pbx) { fs.writeFileSync(PBX, nextPbx, 'utf8'); changed.push('project.pbxproj'); }

/* ---------- 6) apple-sign-in 플러그인 Swift 하드닝 (idempotent) ---------- */
function hardenApplePlugin() {
  if (!fs.existsSync(APPLE_PLUGIN_SWIFT)) {
    console.warn('[patch-ios] apple-sign-in 플러그인 소스가 없어 Swift 하드닝을 건너뜁니다.');
    return;
  }
  let sw = fs.readFileSync(APPLE_PLUGIN_SWIFT, 'utf8');
  if (sw.includes('BANKJUDGMENT_PATCHED')) return;
  let out = sw;

  // (a) identityToken / authorizationCode 강제 언랩 제거 (원본 그대로일 때)
  const tokUnwrap = 'String(data: appleIDCredential.identityToken!, encoding: .utf8)';
  if (out.includes(tokUnwrap)) {
    out = out.split(tokUnwrap).join('appleIDCredential.identityToken.flatMap { String(data: $0, encoding: .utf8) } ?? ""');
  }
  const codeUnwrap = 'String(data: appleIDCredential.authorizationCode!, encoding: .utf8)';
  if (out.includes(codeUnwrap)) {
    out = out.split(codeUnwrap).join('appleIDCredential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""');
  }

  // (b) 오류 처리 — 사용자 취소(1001)만 'canceled', 그 외(1000 포함)는 코드 보존
  const REJECT_APPLE_1000 = [
    '        // BANKJUDGMENT_PATCHED — 사용자 취소(1001)만 cancel · 그 외(오류 1000 등)는 코드를 보존해 전달',
    '        let ns = error as NSError',
    '        if ns.domain == ASAuthorizationError.errorDomain && ns.code == ASAuthorizationError.canceled.rawValue {',
    '            call.reject("canceled", "canceled")',
    '        } else {',
    '            call.reject("\\(ns.domain):\\(ns.code) \\(ns.localizedDescription)", "apple-\\(ns.code)")',
    '        }'
  ].join('\n');

  if (out.includes('call.reject(error.localizedDescription)')) {
    out = out.replace('        call.reject(error.localizedDescription)', REJECT_APPLE_1000);
  } else if (out.includes('call.reject(error.localizedDescription, "error")')) {
    // 이전 앱(무제 등) 하드닝이 이미 들어간 node_modules 를 그대로 쓰는 경우
    out = out.replace('            call.reject(error.localizedDescription, "error")',
      '            call.reject("\\(ns.domain):\\(ns.code) \\(ns.localizedDescription)", "apple-\\(ns.code)")');
  } else if (!out.includes('apple-\\(ns.code)')) {
    console.warn('[patch-ios] apple-sign-in Plugin.swift: 오류 처리 패턴을 찾지 못해 하드닝을 건너뜁니다(JS 오류 처리로 동작).');
  }

  if (out !== sw) {
    if (!out.includes('BANKJUDGMENT_PATCHED')) {
      out = out.replace(/(import AuthenticationServices\n)/, '$1// BANKJUDGMENT_PATCHED — 통장심판 iOS 하드닝 (patch-ios.mjs)\n');
    }
    fs.writeFileSync(APPLE_PLUGIN_SWIFT, out, 'utf8');
    changed.push('apple-sign-in Swift 하드닝');
  }
}
hardenApplePlugin();

console.log(changed.length ? `[patch-ios] 적용: ${changed.join(', ')}` : '[patch-ios] 이미 모두 적용되어 있습니다');
