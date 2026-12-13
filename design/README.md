# 기본 디자인 색 (v1, 2026-12-07)

TeamEmbedded의 **기본 시안**입니다. 앞으로 새 화면이나 버튼을 만들 때 이 폴더를 기준으로 삼습니다.
기준 색은 파랑 **#306EFF**입니다(이전에는 녹색 #2E6B4F).

| 파일 | 내용 |
|---|---|
| `tokens.css` | 색 값. **앱이 실제로 읽습니다**(`src/styles.css`가 `@import`). 여기 값을 바꾸면 앱 전체가 따라 바뀝니다 |
| `tokens.json` | 같은 값을 디자인 도구용 JSON으로 정리한 것. `tokens.css`를 바꾸면 함께 바꿉니다 |
| `index.html` | 미리보기. 브라우저로 열면 색 견본, 버튼 4종, 확인 창, 칩 · 탭 · 링크, 대비표가 보입니다 |

## 1. 색

| 역할 | 토큰 | 값 | 쓰는 곳 |
|---|---|---|---|
| 기준 파랑 | `--te-primary` (blue-500) | `#306EFF` | 저장 · 적용 · 승인 버튼, 선택된 탭, 링크 |
| 진한 파랑 | `--te-primary-hover` (blue-600) | `#1F5BE6` | 파랑 버튼 hover, **연한 파랑 바탕 위 파랑 글자**(수정 버튼, 칩) |
| 더 진한 파랑 | `--te-primary-dark` (blue-700) | `#1848B8` | 흰 글자를 올리는 진한 패널 |
| 연한 파랑 | `--te-tint` (blue-100) | `#DCE7FF` | 보조 패널, 표 머리, 칩 바탕 |
| 아주 연한 파랑 | `--te-tint-light` (blue-50) | `#EEF4FF` | 수정 버튼 바탕, 조용한 버튼 hover |
| 바탕 | `--te-canvas` | `#F4F6FA` | 페이지 바탕 |
| 글자 · 보조 글자 · 선 | `--te-ink` · `--te-muted` · `--te-line` | `#1A1A1A` · `#6B6B6B` · `#E3E7EE` | |
| 빨강 | `--te-danger-50/100/600/700` | `#FEE2E2` · `#FECACA` · `#DC2626` · `#B91C1C` | 삭제 · 거절 · 지우기 |
| 초록 | `--te-success-50/700` | `#DDF3E4` · `#1E6B3A` | 완료 · 성공 표시만 |
| 주황 | `--te-accent` | `#F26B2A` | 경고 · NEW · 미매핑만 |

Tailwind 이름은 처음 컨셉 때 이름을 그대로 둡니다: `sage` = 연한 파랑(`--te-tint`), `sage-light` = 아주 연한 파랑,
`primary-soft` = 진한 파랑(hover). 그래서 코드의 `bg-sage`는 녹색이 아니라 연한 파랑입니다.

프로젝트 · Type · 사람 칩 색(사용자가 고르는 색)과 엑셀 밴드 색(`--color-cat-*`, `--color-band-local`)은 이 토큰과 따로입니다.

## 2. 버튼: 하는 일을 색으로

| 하는 일 | 모양 | 코드 |
|---|---|---|
| 닫기 · 취소 · 나중에 · 건너뛰기 | 회색 글자, 바탕 없음 | `<Button variant="neutral">`, 버튼이 아닌 곳은 `TONE.neutral` |
| 수정 · 일정 잡기 · 되돌리기 | 아주 연한 파랑 바탕 + 진한 파랑 글자 | `variant="edit"` · `TONE.edit` |
| 삭제 · 거절 · 지우기 · 요청 취소 | 연한 빨강 바탕 + 빨강 글자 | `variant="danger"` · `TONE.danger` |
| 메뉴 줄 · 아이콘(휴지통, ×)의 삭제 | 빨강 글자, hover에 연한 빨강 | `TONE.dangerText` |
| 저장 · 적용 · 승인 · 기록 | 파랑 바탕 + 흰 글자 | `<Button>` (기본) |
| 확인 창의 마지막 삭제 | 빨강 바탕 + 흰 글자 | `variant="dangerStrong"` |

한 줄에는 왼쪽부터 **닫기(회색) → 수정(연한 파랑) → 삭제(연한 빨강) → 저장(파랑)** 순서로 둡니다.
크기는 `size="sm"`(작은 버튼)과 기본(`md`) 두 가지입니다.

## 3. 확인 창

지우는 일은 브라우저 확인 창(`confirm()`) 대신 **앱 안 확인 창**으로 묻습니다(`src/components/confirm.tsx`).

```tsx
confirmThen({ title: '이 카드를 삭제할까요?', message: '…', confirm: '카드 삭제' }, () => deleteCard(c))
// 지우는 일이 아니면 tone: 'primary' (파랑 확인 버튼)
const ok = await askConfirm({ title: '…', confirm: '저장', tone: 'primary' })
```

- 제목은 질문으로(“…할까요?”), 내용에는 무엇이 사라지고 무엇이 남는지 적습니다.
- 버튼: 취소(회색, 처음 눌린 상태) · 확인(삭제는 빨강, 그 밖은 파랑). Esc나 바깥을 누르면 취소입니다.
- 되돌리기 쉬운 일(Daily Log 줄 지우기 Ctrl+Z, 숨김 후 되돌리기)은 확인 없이 바로 해도 됩니다.

## 4. 대비 (WCAG)

| 글자 / 바탕 | 대비 | |
|---|---|---|
| 흰 글자 / 기준 파랑 #306EFF | 4.37 : 1 | 굵은 큰 글자 기준(3:1)은 넘고, 작은 글자 기준(4.5:1)에는 조금 모자랍니다 |
| 진한 파랑 #1F5BE6 / 아주 연한 파랑 #EEF4FF | 5.14 : 1 | 수정 버튼 |
| 진한 파랑 #1F5BE6 / 연한 파랑 #DCE7FF | 4.58 : 1 | 칩 |
| 빨강 #B91C1C / 연한 빨강 #FEE2E2 | 5.30 : 1 | 삭제 버튼 |
| 흰 글자 / 빨강 #DC2626 | 4.83 : 1 | 확인 창의 삭제 |
| 보조 글자 #6B6B6B / 흰색 | 5.33 : 1 | 닫기 · 취소 |

기준 파랑을 모든 글자에서 4.5:1 이상으로 맞추려면 `--te-primary`를 `var(--te-blue-600)`으로 바꾸면 됩니다(한 줄).

## 5. 색을 바꾸는 법

1. `design/tokens.css`의 값을 바꿉니다(예: `--te-blue-500`). 투명도를 쓰는 곳 때문에 `--te-primary-rgb` 같은 R, G, B 값도 같이 바꿉니다.
2. `design/tokens.json`도 같은 값으로 바꿉니다.
3. `design/index.html`을 열어 확인하고, 앱은 `npm run dev`로 확인합니다.

R, G, B 값을 쓰는 곳: 유리 패널(`glass-sage`, `glass-dark`), 그림자, 패널 투명도 설정(`src/lib/panelOpacity.ts`가 `--te-tint-rgb`를 읽음),
Daily Log 선택 칸. 브라우저 탭 색(`index.html`의 theme-color)과 아이콘(`public/favicon.svg`)은 값이 직접 들어 있어 따로 바꿉니다.

## 6. 글꼴 · 굵기 (2026-12-14)

앱의 글꼴은 **에이투지체(A2Z) 하나**입니다. 설정에서 고르지 않습니다(예전의 Pretendard · Paperlogy · Freesentation ·
IBM Plex · 고운돋움 · 나눔명조 · 영문 제목 Bricolage는 모두 뺐습니다). 에이투지체에 없는 글자만 Pretendard로 보이고,
시간 · 코드는 JetBrains Mono(고정폭)입니다. 아홉 굵기가 다 들어 있습니다(`src/assets/fonts/fonts.css`, 쓰는 굵기만 내려받음).

| 굵기 | Tailwind | 역할 | 쓰는 곳 |
|---|---|---|---|
| 900 Black | `font-black` | 페이지 제목 · 브랜드 | 각 화면 맨 위 제목(`TITLE_CLASS`), 로그인의 TeamEmbedded · Sign in |
| 800 ExtraBold | `font-extrabold` | 강조 숫자 | 오늘 그래프 가운데 % · 시간, 통계 칸 숫자 |
| 700 Bold | `font-bold` | 카드 · 창 제목 | `Card` 제목, 팝업(`Modal`) 제목, 위키 글 제목 |
| 600 SemiBold | `font-semibold` | 누르는 것 · 이름표 | 버튼, 탭, 칩, 표 머리, 입력 칸 이름(`Field`) |
| 500 Medium | `font-medium` | 지금 값 | 설정 타일의 현재 값, 목록 항목 제목 |
| 400 Regular | `font-normal` | 본문 | 글, 입력 칸, 표 내용 |
| 300 Light | `font-light` | 도움말 | 입력 칸 아래 설명(`Field` hint), 설정 타일의 '눌러서 바꾸기' |
| 200 ExtraLight | `font-extralight` | 큰 시계 | Home 제목 줄 가운데 시계 |
| 100 Thin | `font-thin` | 큰 장식 문장 | 로그인 왼쪽 큰 문장 |

- 한 화면에서 무게 차이로 순서를 보여 줍니다: 제목(900) → 카드 제목(700) → 이름표(600) → 본문(400) → 도움말(300).
- 300 이하는 **큰 글자(24px 이상)나 도움말**에만 씁니다. 작은 본문을 가늘게 하면 유리 바탕 위에서 읽기 어렵습니다.
- 새 화면도 이 표의 역할대로 고릅니다. 굵기를 하나 더 만들지 말고 표에 있는 것을 씁니다.
