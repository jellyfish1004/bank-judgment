# 통장심판 (BANK JUDGMENT) · iOS 1.0

> 냉혈 소비 판독기 — 사고 싶은 물건을 다섯 문항으로 심문해 판정하는 **소비 판단 보조 도구** (실제 결제 차단 없음)
> `com.anna.bankjudgment` · 버전 `1.0.0` · iPhone 전용 · 세로 · 다크 화면 고정 · 현재 무료 **₩0 / $0** (175개국 · 2027-01-01 전환)

## 폴더 구조

```
bank-judgment-ios/
├── index.html                       한/영 이중언어 1.0 본체 (첫 화면 Apple 로그인 · 5문항 심문 · 판정 · 명부 · 설정)
├── reaper-male.png · reaper-female.png · bgm.mp3 · cut.mp3 · flatline.mp3
├── assets/emblem.webp · emblem.jpg    첫 화면 로고 엠블럼 (icon-bank-judgment-1024.png → 256×256 리사이즈)
├── assets/voices/*.mp3              저승사자 보이스 16개 (남/여 × 한/영 × start·flatline·survive·saved, 모노 24kHz 64kbps · 합계 392KB)
├── icon-512.png · apple-touch-icon.png
├── privacy.html · support.html      App Store 지원/개인정보 페이지 초안 (문의 메일 placeholder)
├── RELEASE-CHECKLIST.md             ★ 남은 수동 단계 (Apple Developer Portal · Firebase · App Store Connect)
├── appstore/APP-STORE-METADATA.md   설명문·키워드·심사 메모 초안 (ko/en)
├── ios-wrapper/
│   ├── package.json · capacitor.config.json · .gitignore
│   ├── bankjudgment-native.js       iOS 전용 다듬기 (상태 표시줄 · 햅틱)
│   ├── cloud/
│   │   ├── bankjudgment-cloud.src.js  Apple 로그인 + Firestore 백업 (★ FIREBASE_CONFIG placeholder)
│   │   └── firestore.rules            Firestore 보안 규칙 (본인 UID 만)
│   ├── scripts/sync-www.mjs         repo 웹 파일 → www/ + esbuild 클라우드 번들 + 스크립트 주입
│   ├── scripts/patch-ios.mjs        Info.plist · 아이콘 · entitlements · pbxproj · apple-sign-in Swift 하드닝
│   ├── assets/appicon-1024.png (RGB·알파 없음) · splash-2732x2732.png
│   ├── www/                         로컬 번들 (index.html + 미디어 + native + cloud js)
│   ├── ios/App/                     Capacitor iOS Xcode 프로젝트 (bundle id · entitlements · icon · splash 준비됨)
│   └── node_modules → 로컬 검증용 심볼릭 링크 (커밋 금지 · .gitignore 포함)
└── .github/workflows/ios-build.yml  Archive → entitlements 주입 → .ipa codesign 검증 → 업로드
```

## 화면 흐름

| 화면 | 내용 |
|---|---|
| `welcome` | **로고 엠블럼**(88px 둥근 사각 · crimson 보더/글로우) + 타이틀 + 인용구 + **Apple로 시작하기**(검정 필·흰 테두리) + **로그인 없이 기기에만 저장하고 시작하기** (EN 첫 화면에만 K-folklore 2줄) — 390×844 한 화면 안에 스크롤 없이 들어옴 |
| `select` | 저승사자 남/여 선택 (한국어는 붓글씨/명조, English 는 세리프 대문자) |
| `main` | 히어로(살아남은 돈·심정지 손실액·ECG) + 심문 접수 양식(물건·가격 칩·내 시급·월급→시급 계산기·이유) |
| `quiz` | 5문항 심문 (저승사자 반응 버블) |
| `verdict` | 점수·판정·조언·노동 환산·냉혈 쿨다운(10초)·점수 내역·**점수 기준 보기**·**결과 이미지 공유 / 카카오톡으로 공유** |
| `outcome` | 생존/승인/심정지 연출(CUT 슬래시 · 심정지 플랫라인: BGM 즉시 정지 → `삐————` 1.1초 뒤 저승사자 사망 선고 보이스 → 대사가 끝나면 BGM을 0.65초 페이드로 부드럽게 재개 · 보이스 재생 실패 시 2.2초 폴백) + **결과 이미지 공유 / 카카오톡으로 공유** |
| `records` | 명부 — **월간 생존 리포트(월 이동 · 집계 · 리포트 이미지 공유)** · 살아남은 돈 · 심정지 손실액 · 방어율 · 영수증 목록(삭제 2탭 확인) |
| `settings` | 담당 저승사자 · **Apple 계정·클라우드 백업** · **언어(한국어/English)** · **표시 통화(₩ 원 / $ USD)** · 내 시급 · 소리 · 장부 비우기 · 안내 |

## 저승사자 보이스 (`assets/voices/`)

- 남/여(`state.reaper` male→`m`, female→`f`) × 한/영(`state.lang` ko/en) × 4상황 = **16개 mp3** (`start|flatline|survive|saved` + `-ko|-en` + `-m|-f`), `state.sound` 켜져 있을 때만 재생 · 이전 보이스는 정지 후 재생 · 실패는 조용히 무시.
- 재생 타이밍: `start` 심문 시작 시 · `flatline` `playFlatline()`에서 `삐————` 1.1초 뒤(BGM 정적 유지 → 대사 종료 후 부드럽게 재개) · `survive` 판정이 `생존(구매 허가)`로 뜰 때 · `saved` `안 삽니다` 생존 결과 화면 진입 시.
- 생성 보이스: KR남 `ko-kr-storyteller-1` · KR여 `ko-kr-storyteller-9` · EN남 `Charon` · EN여 `Kore` → ffmpeg 가공(피치·템포·이퀄·에코·볼륨) → `-ac 1 -ar 24000 -b:a 64k` 경량화.
- `sync-www.mjs` 가 `assets/` 폴더를 통째로 `ios-wrapper/www/assets/` 로 복사한다.

## 이중언어 · 통화

- 첫 실행 시 `navigator.language` 로 자동 선택(ko → 한국어·₩ / 그 외 → English·$), 설정에서 언제든 전환·저장.
- 한국어: 기존 통장심판 문구·붓글씨/명조 그대로 (**저승사자 유래 설명 없음**).
- English: `BANK JUDGMENT` — 전체 UI·5문항·판정·조언·월급→시급 계산기·View scoring criteria·Notice 번역.
  영문 첫 화면·안내에만 K-folklore 2줄:
  *“In Korean folklore, the Jeoseung Saja wears a black horsehair hat (gat) and dark robe (dopo) to guide souls to the afterlife. Here, he puts your impulse buys on trial before your bank flatlines.”*
- 통화: `₩ KRW` / `$ USD` 토글. USD 는 소수점 2자리 입력(예: 39.99) 지원, 영문판 기본 통화 `$`.
- 기록에는 생성 당시 통화(`cur`)를 함께 저장하고, 합계·방어율은 현재 선택한 통화의 기록만 집계.

## Apple 로그인 · 클라우드 백업 (iOS 전용)

- **웹(github.io)**: `window.BankJudgmentCloud` 가 없으므로 Apple 버튼은 “Apple 로그인은 iOS 앱에서 열려요.” 안내만 표시 — 앱은 로컬 전용으로 완전 동작.
- **iOS + Firebase 미설정(placeholder)**: `available:false · configured:false · reason:'notConfigured'` → “클라우드 백업 설정이 아직 완료되지 않았습니다 (Firebase 설정 필요).”
- **iOS + Firebase 설정 완료**: Apple 시트 → Firebase Auth(apple.com) → Firestore REST 로 `users/{uid}`, `users/{uid}/backups/latest · prev` 저장.
  - 저장 시 이전 latest 를 prev 로 회전, checksum 동일하면 생략, 400KB 초과 시 gzip+base64(최대 700KB).
  - 설정 탭: 연결 상태 · 마지막 백업 · **지금 백업** · **백업에서 복원**(latest/prev 선택 시트) · **로그아웃** · **계정 삭제(탈퇴)**(확인 시트 → Apple 재인증 → 문서 3개 삭제 → `deleteUser`).
- **오류 코드 1000**: `patch-ios.mjs` 가 `@capacitor-community/apple-sign-in` `Plugin.swift` 를 하드닝 —
  사용자 취소(`ASAuthorizationError.canceled` = 1001)만 `call.reject("canceled", "canceled")`,
  그 외(1000 포함)는 `call.reject("\(ns.domain):\(ns.code) \(ns.localizedDescription)", "apple-\(ns.code)")`.
  JS `mapAppleError` 는 `canceled/cancel/1001` 만 `cancel` 로 보고, 나머지는 `{code:'apple_error', appleCode, message}` 로 돌려
  토스트·인라인에 `Apple 로그인에 실패했습니다 (코드 1000 · …)` 를 표시한다.

## 공유 카드 · 카카오톡 공유 · 월간 생존 리포트 (v1.1 · 빌드 2)

- **판정 결과(`#view-verdict`) · 최종 결과(`#view-outcome`)**: `결과 이미지 공유` / `Share Result Card` + 한국어 UI 한정 `카카오톡으로 공유` (두 버튼 170×52px, 44px+ · 겹침 0).
- **명부(`#view-records`) 최상단**: `월간 생존 리포트` — `< 2026년 12월 >` 월 이동(46×44px), 지켜낸 돈 · 아낀 노동시간(÷현재 시급, 소수 1자리) · 생존율(지켜낸 돈 ÷ (지켜낸 돈 + 구매 강행)) · 심정지/구매 강행 건수·금액, `리포트 이미지 공유`.
- **카드 이미지**: Canvas 2D 만으로 1080×1350 PNG 생성(외부 라이브러리 없음 · 오프라인 100%). 다크 배경 `#0d0b0d` + 크림슨 비네트 + 얇은 테두리, 상단 `emblem.webp` + 통장심판 로고, 중앙 저승사자 초상 + 판정 도장(생존 · 구제됨 / 심정지 선고 / 구매 허가 / 보류), 품목·금액·점수(/100)·노동시간·저승사자 한 줄 대사, 하단 `App Store · 통장심판`.
- **공유 경로 (3단 폴백)**:
  1. iOS 앱 — `@capacitor/filesystem` `writeFile({ path, data: base64, directory: 'CACHE' })` → `@capacitor/share` `share({ files: [uri] })` → iOS 공유 시트에서 **카카오톡 · 인스타그램 · 스레드 · 사진에 저장 · 파일에 저장** 바로 선택.
  2. 웹 — `navigator.share({ files: [File] })` (지원 시).
  3. 그 외 — `<a download>` 로 PNG 저장.
- **Info.plist**: `NSPhotoLibraryAddUsageDescription` = "심문 결과 카드 이미지를 사진 앨범에 저장할 때 사용합니다." (`patch-ios.mjs` 가 자동 주입 · 없으면 '사진에 저장' 순간 크래시).

### 카카오톡 공유 켜기 (`KAKAO_JS_KEY` 한 줄)

- `index.html` 안 `var KAKAO_JS_KEY = '';` (주석 `카카오톡 공유: developers.kakao.com …` 바로 아래)에 **JavaScript 키**를 넣으면 켜진다. 테스트·임시 주입은 `window.__BJ_KAKAO_JS_KEY` 로도 가능.
- 키가 비어 있으면 `카카오톡으로 공유` 버튼은 "카카오톡 공유는 아직 준비 중이에요. 결과 이미지로 대신 보내 드릴게요." 안내 후 **결과 이미지 공유로 폴백**(버튼이 죽지 않음).
- developers.kakao.com → 애플리케이션 추가(`통장심판`) → **플랫폼 > Web 사이트 도메인** `https://jellyfish1004.github.io` 등록 → **일반 > JavaScript 키** 복사.
- 카드 내용: 제목 `통장심판 · {판정}`, 설명 `{품목} · {금액} · 심문 {점수}점 · 노동 {시간} — {대사}`, 이미지 `https://jellyfish1004.github.io/bank-judgment/icon-512.png`, 링크·버튼 `https://jellyfish1004.github.io/bank-judgment/`.
- 카카오 SDK 는 `https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js` 를 **버튼을 눌렀을 때만** 지연 로드(오프라인·실패 시 위 폴백).

## 빌드 (GitHub Actions)

`.github/workflows/ios-build.yml` — Actions 탭에서 수동 실행(`workflow_dispatch`).
Node 24 → `npm install` → `node scripts/sync-www.mjs` → `npx cap sync ios` → `node scripts/patch-ios.mjs`
→ www/entitlements/Swift 하드닝 확인 → (서명 없이) Archive → **App.entitlements 주입** → `-exportArchive`
→ **`.ipa` `codesign -d --entitlements :-` 로 `com.apple.developer.applesignin` 검증** → 업로드.

## 로컬 검증 (Playwright 390×844)

`/workspace/work/bank-judgment-ios-shots/` — 스크린샷 + `verify-result.json` (**156 checks, 156 passed** · pageerror 0 · 가로 넘침 0 · voices 16개 HTTP 200 · playVoice 트리거 4곳 · flatline 타이밍/BGM 재개).
- `bj-ios-v2-ko-welcome.png` — 한국어 첫 화면 (새 로고 엠블럼 · 390×844 무스크롤)
- `bj-ios-v2-en-welcome.png` — 영문 첫 화면 (엠블럼 + K-folklore · 390×844 무스크롤)
- `bj-ios-apple-login.png` / `bj-ios-en-welcome.png` — 위 스크린샷과 동일 시점(기존 파일명 유지)
- `bj-ios-settings-cloud.png` — 설정 탭 Apple 백업 / 계정 삭제 / 언어·통화 전환
- `bj-ios-error-1000.png` — 오류 코드 1000 안내
