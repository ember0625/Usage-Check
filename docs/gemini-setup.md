# Gemini 앱 연결

Gemini 앱(구독)의 **5시간·주간 사용률과 초기화 시각**을 Cloudflare가 15분마다 직접 조회해요.
Gemini API/AI Studio, Gemini CLI, Antigravity 사용량과는 달라요.

Gemini 데스크톱 앱과 같은 Google 로그인으로 토큰을 받고, 앱이 쓰는 사용량 조회
(`robinfrontend-pa.googleapis.com`의 `RobinService/GetUsageInfo`)를 불러요.
아이폰 위젯이나 GitHub Actions를 거치지 않아서, 위젯이 백그라운드에서 갱신되지 않아도 값이 계속 새로워져요.

## ⚠️ 먼저 알아 두세요

- **약관:** Google의 공개 API가 아니라 Gemini 앱인 것처럼 조회하는 방식이에요. 읽기만 하지만 Google이 약관 위반으로 볼 수 있어요.
- **토큰 권한:** 이 로그인으로 받는 토큰은 Gemini 사용량 말고도 여러 Google 권한(Gmail·Drive 등)을 받을 수 있는 종류예요.
  - 토큰은 내 Cloudflare 계정의 저장소(Durable Object)에만 있어요.
  - 조회할 때는 필요한 만큼만 권한을 좁혀서 써요. 먼저 `gemini` 권한 하나만 시도하고, Google이 권한이 모자라다고 답할 때만 넓혀요.
  - 대시보드에서 **연결 해제**를 누르면 Google에서도 토큰을 폐기해요.
- **바뀔 수 있음:** 공개되지 않은 주소라서 Google이 바꾸면 갑자기 실패할 수 있어요.

위험을 이해한 경우에만 연결하세요.

## 1. Cloudflare에 Secret 두 개 넣기 (처음 한 번)

Cloudflare → 내 Worker → **Settings → Variables and Secrets → Add**에서 **Secret** 타입으로 두 개를 넣어요.

| 이름 | 값 |
|---|---|
| `GEMINI_CLIENT_ID` | `….apps.googleusercontent.com`으로 끝나는 값 |
| `GEMINI_CLIENT_SECRET` | `GOCSPX-`로 시작하는 값 |

- 이 값은 Gemini 데스크톱 앱에 들어 있는 공개 로그인 클라이언트 값이에요.
- 오픈소스 [gemini-app2api의 oauth-client-defaults.mjs](https://github.com/ShawTim/gemini-app2api/blob/main/src/gateway/oauth-client-defaults.mjs)에 있는 `clientId`, `clientSecret` 값과 같아요.
- 따옴표 없이 값만 넣어 주세요. (이름 줄이나 따옴표가 같이 들어가도 마지막 값만 써요)
- 이 레포에 바로 넣지 않은 이유: GitHub이 이 값을 비밀값으로 보고 공개 레포에 올리는 걸 막아요.

## 2. 대시보드에서 Google 로그인

1. 사이트에 로그인하고 Gemini 카드의 **연결하기**를 눌러요.
2. 새 탭에서 Gemini 구독에 쓰는 Google 계정으로 로그인하고 **허용**을 눌러요.
3. 마지막에 **'사이트에 연결할 수 없음'** 화면이 나오면 정상이에요.
   - 앱이라면 내 컴퓨터(`localhost`)로 돌아가는 단계라서 휴대폰에서는 열리지 않아요.
   - 주소창을 눌러 `http://localhost:8085/?state=…&code=…`로 시작하는 **주소 전체**를 복사해요.
4. 대시보드 탭으로 돌아와 붙여넣고 **연결 완료**를 눌러요.

- 로그인 링크는 15분 동안만 쓸 수 있어요. 오래 걸렸다면 **로그인 페이지 다시 열기**부터 해요.
- 주소의 코드는 한 번만 쓸 수 있어요. 채팅이나 다른 곳에 붙여넣지 마세요.

## 확인

- 연결하면 카드에 5시간·주간 한도가 나와요. 처음 조회는 몇 초 걸릴 수 있어요.
- iOS 위젯도 같은 값을 보여줘요. 위젯 스크립트는 다시 복사하지 않아도 되지만, 예전 아이폰 조회 코드를 지우려면 대시보드 아래 **iOS 위젯**에서 다시 복사해 덮어써 주세요.

## 예전 방식 정리 (선택)

이 방식으로 바꾸면 아래는 더 이상 쓰지 않아요. 지워도 돼요.

- GitHub 레포 → Settings → Secrets and variables → Actions의 `GEMINI_COOKIE` Secret, `GEMINI_QUERY_SIGNATURE` 변수
- Scriptable의 `Gemini-Connection-Check`, `Gemini-WebView-Check` 스크립트

## 문제 해결

| 카드에 보이는 것 | 할 일 |
|---|---|
| 설정 필요 | 1단계의 Secret 두 개를 넣어 주세요. 넣은 뒤 대시보드를 새로고침해요. |
| 토큰 교환 실패: HTTP 400 invalid_grant | 코드가 만료됐거나 이미 썼어요. **로그인 페이지 다시 열기**부터 다시 해요. |
| 토큰 교환 실패: HTTP 401 invalid_client | Secret 값이 틀렸어요. 두 값을 다시 확인해요. |
| 로그인이 만료됐어요 | Google 비밀번호를 바꿨거나 권한을 취소했을 때 생겨요. **다시 연결**을 눌러요. |
| 사용량 조회 거부: HTTP 403 | 이 계정이 이 조회를 허용하지 않는 상태일 수 있어요. 카드 문구를 그대로 알려 주세요. |
| 응답에 한도 숫자가 없어요 | **원본 응답**을 열면 받은 한도 줄(제목·사용률·초기화 시각)만 보여요. 그 내용을 알려 주세요. 토큰이나 계정 정보는 들어 있지 않아요. |
