# 단일 실행·버전 버튼·맨 위로·세션 헤더 정리 (2026-12-24)

모드: Scoped feature · 난이도 MEDIUM(STANDARD/medium 상당) · 현재 세션 모델로 직접 구현, 리뷰만 분리.

## 목표와 완료 기준
1. **앱 서버 하나만**: 앱을 다시 실행하면 새 프로세스는 바로 끝나고, 이미 떠 있는 창이 앞으로 온다(숨김·최소화 포함).
2. **버전 버튼**: 사이드바 왼쪽 아래 PREVIEW BETA 뱃지 제거. 데스크톱은 버전을 누르면 업데이트 확인, 결과를 알린다. 웹은 글자만.
3. **맨 위로**: 대화·페이지 세션에서 아래로 내려가면 오른쪽 아래에 버튼. 캔버스는 제외(스크롤이 없음).
4. **세션 헤더**: 버튼 높이·아이콘 크기·간격·테두리를 하나로 맞추고, 도구 | 보기·설정 | 창 제어 순서로 묶는다.

## 유지할 동작
- aria-label·data-* 속성, 원문 접기 버튼과 세션 설정 버튼은 같은 부모 안(e2e).
- 창을 닫으면 숨김(ADR-106), 내부 이름 rhymebook(ADR-062), 답변 생성 중 자동 스크롤.

## 변경 파일
- `apps/desktop/src/main.ts`, `docs/DEVELOPMENT*.md`
- `packages/ui/src/update/VersionButton.tsx`(신규), `UpdateNotice.tsx`, `settings/UpdateSettings.tsx`, `session/Sidebar.tsx`
- `packages/ui/src/chat/ScrollTopButton.tsx`(신규), `ChatNav.tsx`, `ChatPanel.tsx`, `PagePanel.tsx`
- `packages/ui/src/chat/SessionHeader.tsx`와 헤더 버튼들, `views/*`
- `packages/core/src/i18n/locales/*`(5개 언어)

## 검증
typecheck·lint·test, 관련 e2e, 데스크톱/모바일 폭 스크린샷, 독립 리뷰(codex), `package:dir` 빌드 후 두 번 실행해 하나만 뜨는지 확인.
