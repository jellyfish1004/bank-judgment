# 🍎 통장심판 (BANK JUDGMENT) iOS 1.0 — 출시 체크리스트

> 번들 ID `com.anna.bankjudgment` · 버전 `1.0.0` · 현재 무료 앱 **한국 ₩0 / 미국 $0** (175개국 · 2027-01-01 전환) · iPhone 전용 · 세로
> 이 문서는 **사람이 직접 해야 하는 남은 수동 단계**만 모아 둔 것입니다. 코드·아이콘·워크플로 초안은 모두 이 폴더에 준비되어 있습니다.

---

## 0. 이 키트에 이미 준비된 것 (완료)

- [x] `index.html` — 한/영 이중언어 1.0 (`navigator.language` 자동 감지 + 설정 탭 `한국어 / English` 전환, 44px+)
  - 한국어: 기존 통장심판 톤 그대로, **저승사자 유래 설명 없음**
  - English: `BANK JUDGMENT` 전체 번역 + 영문 첫 화면·안내에만 K-folklore 2줄 (Jeoseung Saja · gat · dopo)
  - 표시 통화 `₩ KRW` / `$ USD` 토글 (EN 기본 `$`, KO 기본 `₩`, 월급→시급 계산기·칩·입력 모두 통화 반영)
- [x] 첫 화면: 검정 필·흰 테두리 **`Apple로 시작하기`**(`Sign in with Apple`) + **`로그인 없이 기기에만 저장하고 시작하기`** 링크 (App Store 5.1.1(v))
- [x] 설정 탭 **Apple 계정 · 클라우드 백업**: 연결 상태 · `지금 백업` · `백업에서 복원` · `로그아웃` · **`계정 삭제(탈퇴)`**(확인 시트 → Apple 재인증 → Firestore 3문서 + Auth 계정 삭제)
- [x] 오류 코드 **1000**(`ASAuthorizationError.unknown`)을 `cancel` 로 삼키지 않음 — Swift(`apple-<code>` 전달) + JS(`apple_error`, 코드·메시지 토스트/인라인 안내)
- [x] `ios-wrapper/cloud/bankjudgment-cloud.src.js` → `www/bankjudgment-cloud.js` (esbuild 번들 완료 · Firebase 설정은 **placeholder**, 미설정이면 안전하게 로컬 전용 동작)
- [x] 아이콘 1024×1024 **RGB(알파 없음)** — `ios-wrapper/assets/appicon-1024.png` (+ `icon-512.png`, `apple-touch-icon.png`, 스플래시 2732²)
- [x] Capacitor iOS 프로젝트 — `ios-wrapper/ios/App` (bundle id `com.anna.bankjudgment`, `App.entitlements` applesignin, MARKETING_VERSION 1.0.0, Dark, 세로 전용)
- [x] `.github/workflows/ios-build.yml` — 아카이브 직후 `App.entitlements` 주입 → **서명된 .ipa `codesign -d --entitlements :-` 검증** → 통과해야만 업로드
- [x] `privacy.html` · `support.html` 초안 (문의 메일은 placeholder — 배포 전 교체)
- [x] Playwright 390×844 전수 검증 **126/126 통과** (`work/bank-judgment-ios-shots/verify-result.json`) + 스크린샷 3장

---

## 1. Apple Developer Portal (developer.apple.com → Certificates, IDs & Profiles)

1. [ ] **Identifiers → App IDs → +** 로 새 App ID 생성
   - Description: `통장심판` · Bundle ID: **Explicit `com.anna.bankjudgment`**
2. [ ] Capabilities 에서 **Sign In with Apple** 체크 → Save
   - (다른 capability 는 필요 없음: Push·IAP 등 없음. 인앱결제 없음)
3. [ ] (확인만) 팀 ID `APPLE_TEAM_ID` 시크릿이 기존과 같은 팀인지 확인 — 기존 소통·무제·LIFE 빌드에 쓰는 팀 그대로

> 참고: 클라우드 서명(기본)에서는 Xcode 가 위 App ID 와 capability 를 보고 Sign in with Apple 프로파일을 자동 생성합니다.

---

## 2. Firebase — 클라우드 백업 켜기 (프로젝트 `bank-judgment-app`)

> ⚠ **미설정 상태로 두면**: 앱은 로컬 전용으로 완벽히 동작하지만, 첫 화면의 `Apple로 시작하기` 를 누르면 “클라우드 백업 설정이 아직 완료되지 않았습니다 (Firebase 설정 필요)” 안내가 뜹니다.
> **심사 제출 전에 이 2단계를 끝내는 것을 권장**합니다(작동하는 Sign in with Apple 버튼으로 심사). 시간이 없어 미설정으로 제출한다면 그 문구가 심사자에게 보이므로, `ios-wrapper/cloud/bankjudgment-cloud.src.js` 의 placeholder 대신 **Apple 로그인 버튼을 숨기는 선택**도 가능합니다(메인 에이전트 문의).

1. [ ] **Firebase 콘솔 → 프로젝트 추가** → 이름 `bank-judgment-app` → Google Analytics 는 꺼도 됨
2. [ ] **빌드 → Authentication → 시작하기 → Sign-in method → Apple** 공급자 사용 설정
   - (네이티브 Sign in with Apple 은 Service ID·키가 필요 없습니다. Apple 제공자만 Enabled)
3. [ ] **빌드 → Firestore Database → 데이터베이스 만들기**
   - 위치 **서울 `asia-northeast3`** · 프로덕션 모드
   - **규칙** 탭에 `ios-wrapper/cloud/firestore.rules` 내용을 붙여넣고 **게시**
4. [ ] **프로젝트 설정 → 내 앱 → 앱 추가 → 웹(`</>`)** → 앱 이름 `bank-judgment-web` → **구성 값 복사**
5. [ ] `ios-wrapper/cloud/bankjudgment-cloud.src.js` 상단의 `FIREBASE_CONFIG` 에 붙여넣기
   ```js
   const FIREBASE_CONFIG = {
     apiKey: 'AIza…',                         // ← 복사한 값
     authDomain: 'bank-judgment-app.firebaseapp.com',
     projectId: 'bank-judgment-app',
     storageBucket: 'bank-judgment-app.firebasestorage.app',
     messagingSenderId: '1234567890',          // ← 복사한 값
     appId: '1:1234567890:web:abcdef…'         // ← 복사한 값
   };
   ```
   - `REPLACE_…` 가 하나라도 남아 있으면 미설정(로컬 전용) 으로 동작합니다.
   - 번들(`www/bankjudgment-cloud.js`)은 워크플로의 `sync-www.mjs` 가 빌드 때마다 esbuild 로 다시 만듭니다(로컬 재빌드 불필요).
6. [ ] (선택) 로컬 확인: `cd ios-wrapper && npm install && npm run sync:www` → `www/bankjudgment-cloud.js` 안에 새 `apiKey` 가 들어갔는지 확인

---

## 3. GitHub 저장소 · 워크플로 실행

1. [ ] 저장소(제안: 기존 웹 배포 저장소 `jellyfish1004/bank-judgment`) 루트에 이 폴더 내용을 그대로 올립니다
   - 루트: `index.html`, `reaper-*.png`, `bgm.mp3`, `cut.mp3`, `flatline.mp3`, `icon-512.png`, `apple-touch-icon.png`, `privacy.html`, `support.html`
   - `ios-wrapper/` (node_modules 제외 — `.gitignore` 처리됨) · `.github/workflows/ios-build.yml` · `appstore/`
   - ⚠ `ios-wrapper/node_modules` 는 로컬 검증용 심볼릭 링크입니다 — **커밋하지 마세요**(`.gitignore` 에 `node_modules` 포함)
2. [ ] GitHub Secrets 확인(Settings → Secrets and variables → Actions) — 기존과 동일
   - `ASC_KEY_ID` · `ASC_ISSUER_ID` · `ASC_PRIVATE_KEY` · `APPLE_TEAM_ID`
3. [ ] **Actions → iOS Build & Upload → Run workflow**
   - `upload`: ✅ (끄면 .ipa 아티팩트만 생성) · `build_number`: 비우면 실행 번호
   - 흐름: `npm install` → `sync-www` → `cap sync ios` → `patch-ios` → www/entitlements/Swift 하드닝 확인 → 아카이브 → **entitlements 주입** → .ipa export → **`codesign -d --entitlements :-` 로 `com.apple.developer.applesignin` 검증** → 업로드
4. [ ] 실행 로그에서 `✓ com.apple.developer.applesignin entitlement 확인 완료` 확인
5. [ ] App Store Connect 에서 빌드 처리(processing) 완료(보통 5~30분) 대기

---

## 4. App Store Connect (appstoreconnect.apple.com)

1. [ ] **Agreements, Tax, and Banking** — 2027-01-01 무료 전환 결정으로 무료 앱은 유료 앱 계약·세금 양식 없이 배포 (한국 세금 양식 제출 안 함)
2. [ ] **My Apps → + → New App**
   - Platform: iOS · Name: **`통장심판`**(한국어 기본 언어. 미국 스토어용 이름은 아래 로컬라이제이션에 `BANK JUDGMENT`)
   - Primary Language: Korean · Bundle ID: **`com.anna.bankjudgment`** · SKU: `bankjudgment-ios-001`
3. [ ] **가격 및 판매 가능 여부 (Pricing)**
   - **무료: 한국 ₩0 / 미국 $0 · 175개국** (2027-01-01 Price Schedule 무료 전환 완료 — baseTerritory KOR, 한국 무료 price point `100000` 수동 + 나머지 174개국 자동 0원. 기존 수동 한국 ₩3,300 · 미국 $1.99 제거됨)
   - 판매 국가: 한국 · 미국(필요 시 더 추가) · 앱 배포: App Store
4. [ ] **앱 정보 → 카테고리 / 연령 등급**
   - 카테고리: **금융(Finance)** (또는 유틸리티) · 콘텐츠 등급: 4+ (폭력·성·도박 등 없음)
5. [ ] **앱 개인정보 보호(App Privacy)**
   - 추적(Tracking) 없음 · **수집 정보**:
     - `사용자 ID(User ID)` — 연결됨, 앱 기능, Apple 로그인(Firebase Auth UID)으로 클라우드 백업 식별
     - `기타 사용자 콘텐츠(Other User Content)` — 연결됨, 앱 기능, 백업된 명부(물건 이름·가격·이유·점수)
   - **이메일·이름·연락처·위치·결제정보·광고 식별자 수집 없음** (Apple 로그인에서도 email/name scope 미요청)
   - Firebase 를 채우지 않았다면 “데이터 수집 안 함”으로 표기 가능하나, 채우는 경우 위 2개를 표기
6. [ ] **지원 URL · 개인정보 처리방침 URL**
   - 개인정보 처리방침: `https://jellyfish1004.github.io/bank-judgment/privacy.html`
   - 지원: `https://jellyfish1004.github.io/bank-judgment/support.html`
   - ⚠ 두 파일의 **문의 메일 `support@bank-judgment.app` 은 placeholder** 입니다 — 배포 전에 실제 문의 메일함으로 바꾸거나, 기존 지원 메일 주소로 교체해 주세요(개인 이메일·본명 노출 금지 원칙 유지).
   - ⚠ 이 페이지들을 웹 저장소에도 함께 올려 위 URL 이 열리게 하세요.
7. [ ] **앱 설명문·키워드·프로모션 문구** — `appstore/APP-STORE-METADATA.md` 초안 복사 (한국어/영어)
8. [ ] **스크린샷** — 6.7"/6.9" iPhone 필수(1290×2796 또는 1320×2868)
   - 최소 구성 제안: ① 첫 화면(Apple 로그인, `bj-ios-apple-login.png` 참고) ② 심문 화면 ③ 판정 화면 ④ 영문 첫 화면 ⑤ 설정(백업/언어)
   - 기존 웹 스크린샷(`work/sobicut-shots/sobicut-*.png`, 390×844 → 2x 780×1688)은 크기가 작으니 1290×2796 프레임으로 다시 캡처해 올리세요.
9. [ ] **심사 메모(App Review Notes)** — `appstore/APP-STORE-METADATA.md` 의 “App Review Notes” 그대로
   - Apple 로그인은 **선택**(로그인 없이도 전체 기능) · **계정 삭제(탈퇴)** 는 설정 → Apple 계정 · 클라우드 백업 → 계정 삭제(탈퇴)에서 즉시 가능 · 실제 결제를 차단하지 않는 보조 도구 · 무료 앱(인앱결제 없음) · 신규 계정 로그인 정보 불필요
10. [ ] **빌드 선택** — 처리 완료된 1.0.0 (빌드 번호 = 워크플로 실행 번호) 선택 → **심사 제출(Submit for Review)**

---

## 5. 제출 직전 최종 확인 (30초)

- [ ] 첫 화면에 `Apple로 시작하기`(검정 필·흰 테두리) + `로그인 없이 기기에만 저장하고 시작하기` 링크가 보임
- [ ] 설정 탭에 `Apple 계정 · 클라우드 백업`(연결 상태 · 지금 백업 · 백업에서 복원 · 로그아웃 · 계정 삭제(탈퇴)) + `언어(한국어/English)` + `표시 통화(₩ 원 / $ USD)` 가 보임
- [ ] 한국어 화면에 Jeoseung Saja 유래 설명이 **없음** / English 첫 화면에만 K-folklore 2줄이 **있음**
- [ ] Firebase 를 채웠다면 실제 기기에서 Apple 로그인 → 설정에 “Apple 계정으로 연결됨 · 마지막 백업” 확인, 계정 삭제(탈퇴) 후 재로그인 가능 확인
- [ ] Firebase 미설정이면 Apple 버튼이 “설정이 아직 완료되지 않았습니다” 안내만 띄움 — 이 상태로 제출할지 **사용자 확인**
- [ ] 본명·개인 이메일이 앱·페이지·메타데이터에 없음

---

## 6. 알려진 제약 · 참고

| 항목 | 내용 |
|---|---|
| Firebase placeholder | `ios-wrapper/cloud/bankjudgment-cloud.src.js` — 설정 전에는 `available:false, reason:'notConfigured'` 로 앱이 로컬 전용 동작 |
| 클라우드 백엔드 | Firebase Auth(Apple) + Firestore REST (서울 `asia-northeast3`) · 문서 `users/{uid}`, `users/{uid}/backups/latest·prev` |
| 백업 내용 | 명부 영수증·담당 저승사자·시급/월급/시간·소리 설정 (언어/통화는 표시 설정이라 복원 시 기기 값 유지) |
| 무료/유료 | 무료 앱(₩0 / $0 · 175개국) · 인앱결제·구독 없음 · 광고·분석 없음 |
| 이 키트에서 하지 않은 것 | App Store 제출, 결제, GitHub 푸시·워크플로 실행, Firebase/Apple 포털 실제 등록 |
