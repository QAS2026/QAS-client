# QAS-client

GitHub 계정과 저장소를 연결하는 QA Studio 화면입니다.

## 로컬 실행

1. [QAS-server](https://github.com/QAS2026/QAS-server)의 README에 따라 MySQL과 GitHub App을 설정하고 서버를 시작합니다. 기본 API 주소는 `http://localhost:8080`입니다.
2. 이 저장소 루트에서 프론트엔드 서버를 실행합니다.

   ```sh
   python3 -m http.server 3000 --bind 127.0.0.1
   ```

3. 브라우저에서 [http://localhost:3000](http://localhost:3000)을 엽니다. 로그인과 GitHub App 설치가 끝나면 이 주소로 돌아옵니다.

브라우저에서는 프론트와 API 모두 `localhost`를 사용합니다. 클라이언트 포트를 바꾸면 서버의 `FRONTEND_BASE_URL`에도 새 클라이언트 주소를 설정합니다. API 주소를 바꾸려면 `index.html`의 `qas-api-origin`과 GitHub App의 Callback / Setup URL을 함께 수정합니다.
