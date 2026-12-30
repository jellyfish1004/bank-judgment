#!/usr/bin/env node
/**
 * scripts/sync-www.mjs — 「통장심판」 iOS 래퍼의 www/ 번들 만들기
 *
 * 저장소(jellyfish1004/bank-judgment) 루트의 실제 웹 앱 파일을 ios-wrapper/www/ 로 복사하고,
 * iOS 앱에서만 동작하는 bankjudgment-native.js 와 Apple 로그인·클라우드 백업 모듈
 * (cloud/bankjudgment-cloud.src.js → esbuild IIFE 번들)을 index.html 끝에 붙인다.
 * (원격 URL 을 불러오는 방식이 아니라, 웹 파일 전체가 앱 안에 로컬로 들어간다.)
 *
 * 사용법 (ios-wrapper/ 안에서):
 *   node scripts/sync-www.mjs                      # 기본: 부모 폴더(저장소 루트)에서 복사
 *   node scripts/sync-www.mjs --repo <저장소경로>    # 다른 체크아웃에서 복사 (테스트용)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WRAPPER = path.resolve(__dirname, '..');

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}
const REPO = path.resolve(argValue('--repo') || process.env.BANKJUDGMENT_REPO_ROOT || path.resolve(WRAPPER, '..'));
const WWW = path.join(WRAPPER, 'www');

const COPIES = [
  'index.html', 'reaper-male.png', 'reaper-female.png', 'bgm.mp3', 'cut.mp3', 'flatline.mp3',
  'icon-512.png', 'apple-touch-icon.png', 'privacy.html', 'support.html'
];
// assets/ 통째로 복사: emblem.webp/jpg(첫 화면 엠블럼) + voices/*.mp3(저승사자 보이스 16개)
const ASSET_DIRS = ['assets'];
const BRIDGE = 'bankjudgment-native.js';
const BRIDGE_TAG = '<script src="bankjudgment-native.js" defer></script>';
const CLOUD_SRC = path.join(WRAPPER, 'cloud', 'bankjudgment-cloud.src.js');
const CLOUD_OUT = path.join(WWW, 'bankjudgment-cloud.js');
const CLOUD_TAG = '<script src="bankjudgment-cloud.js" defer></script>';

const missing = COPIES.filter((f) => !fs.existsSync(path.join(REPO, f)))
  .concat(ASSET_DIRS.filter((d) => !fs.existsSync(path.join(REPO, d))));
if (missing.length) {
  console.error(`[sync-www] 저장소 루트(${REPO})에 필요한 파일이 없습니다: ${missing.join(', ')}`);
  process.exit(1);
}

fs.mkdirSync(WWW, { recursive: true });
for (const f of COPIES) {
  const dest = path.join(WWW, f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(REPO, f), dest);
}
for (const d of ASSET_DIRS) {
  fs.cpSync(path.join(REPO, d), path.join(WWW, d), { recursive: true });
}
fs.copyFileSync(path.join(WRAPPER, BRIDGE), path.join(WWW, BRIDGE));

/* ---------- 클라우드 번들 (firebase/app + firebase/auth → IIFE, 전역 window.BankJudgmentCloud) ---------- */
if (fs.existsSync(CLOUD_SRC)) {
  await build({
    entryPoints: [CLOUD_SRC],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['safari16'],
    legalComments: 'none',
    outfile: CLOUD_OUT,
    logLevel: 'warning'
  });
  console.log(`[sync-www] bankjudgment-cloud.js 번들 완성 (${(fs.statSync(CLOUD_OUT).size / 1024).toFixed(0)} KB)`);
} else {
  console.error(`[sync-www] 클라우드 모듈 소스가 없습니다: ${CLOUD_SRC}`);
  process.exit(1);
}

// index.html 에 브리지 + 클라우드 스크립트 1회 주입 (이미 있으면 건드리지 않음)
const idxPath = path.join(WWW, 'index.html');
let html = fs.readFileSync(idxPath, 'utf8');
function injectTag(src, tag, label) {
  if (html.includes(src)) {
    console.log(`[sync-www] ${label} 는 이미 주입되어 있습니다`);
    return;
  }
  const pos = html.lastIndexOf('</body>');
  if (pos < 0) {
    console.error(`[sync-www] index.html 에 </body> 가 없어 ${label} 를 넣지 못했습니다.`);
    process.exit(1);
  }
  html = html.slice(0, pos) + '  ' + tag + '\n' + html.slice(pos);
  console.log(`[sync-www] ${label} 주입 완료`);
}
injectTag(BRIDGE, BRIDGE_TAG, BRIDGE);
injectTag('bankjudgment-cloud.js', CLOUD_TAG, 'bankjudgment-cloud.js');
fs.writeFileSync(idxPath, html, 'utf8');

function walk(dir){ return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
const allFiles = walk(WWW);
const total = allFiles.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`[sync-www] ${REPO} → ${WWW} (${allFiles.length}개 파일, ${(total / 1024).toFixed(0)} KB)`);
