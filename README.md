# 학교 특강 신청 · Vercel 버전

기존 Apps Script 프로젝트와 별도로 만든 웹앱입니다. **이 폴더만 Vercel 프로젝트로 배포합니다.**

- 화면·서버: Vite + Hono / Vercel Node.js Functions.
- 로그인: Google OAuth, 같은 탭에서 인증 후 복귀. 일회용 코드 붙여 넣기 없음.
- 데이터: Google Sheets. Admins에 등록된 활성 계정만 관리자.
- 메일: 운영자 Gmail SMTP + 앱 비밀번호. 승인 후 서버에서 발송.
- 동시 처리·세션: Upstash Redis. 학생 정보·신청·메일 이력의 원본은 시트.

**처음에는 [설정과배포.md](./설정과배포.md)를 순서대로 진행하세요.**

## 실행 명령

```powershell
bun install --frozen-lockfile
Copy-Item .env.example .env.local
# .env.local에 실제 설정값을 입력한 뒤 실행합니다.
bun run sheets:init
bun run dev
```

브라우저에서 http://localhost:3000을 엽니다. 실제 외부 서비스 없이 화면과 업무 흐름만 시험하려면 아래 로컬 테스트를 실행하세요.

```powershell
bun run typecheck
bun run check
bun run test
bun run build
bun run test:e2e
```

브라우저 테스트는 모의 Google 인증 제공자와 메모리 저장소를 연결하며, 배포 앱에는 그 인증 경로가 포함되지 않습니다. Playwright의 Chromium 또는 Windows Edge가 필요합니다. 다른 브라우저 실행 파일은 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 환경변수로 지정합니다.

## 폴더

- api/index.ts: Vercel Node 함수 진입점.
- src/server/: 인증·권한·신청·메일·시트·공유 잠금.
- src/client/: 기존 구조를 유지한 학생·교사 화면.
- scripts/setup.ts: 시트 생성·샘플 특강 추가. 기존 데이터 삭제 없음.
- scripts/lock.ts: 중단된 쓰기 잠금 점검·수동 해제.
- tests/: 업무 규칙과 HTTP 인증·권한 테스트.
- docs/qa/: 로컬 브라우저 실행 결과와 캡처.

.env.local과 서비스 계정 JSON·앱 비밀번호는 업로드하지 마세요. 설정은 Vercel 환경변수에 넣습니다.
