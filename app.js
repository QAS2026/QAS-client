const $ = (id) => document.getElementById(id);
const apiOrigin = document.querySelector('meta[name="qas-api-origin"]').content;

$('login-button').href = new URL('/api/auth/login', apiOrigin).href;
let user = null;
let selectedInstallation = null;
let repositoryPage = 1;
let busy = false;
let repositoryRequest = 0;

function notice(message, kind = '') {
  $('notice').textContent = message;
  $('notice').className = `notice ${kind}`;
  $('notice').hidden = !message;
}
function apiRequest(path, options = {}) {
  return fetch(new URL(path, apiOrigin), { ...options, credentials: 'include', cache: 'no-store' });
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.method && options.method !== 'GET') {
    const csrfResponse = await apiRequest('/api/csrf');
    if (!csrfResponse.ok) throw new Error('보안 토큰을 가져오지 못했습니다. 새로고침해 주세요.');
    const csrf = await csrfResponse.json();
    headers.set(csrf.headerName, csrf.token);
  }
  const response = await apiRequest(path, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || (response.status === 401 ? 'GitHub에 다시 로그인해 주세요.' : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
  }
  return response.status === 204 ? null : response.json();
}
function empty(title, description) {
  const container = document.createElement('div'); container.className = 'empty-state';
  const icon = document.createElement('div'); icon.className = 'empty-icon'; icon.textContent = '⌘';
  const heading = document.createElement('h3'); heading.textContent = title;
  const text = document.createElement('p'); text.textContent = description;
  container.append(icon, heading, text); $('repositories').replaceChildren(container);
}
function renderUser() {
  $('login-button').hidden = true;
  $('signed-in').hidden = false;
  $('signed-user').textContent = `✓ @${user.login} 로그인됨`;
  $('login-description').textContent = '계정 인증이 완료되었습니다. 이제 GitHub App을 설치해 주세요.';
  $('login-step').textContent = '✓'; $('login-step').classList.add('done');
  $('login-status').textContent = '인증 완료';
  $('install-status').textContent = '설치 필요';
  $('install-button').disabled = false;
  $('refresh-button').disabled = false;
  const label = document.createElement('span'); label.textContent = user.login;
  $('account').replaceChildren(label);
  if (user.avatarUrl && new URL(user.avatarUrl).origin === 'https://avatars.githubusercontent.com') {
    const image = document.createElement('img'); image.src = user.avatarUrl; image.alt = ''; $('account').prepend(image);
  }
}
async function loadInstallations() {
  if (busy) return;
  busy = true; $('refresh-button').disabled = true;
  try {
    const installations = await api('/api/github/installations');
    $('installations').replaceChildren();
    $('installations').hidden = installations.length === 0;
    $('connection-badge').textContent = installations.length ? '연결됨' : '설치 대기';
    $('connection-badge').classList.toggle('connected', installations.length > 0);
    $('install-status').textContent = installations.length ? `${installations.length}개 계정 연결됨` : '설치 필요';
    $('install-step').textContent = installations.length ? '✓' : '02';
    $('install-step').classList.toggle('done', installations.length > 0);
    $('install-button').firstChild.textContent = installations.length ? '다른 계정에 설치 ' : 'GitHub App 설치 ';
    if (!installations.length) {
      selectedInstallation = null; $('repo-count').textContent = '0'; $('pagination').hidden = true;
      empty('GitHub App 설치를 기다리고 있어요', '앱을 설치한 뒤 새로고침을 누르면 연결된 저장소를 확인할 수 있습니다.'); return;
    }
    if (!installations.some((item) => item.id === selectedInstallation)) selectedInstallation = installations[0].id;
    for (const installation of installations) {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = `${installation.account}${installation.accountType === 'Organization' ? ' · 조직' : ''}`;
      button.classList.toggle('selected', installation.id === selectedInstallation);
      button.setAttribute('aria-pressed', String(installation.id === selectedInstallation));
      button.addEventListener('click', () => {
        selectedInstallation = installation.id;
        for (const other of $('installations').children) {
          other.classList.toggle('selected', other === button); other.setAttribute('aria-pressed', String(other === button));
        }
        loadRepositories(1);
      });
      $('installations').append(button);
    }
    await loadRepositories(1);
  } catch (error) { notice(error.message, 'error'); empty('연결 정보를 불러오지 못했어요', '다시 로그인하거나 새로고침해 주세요.'); }
  finally { busy = false; $('refresh-button').disabled = false; }
}
async function loadRepositories(page) {
  const requestId = ++repositoryRequest;
  $('pagination').hidden = true;
  empty('저장소를 확인하고 있어요', 'GitHub에서 접근 가능한 저장소를 가져오는 중입니다.');
  try {
    const result = await api(`/api/github/installations/${selectedInstallation}/repositories?page=${page}`);
    if (requestId !== repositoryRequest) return;
    repositoryPage = result.page;
    $('repo-count').textContent = String(result.totalCount);
    if (!result.repositories.length) { empty('접근 가능한 저장소가 없어요', 'GitHub App 설치 설정에서 저장소 선택과 내 계정 권한을 확인해 주세요.'); return; }
    $('repositories').replaceChildren();
    for (const repo of result.repositories) {
      const row = document.createElement('div'); row.className = 'repo-row';
      const icon = document.createElement('span'); icon.className = 'repo-icon'; icon.textContent = '▱';
      const name = document.createElement('a'); name.textContent = repo.fullName;
      const url = new URL(repo.htmlUrl);
      if (url.protocol === 'https:' && url.hostname === 'github.com') { name.href = url.href; name.target = '_blank'; name.rel = 'noopener noreferrer'; }
      const visibility = document.createElement('span'); visibility.className = 'visibility'; visibility.textContent = repo.privateRepository ? 'Private' : 'Public';
      row.append(icon, name, visibility); $('repositories').append(row);
    }
    $('pagination').hidden = result.totalCount <= 30;
    $('page-label').textContent = `${page} / ${Math.ceil(result.totalCount / 30)}`;
    $('previous-page').disabled = page <= 1;
    $('next-page').disabled = page * 30 >= result.totalCount;
  } catch (error) {
    if (requestId !== repositoryRequest) return;
    $('repo-count').textContent = '0'; notice(error.message, 'error'); empty('저장소를 불러오지 못했어요', '잠시 후 다시 시도해 주세요.');
  }
}
$('install-button').addEventListener('click', async () => {
  $('install-button').disabled = true;
  try { const result = await api('/api/github/installations/start', { method: 'POST' }); window.location.assign(result.url); }
  catch (error) { notice(error.message, 'error'); $('install-button').disabled = false; }
});
$('logout-button').addEventListener('click', async () => {
  $('logout-button').disabled = true;
  try { await api('/api/auth/logout', { method: 'POST' }); window.location.replace('/'); }
  catch (error) { notice(error.message, 'error'); $('logout-button').disabled = false; }
});
$('refresh-button').addEventListener('click', () => { notice(''); loadInstallations(); });
$('previous-page').addEventListener('click', () => loadRepositories(repositoryPage - 1));
$('next-page').addEventListener('click', () => loadRepositories(repositoryPage + 1));
async function init() {
  const params = new URLSearchParams(window.location.search);
  const messages = {
    success: ['GitHub App 설치가 확인되었습니다. 저장소를 연결했어요.', 'success'],
    pending: ['조직 관리자에게 설치를 요청했습니다. 승인 후 새로고침해 주세요.', ''],
    'invalid-state': ['설치 요청이 만료되었거나 유효하지 않습니다. 앱 설치를 다시 시작해 주세요.', 'error'],
    failed: ['앱 설치를 완료하지 못했습니다. 다시 시도해 주세요.', 'error'],
    unverified: ['설치 권한을 확인하지 못했습니다. GitHub 재로그인 후 새로고침해 주세요.', 'error']
  };
  const loginErrors = {
    configuration: '현재 GitHub 로그인을 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    credentials: 'GitHub가 Client ID 또는 Client secret을 거부했습니다. 앱 설정값을 확인하고 서버를 재시작해 주세요.',
    redirect: `GitHub에 등록한 Redirect URI를 ${new URL('/login/oauth2/code/github', apiOrigin).href}로 설정해 주세요.`,
    session: '로그인을 시작한 세션을 찾지 못했습니다. 이 화면에서 로그인 버튼을 다시 눌러주세요. 로그인 도중 서버를 재시작하거나 주소를 바꾸면 실패할 수 있습니다.',
    code: 'GitHub 인증 코드가 만료되었거나 이미 사용되었습니다. 로그인 버튼에서 다시 시작해 주세요.',
    email: 'GitHub 계정의 기본 이메일 인증을 완료한 뒤 다시 로그인해 주세요.',
    cancelled: 'GitHub 로그인이 취소되었습니다. 다시 로그인해 주세요.',
    token: 'GitHub 인증 코드의 토큰 교환에 실패했습니다. 앱 인증값과 서버의 GitHub 연결 상태를 확인해 주세요.',
    profile: 'GitHub 사용자 정보를 가져오지 못했습니다. 잠시 후 다시 로그인해 주세요.',
    storage: '회원 정보를 저장하지 못했습니다. MySQL 연결 상태를 확인한 뒤 다시 로그인해 주세요.',
    login: 'GitHub 로그인에 실패했습니다. IntelliJ 실행 창에서 GitHub login failed의 category를 확인해 주세요.'
  };
  if (params.has('authError')) notice(loginErrors[params.get('authError')] || loginErrors.login, 'error');
  else if (messages[params.get('installation')]) notice(...messages[params.get('installation')]);
  if (params.toString()) history.replaceState({}, '', '/');
  try {
    const response = await apiRequest('/api/me');
    if (response.status === 401) return;
    if (!response.ok) throw new Error('로그인 정보를 불러오지 못했습니다.');
    user = await response.json(); renderUser(); await loadInstallations();
  } catch (error) { notice(error.message, 'error'); }
}
init();
