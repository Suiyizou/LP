// Loaded only by the forecast viewer. Reuse the current site's existing session.
(() => {
  'use strict';
  const key = 'cargo-planner-auth-token';
  const getToken = () => {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
  };
  const token = getToken();
  const nativeFetch = window.fetch.bind(window);
  const home = '/workbenches';
  const root = document.getElementById('app');
  const en = new URLSearchParams(location.search).get('lang') === 'en';
  const back = document.createElement('a');
  back.className = 'workspace-return';
  back.href = home;
  back.textContent = en ? '← Back to workspace' : '← 返回工作台';
  document.body.prepend(back);
  let leaving = false;
  function exit() {
    if (leaving) return;
    leaving = true;
    document.body.hidden = true;
    location.replace(home);
  }
  if (!token) return exit();
  function current() {
    if (token !== getToken()) exit();
    return !leaving;
  }
  addEventListener('storage', current);
  addEventListener('pageshow', event => {
    if (event.persisted && current()) location.reload();
  });
  addEventListener('pagehide', event => {
    if (event.persisted) document.body.hidden = true;
  });
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || !/^\/forecast\/(?:health|api\/(?:market|research|rates))$/.test(url.pathname)) {
      return nativeFetch(input, init);
    }
    if (!current()) throw new DOMException('Session changed', 'AbortError');
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set('X-Auth-Token', token);
    const response = await nativeFetch(request, {
      headers, redirect: 'error', credentials: 'omit', cache: 'no-store'
    });
    if (response.status === 401 || response.status === 403) exit();
    if (!current()) throw new DOMException('Session changed', 'AbortError');
    return response;
  };
  function unavailable() {
    const message = document.createElement('main');
    message.className = 'wrap';
    message.setAttribute('role', 'alert');
    message.textContent = en ? 'Forecast unavailable. Please refresh to retry.' : '预测暂时无法加载，请刷新重试。';
    root.replaceChildren(message);
  }
  async function verify() {
    if (!current()) return false;
    const response = await nativeFetch('/api/auth/me', {
      headers: { 'X-Auth-Token': token }, redirect: 'error', credentials: 'omit',
      cache: 'no-store', signal: AbortSignal.timeout(12000)
    });
    if (response.status === 401 || response.status === 403) exit();
    if (!response.ok) throw new Error('Session unavailable');
    return current();
  }
  async function start() {
    if (!await verify()) return;
    const script = document.createElement('script');
    script.src = '/forecast/app.js';
    script.onerror = unavailable;
    document.head.append(script);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) verify().catch(exit);
    });
  }
  start().catch(unavailable);
})();
