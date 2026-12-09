const $ = (id) => document.getElementById(id);
const apiOrigin = document.querySelector('meta[name="qas-api-origin"]').content;

$('login-button').href = new URL('/api/auth/login', apiOrigin).href;
$('login-button').hidden = false;
let user = null;
let selectedInstallation = null;
let repositoryPage = 1;
let busy = false;
let repositoryRequest = 0;

function notice(message, kind = '') {
  $('notice').textContent = message;
  $('notice').dataset.tone = kind;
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
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `/vendor/lucide/sprite.svg#${name}`);
  svg.append(use);
  return svg;
}

function badge(id, label, tone = 'secondary') {
  const element = $(id);
  element.textContent = label;
  element.dataset.tone = tone;
}

function empty(title, description) {
  $('repository-table').hidden = true;
  $('repository-rows').replaceChildren();
  $('repository-empty-title').textContent = title;
  $('repository-empty-description').textContent = description;
  $('repository-empty').hidden = false;
}

function renderUser() {
  $('signin-actions').hidden = true;
  $('signed-in').hidden = false;
  $('hero').dataset.signedIn = 'true';
  $('workspace-title').textContent = 'GitHub 저장소';
  $('intro-description').textContent = 'GitHub App에 허용한 저장소를 한곳에서 관리하세요.';
  $('connection-guide').hidden = true;
  $('connection').hidden = false;
  $('repository-section').hidden = false;
  $('signed-user').textContent = `@${user.login} 계정으로 로그인했습니다.`;
  $('install-button').disabled = false;
  $('refresh-button').disabled = false;

  const label = document.createElement('span');
  label.textContent = `@${user.login}`;
  const avatarUrl = parseUrl(user.avatarUrl);
  if (avatarUrl?.origin === 'https://avatars.githubusercontent.com') {
    const image = document.createElement('img');
    image.src = avatarUrl.href;
    image.alt = '';
    image.className = 'avatar avatar-xs';
    $('account').replaceChildren(image, label);
  } else {
    $('account').replaceChildren(icon('circle-user-round'), label);
  }
}

function parseUrl(value) {
  try { return new URL(value); }
  catch { return null; }
}

async function loadInstallations() {
  if (busy) return;
  busy = true;
  $('refresh-button').disabled = true;
  badge('install-status', '연결 확인 중', 'azure');

  try {
    const installations = await api('/api/github/installations');
    const connected = installations.length > 0;
    $('installations').replaceChildren();
    $('installations').hidden = !connected;
    $('connection').dataset.connected = String(connected);
    if (!connected) $('connection-details').open = true;
    badge('install-status', connected ? `${installations.length}개 계정 연결됨` : '설치 필요',
      connected ? 'green' : 'yellow');
    $('install-step').replaceChildren(icon(connected ? 'check' : 'plug'));
    $('install-step').classList.toggle('done', connected);
    $('install-button-label').textContent = connected ? '다른 계정에 설치' : 'GitHub App 설치';
    if (!connected) {
      selectedInstallation = null;
      repositoryRequest += 1;
      $('repo-count').textContent = '0';
      $('pagination').hidden = true;
      empty('GitHub App 설치를 기다리고 있어요', '앱을 설치한 뒤 새로고침하면 연결된 저장소가 표시됩니다.');
      return;
    }

    if (!installations.some((item) => item.id === selectedInstallation)) selectedInstallation = installations[0].id;
    for (const installation of installations) {
      const label = `${installation.account}${installation.accountType === 'Organization' ? ' (조직)' : ''}`;
      $('installations').add(new Option(label, String(installation.id)));
    }
    $('installations').value = String(selectedInstallation);
    await loadRepositories(1);
  } catch (error) {
    repositoryRequest += 1;
    $('connection').dataset.connected = 'false';
    badge('install-status', '확인 실패', 'red');
    $('installations').hidden = true;
    $('install-step').replaceChildren(icon('plug'));
    $('install-step').classList.remove('done');
    $('install-button-label').textContent = 'GitHub App 설치';
    $('repo-count').textContent = '0';
    $('pagination').hidden = true;
    notice(error.message, 'error');
    empty('연결 정보를 불러오지 못했어요', '다시 로그인하거나 새로고침해 주세요.');
  } finally {
    busy = false;
    $('refresh-button').disabled = false;
  }
}

function repositoryRow(repo) {
  const row = document.createElement('tr');
  const nameCell = document.createElement('td');
  const nameLayout = document.createElement('div');
  nameLayout.className = 'd-flex align-items-center gap-2 qas-repo-name';
  const url = parseUrl(repo.htmlUrl);
  const safeLink = url?.origin === 'https://github.com';
  const name = document.createElement(safeLink ? 'a' : 'span');
  name.className = 'fw-semibold';
  const separator = repo.fullName.indexOf('/');
  if (separator >= 0) {
    const owner = document.createElement('span');
    owner.className = 'qas-repo-owner';
    owner.textContent = repo.fullName.slice(0, separator + 1);
    name.append(owner, repo.fullName.slice(separator + 1));
  } else {
    name.textContent = repo.fullName;
  }
  if (safeLink) {
    name.href = url.href;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.setAttribute('aria-label', `${repo.fullName} (새 탭에서 열기)`);
  }
  nameLayout.append(icon('book'), name);
  nameCell.append(nameLayout);

  const visibilityCell = document.createElement('td');
  const visibility = document.createElement('span');
  visibility.className = 'qas-visibility';
  visibility.dataset.visibility = repo.privateRepository ? 'private' : 'public';
  visibility.textContent = repo.privateRepository ? '비공개' : '공개';
  visibilityCell.append(visibility);
  row.append(nameCell, visibilityCell);
  return row;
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
    if (!result.repositories.length) {
      empty('접근 가능한 저장소가 없어요', 'GitHub App 설치 설정에서 저장소 선택과 내 계정 권한을 확인해 주세요.');
      return;
    }

    $('repository-rows').replaceChildren(...result.repositories.map(repositoryRow));
    $('repository-empty').hidden = true;
    $('repository-table').hidden = false;
    $('pagination').hidden = result.totalCount <= 30;
    $('page-label').textContent = `${repositoryPage} / ${Math.ceil(result.totalCount / 30)}`;
    $('previous-page').disabled = repositoryPage <= 1;
    $('next-page').disabled = repositoryPage * 30 >= result.totalCount;
  } catch (error) {
    if (requestId !== repositoryRequest) return;
    $('repo-count').textContent = '0';
    notice(error.message, 'error');
    empty('저장소를 불러오지 못했어요', '잠시 후 다시 시도해 주세요.');
  }
}

$('install-button').addEventListener('click', async () => {
  $('install-button').disabled = true;
  try {
    const result = await api('/api/github/installations/start', { method: 'POST' });
    const url = parseUrl(result.url);
    if (url?.origin !== 'https://github.com') throw new Error('GitHub 설치 주소가 올바르지 않습니다.');
    window.location.assign(url.href);
  }
  catch (error) { notice(error.message, 'error'); $('install-button').disabled = false; }
});
$('logout-button').addEventListener('click', async () => {
  $('logout-button').disabled = true;
  try { await api('/api/auth/logout', { method: 'POST' }); window.location.replace('/'); }
  catch (error) { notice(error.message, 'error'); $('logout-button').disabled = false; }
});
$('installations').addEventListener('change', (event) => {
  selectedInstallation = Number(event.currentTarget.value);
  loadRepositories(1);
});
$('check-login-button').addEventListener('click', () => {
  notice('');
  checkProfile();
});
$('refresh-button').addEventListener('click', () => { notice(''); loadInstallations(); });
$('previous-page').addEventListener('click', () => loadRepositories(repositoryPage - 1));
$('next-page').addEventListener('click', () => loadRepositories(repositoryPage + 1));
function init() {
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
  checkProfile();
}

async function checkProfile() {
  const button = $('check-login-button');
  button.disabled = true;
  button.textContent = '확인 중';
  try {
    const response = await apiRequest('/api/me');
    if (response.status === 401) return;
    if (!response.ok) throw new Error('로그인 정보를 불러오지 못했습니다.');
    user = await response.json();
    renderUser();
    await loadInstallations();
  } catch (error) {
    const message = error instanceof TypeError ? 'QAS 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.' : error.message;
    notice(message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '로그인 확인';
  }
}

function setTheme(dark) {
  document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light';
  $('theme-toggle').setAttribute('aria-pressed', String(dark));
}
const themeKey = 'qas-front-theme';
setTheme(localStorage.getItem(themeKey) === 'dark');
$('theme-toggle').addEventListener('click', () => {
  const dark = $('theme-toggle').getAttribute('aria-pressed') === 'false';
  setTheme(dark);
  localStorage.setItem(themeKey, dark ? 'dark' : 'light');
});

init();
