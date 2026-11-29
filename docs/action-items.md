# 액션 아이템

요청은 받았지만 아직 작업하지 않은 일입니다. 작업하면 그날 작업 기록(`docs/worklog/`)에 옮기고 여기서 지웁니다.
(C1–C4는 2026-11-26 3차, D1–D4는 같은 날 4차에 반영: [작업 기록](./worklog/2026-11-26.md). E1 배치 편집 밀어내기는 2026-11-28에 취소)

## 2026-11-28 0단계: 정리와 구조 개편

전체 관리 프로그램으로 가는 첫 단계. 순서대로 (A) 정리 → (B) Kanban 결정 반영 → (C) 구조 개편, 묶음마다 테스트·배포.

### A. 정리 — 2026-11-28 반영([작업 기록](./worklog/2026-11-28.md))

### B. Daily Kanban 개편 — 2026-11-28 반영([작업 기록](./worklog/2026-11-28.md) 2차)
(이어서 3차: Doing 영역·칸반리스트 영역, 이동 이유, Wait → Hold, 기간 영역, 사용 설명서. 0015 실행·배포 완료. 4차: 카드 세 줄, Flow Project 색, 지난 날짜 이동, 카드 상세, 도움말 닫기. 5차: Daily Log 흰 바탕·Project 칩·근무 시간 ±30분 — 배포 완료)

### C. 구조 개편 — 2026-11-28 반영([작업 기록](./worklog/2026-11-28.md) 6차, [로드맵](./roadmap.md))
- **C4 (선택, 대시보드 작업 필요)** 시험용 DB: Supabase 두 번째 프로젝트에서 DB 변경을 운영 전에 시험 — 보류.

## 1단계 · 2단계 — 2026-11-28~29 개발 ([로드맵](./roadmap.md), [작업 기록](./worklog/2026-11-28.md) 7·8차)
- `0016_project_hub.sql` → `0017_pm.sql` 실행 · 배포 완료(2026-11-29).
- 남은 일(선택): 관리자가 관리 → Teams 알림에 팀 채널 Workflows 주소 등록 후 시험 메시지.

## Home 위젯 · Leave 팀원 · Non-Work — 2026-11-29 개발 ([작업 기록](./worklog/2026-11-29.md))
- 운영 반영 전: Supabase에서 `0018_team_leave_nonwork.sql` 실행.
- Group Timesheet는 꺼 둠(`src/lib/features.ts`). 다시 쓰려면 `GROUP_TIMESHEET = true`.
- 새 주소 bwiembedded.chris0102.com: Vercel 추가 · APP_URL 변경 완료. 남은 일 — Cloudflare에 CNAME `bwiembedded` → `93f216db6ee839a6.vercel-dns-017.com`(DNS only), Supabase Redirect URLs에 `https://bwiembedded.chris0102.com/**` ([작업 기록](./worklog/2026-11-29.md) 2).

## 그 다음 (후보, 로드맵)
- 위키와 설계 규칙 · 체크리스트, 위키 질문 창구, 해시태그, Obsidian 연동, Wrike 읽기 전용, FMEA 조치 추적, 활동 피드.
