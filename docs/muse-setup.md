# Muse 앱 자동 조회 설정

Meta의 **Muse 앱**(muse.ai 에이전트 앱)의 **주간 사용률과 초기화 시각**, 남은 추가 토큰을 GitHub Actions에서 조회합니다. Muse Code(코딩 도구)와는 다릅니다.

이 기능은 공개 API가 아닌 muse.ai 설정 화면의 내부 호출을 이용합니다. Meta의 사이트 변경·로그인 만료·추가 인증으로 중단될 수 있습니다. 사이트가 배포되면서 내부 호출 이름이 바뀌어도 중계 작업이 공개 스크립트에서 다시 찾아 이어서 동작하도록 만들어 두었습니다.

## 1. 아이폰에서 쿠키 내보내기

Safari 확장 프로그램 [Cookie-Editor](https://apps.apple.com/kr/app/cookie-editor/id6446215341)를 사용합니다. 개발자 이름은 **Christophe Gagnier**입니다. 비슷한 이름의 앱과 구분하세요. 앱을 설치해 한 번 연 뒤, Safari의 확장 프로그램 메뉴(또는 설정 앱 → Safari → 확장 프로그램)에서 켭니다.

1. **Safari 일반 탭**에서 [muse.ai 설정](https://muse.ai/settings)을 열고 로그인합니다. 사용량이 보이는지 확인합니다.
2. 그 페이지에서 Safari 메뉴 → Cookie-Editor를 열고 현재 사이트 접근을 허용합니다.
3. **현재 사이트**의 Export → **JSON**(또는 Header String)으로 복사합니다. 전체 브라우저 쿠키 내보내기는 사용하지 않습니다.

## 2. GitHub에 쿠키 등록하고 조회 확인

1. GitHub 저장소 → Settings → Secrets and variables → Actions → New repository secret.
2. 이름 `MUSE_COOKIE`, 값은 내보낸 JSON 또는 Header String **그대로** 등록합니다.
3. Actions → **Codex·Muse 사용량 중계** → **Run workflow**를 기본 브랜치에서 실행합니다.
4. 대시보드의 Muse 수치를 [muse.ai 설정](https://muse.ai/settings)과 비교합니다.

기본 브랜치가 아닌 브랜치에서 실행하면 **검사 전용**으로 동작해 사용률만 로그에 출력하고 Worker에는 보내지 않습니다. 쿠키·원본 응답·계정 식별자는 어느 경우에도 출력하지 않습니다.

Muse 로그인 쿠키는 사용량 전용 토큰이 아닙니다. **GitHub Secret 입력란에만 직접 등록**하고 코드·PR·채팅에는 붙여넣지 마세요. 중계 작업은 쿠키를 muse.ai에만 보내고, Worker에는 사용률·초기화 시각·플랜 이름·추가 토큰 수 또는 정해진 오류 코드만 보냅니다. JSON 내보내기는 muse.ai 도메인의 유효한 쿠키만 사용합니다.

## 새로고침과 연결 해제

- 갱신 주기와 즉시 조회는 Codex와 같습니다(15분 예약 실행, `GITHUB_TOKEN`이 있으면 새로고침 시 중계 요청).
- 만료: muse.ai 설정 화면이 정상인지 확인한 다음 `MUSE_COOKIE`를 교체하고 중계를 실행합니다.
- 자동 연장: Muse는 로그인 쿠키를 등록하고 약 7일이 지나면 세션을 끝낼 수 있습니다. 중계 작업은 Muse 응답이 새 로그인 쿠키를 주면 `MUSE_COOKIE`에서 만든 키로 암호화해 Actions 캐시에 두고 다음 실행에 씁니다. 저장한 쿠키가 거부되면 `MUSE_COOKIE`로 다시 시도합니다. `MUSE_COOKIE`를 새로 등록하면 예전 캐시는 쓰이지 않습니다.
- 해제: `MUSE_COOKIE` Secret을 삭제하고 중계를 실행합니다. 저장된 이전 Muse 사용량도 미설정 상태로 바뀝니다.
- 다른 계정으로 변경: 먼저 해제를 완료한 다음 새 쿠키를 등록하세요.
