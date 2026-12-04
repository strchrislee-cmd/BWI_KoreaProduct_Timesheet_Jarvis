# Supabase 서울 이전 런북 (Windows)

> **2026-12-04 완료** — 이 런북 대신 Claude가 Supabase MCP로 옮김(DB에서 DB로 직접 복사). 결과와 확인 내용은 [액션 아이템](./action-items.md)의 "Supabase 서울 이전", [작업 기록 2026-12-04](./worklog/2026-12-04.md). 아래는 옮기기 전에 쓴 안내입니다.

옮기기 전 데이터베이스는 **시드니(ap-southeast-2)** 에 있어서 한국에서 요청할 때마다 시드니까지 다녀옵니다. Supabase는 기존 프로젝트의 지역을 바꿀 수 없어서, **서울(ap-northeast-2)에 새 프로젝트를 만들고 데이터를 옮깁니다.**

- 옛 프로젝트는 그대로 남으므로, 문제가 생기면 Vercel 설정만 되돌리면 원래대로 돌아갑니다(맨 아래 "되돌리기").
- 서버 함수(30분 알림 · AI · 초대)는 이미 서울(icn1)에서 돌고 있어서, DB만 서울로 오면 함수와 DB도 가까워집니다.
- 옮길 것은 **데이터베이스**입니다. AI 키 · Teams 주소 · 서버 알림 키도 DB 안(private)에 있어서 같이 옮겨집니다.
- **게시판 사진**(2026-12-01부터, Supabase Storage)은 이 방법으로 옮겨지지 않습니다. **게시판에 사진을 올리기 전에 이전**하는 것이 가장 쉽습니다. 이미 사진이 있다면 알려 주세요 — 사진 파일을 옮기는 방법을 따로 드립니다. (사진 저장소 설정 `0028`은 1단계에서 새 프로젝트에 같이 만들어집니다.)
- 이 순서는 2026-12-01에 로컬 DB 두 개로 그대로 리허설했습니다(표 30개 행 수 같음, Task 번호 이어짐).

**걸리는 시간**: 준비 · 구조 만들기(1~2단계)는 미리, **기록 멈춤은 3~8단계 약 30분**.

> 비밀번호는 채팅에 보내지 마세요. 아래 명령은 모두 내 PC의 PowerShell에서만 실행합니다.

---

## 0. 준비 (한 번만, 미리)

1. **새 프로젝트**: 서울(Northeast Asia (Seoul))로 만든 것. DB 비밀번호는 비밀번호 관리자 등에 저장.
   - 새 프로젝트 **Project Settings → Infrastructure**에서 Postgres 버전이 **17**인지 확인 (다르면 알려 주세요).
2. **옛 프로젝트 DB 비밀번호**: 모르면 옛 프로젝트 **Project Settings → Database → Reset database password**로 새로 정합니다(앱은 이 비밀번호를 쓰지 않으므로 바꿔도 앱에는 영향 없음).
   - 비밀번호에 `@ : / ? #` 같은 특수문자가 있으면 주소에 넣을 때 문제가 되니, **영문 · 숫자로만** 정하는 것이 편합니다.
3. **PostgreSQL 명령줄 도구 설치** (pg_dump · psql)
   - https://www.postgresql.org/download/windows/ → EDB 설치 프로그램 → **PostgreSQL 17**
   - 설치 구성 요소 화면에서 **Command Line Tools만** 체크 (서버 · pgAdmin · Stack Builder는 해제).
4. **코드 내려받기** (마이그레이션 SQL 파일이 필요)
   - https://github.com/strchrislee-cmd/BWI_KoreaProduct_Timesheet_Jarvis/archive/refs/heads/claude/wizardly-wozniak-og2kdd.zip
   - 다운로드 폴더에 압축 풀기 → `BWI_KoreaProduct_Timesheet_Jarvis-claude-wizardly-wozniak-og2kdd` 폴더가 생깁니다.
   - **이전하는 날, 1단계 직전에 새로 받으세요.** 예전에 받은 압축에는 그 뒤에 생긴 DB 변경(예: 2026-12-01의 `0029_team_news.sql`)이 없어서 새 프로젝트에서 빠집니다. 예전 폴더가 있으면 지우고 다시 받습니다. 받은 뒤 `supabase\migrations` 폴더에 `0029_team_news.sql`이 있는지 확인.
5. **연결 주소 2개** (옛 · 새 프로젝트 각각)
   - 각 프로젝트 대시보드 위쪽 **Connect** → **Session pooler** 의 URI를 복사 (Direct connection이 아니라 **Session pooler**).
   - 모양: `postgresql://postgres.프로젝트ID:[YOUR-PASSWORD]@aws-…-지역.pooler.supabase.com:5432/postgres`
   - `[YOUR-PASSWORD]` 자리에 각 프로젝트의 DB 비밀번호를 넣습니다.

### PowerShell 창 열고 설정 (창을 새로 열 때마다)

```powershell
$env:Path += ";C:\Program Files\PostgreSQL\17\bin"
$env:PGCLIENTENCODING = "UTF8"
cd "$HOME\Downloads\BWI_KoreaProduct_Timesheet_Jarvis-claude-wizardly-wozniak-og2kdd"
$OLD = "옛 프로젝트 Session pooler 주소 (비밀번호 넣은 것)"
$NEW = "새 프로젝트 Session pooler 주소 (비밀번호 넣은 것)"
```

연결 확인 (숫자가 나오면 성공):

```powershell
psql $OLD -X -A -t -c "select count(*) from public.profiles"
psql $NEW -X -A -t -c "select 1"
```

---

## 1. 새 프로젝트에 구조 만들기 (미리 해도 됨)

마이그레이션 파일을 순서대로 실행합니다(0023 서버 알림 일정은 6단계에서 따로).

```powershell
Get-ChildItem supabase\migrations\*.sql | Sort-Object Name | Where-Object { $_.Name -notlike '0023_*' } | ForEach-Object {
  Write-Host "실행: $($_.Name)"
  psql $NEW -X -q -v ON_ERROR_STOP=1 -f $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "여기서 멈췄습니다: $($_.Name)" }
}
```

- `NOTICE: … does not exist, skipping` 같은 줄은 정상입니다.
- 빨간 `ERROR`로 멈추면 그 메시지를 알려 주세요(비밀번호는 빼고).

## 2. 모두에게 알리기 — 기록 멈춤 시작

"지금부터 약 30분간 TeamEmbedded에 기록하지 말아 주세요." 이 뒤에 옛 프로젝트에 적은 내용은 옮겨지지 않습니다.

## 3. 옛 프로젝트에서 데이터 꺼내기

```powershell
pg_dump $OLD --data-only --no-owner --no-privileges --schema=public --schema=private -f data_app.sql
pg_dump $OLD --data-only --no-owner --no-privileges --table=auth.users --table=auth.identities -f data_auth.sql
```

- `circular foreign-key constraints on this table: profiles` 경고는 정상입니다(상위자 연결 때문, 4단계에서 처리됨).
- 로그인 계정(비밀번호 포함)도 `data_auth.sql`로 같이 옮겨집니다. 모두 지금 비밀번호 그대로 씁니다.

## 4. 새 프로젝트에 데이터 넣기

먼저 새 프로젝트의 기본 데이터를 비웁니다. 이 파일은 **사용자가 있는 프로젝트(= 옛 프로젝트)에서는 실행을 거부**하므로 실수로 옛 것을 지울 수 없습니다.

```powershell
psql $NEW -X -v ON_ERROR_STOP=1 -f scripts\region-move\reset_new_data.sql
psql $NEW -X -q -v ON_ERROR_STOP=1 --single-transaction -c "SET session_replication_role = replica" -f data_auth.sql -f data_app.sql
```

- 두 번째 명령은 한 묶음(트랜잭션)이라, 중간에 오류가 나면 아무것도 들어가지 않은 상태로 멈춥니다. 그 경우 오류 메시지를 알려 주세요.

## 5. 확인: 표마다 행 수 비교

```powershell
psql $OLD -X -A -t -f scripts\region-move\count_rows.sql > old_counts.txt
psql $NEW -X -A -t -f scripts\region-move\count_rows.sql > new_counts.txt
Compare-Object (Get-Content old_counts.txt) (Get-Content new_counts.txt)
```

**아무것도 출력되지 않으면 모두 같습니다.** 다른 줄이 나오면 그 내용을 알려 주세요.

## 6. 30분 알림 일정 옮기기

1. **옛 프로젝트** SQL Editor에서 (두 군데서 알림이 가지 않게):
   ```sql
   select cron.unschedule('teamembedded-reminders');
   ```
2. **새 프로젝트**에 일정 만들기:
   ```powershell
   psql $NEW -X -v ON_ERROR_STOP=1 -f supabase\migrations\0023_push_schedule.sql
   ```

## 7. 새 프로젝트 로그인 설정 (대시보드)

옛 프로젝트 화면을 옆에 띄워 놓고 같은 값으로 맞춥니다.

- **Authentication → URL Configuration**: Site URL, Redirect URLs (te.chris0102.com, teamembedded.vercel.app 등)
- **Authentication → Emails → SMTP Settings**: 호스트 · 포트 · 사용자 · 보내는 사람 (비밀번호는 다시 입력)
- **Authentication → Emails → Templates**: 옛 프로젝트에서 고친 적이 있으면 같은 내용으로
- **Authentication → Sign In / Providers**: 이메일 확인 등 옵션을 옛 프로젝트와 같게

## 8. Vercel 환경변수 4개 바꾸기

Vercel → 프로젝트 **teamembedded** → **Settings → Environment Variables** (Production, Preview에도 있으면 같이):

| 이름 | 새 값 (새 프로젝트에서) |
|---|---|
| `VITE_SUPABASE_URL` | Project Settings → Data API의 **Project URL** |
| `SUPABASE_URL` | 위와 같은 값 |
| `VITE_SUPABASE_ANON_KEY` | Project Settings → API Keys: **Legacy** 탭의 `anon` 키 (없으면 **Publishable key**) |
| `SUPABASE_SERVICE_ROLE_KEY` | 같은 화면: **Legacy** 탭의 `service_role` 키 (없으면 **Secret key**) |

값은 Vercel 화면에만 넣고, 채팅에는 보내지 마세요. 어느 종류의 키(Legacy / Publishable · Secret)를 넣었는지만 알려 주세요.

## 9. "배포해주세요"라고 알려 주기 → Claude가 확인

Claude가 다시 배포하고 확인합니다: 새 주소로 연결됐는지, 테스트 계정 로그인, 서버 알림 키, 다음 :00/:30 알림 일정 호출.

## 10. 모두 다시 로그인 — 기록 멈춤 끝

새 프로젝트는 로그인 토큰 키가 달라서 **모두 한 번 로그아웃됩니다. 비밀번호는 그대로**입니다. 서버 알림(웹 푸시) 등록도 그대로 이어집니다.

## 11. 정리

- 내 PC의 `data_app.sql` · `data_auth.sql` · `old_counts.txt` · `new_counts.txt` **삭제** (모든 기록과 계정 정보가 들어 있음).
- PowerShell 기록에 비밀번호가 남지 않게, 창을 닫기 전에 `Clear-History` 후 창 닫기.
- 며칠 써 보고 문제가 없으면 옛 프로젝트를 **Project Settings → General → Pause project**로 멈춥니다(바로 지우지 않기).

---

## 되돌리기 (문제가 생겼을 때)

1. Vercel 환경변수 4개를 **옛 값으로** 되돌리고 "배포해주세요".
2. 옛 프로젝트 SQL Editor에서 `supabase/migrations/0023_push_schedule.sql` 내용을 다시 실행(알림 일정 복구), 새 프로젝트에서는 `select cron.unschedule('teamembedded-reminders');`.
3. 옛 프로젝트의 데이터는 처음부터 손대지 않았으므로 그대로입니다(기록 멈춤 뒤 새 프로젝트에만 적은 내용은 빠짐).
