// The Neon SDK uses global fetch. Scope native HTTP to exact account endpoints.
// Cookies stay in Android's CookieManager. Only JSON is returned to the WebView.
const origin = 'https://crime-prediction-india.vercel.app';
const routes = {
  GET: /^\/(neon-auth\/(get-session|token)|neon-api\/watchlist)$/,
  POST: /^\/(neon-auth\/(sign-in\/email|sign-up\/email|sign-out)|neon-api\/(watchlist|ai\/brief))$/,
  DELETE: /^\/neon-api\/watchlist\/[1-9]\d*$/,
};

export function accountFetch(browserFetch, nativeRequest) {
  return async function fetchAccount(input, options = {}) {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    const method = (options.method || input.method || 'GET').toUpperCase();
    if (url.origin !== origin || url.username || url.password || !routes[method]?.test(url.pathname)) {
      return browserFetch(input, options);
    }
    const req = new Request(input, options);
    if (req.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const headers = { Accept: 'application/json' };
    for (const name of ['Authorization', 'X-Neon-Client-Info']) {
      if (req.headers.has(name)) headers[name] = req.headers.get(name);
    }
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    const response = await nativeRequest({
      url: url.href, method, headers,
      data: method === 'POST' ? JSON.parse((await req.text()) || '{}') : undefined,
      connectTimeout: 10000, readTimeout: 20000, disableRedirects: true,
    });
    if (req.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (response.status >= 300 && response.status < 400) throw new Error('Unexpected account redirect.');
    const body = response.status === 204 ? null : JSON.stringify(response.data ?? null);
    return new Response(body, { status: response.status, headers: { 'Content-Type': 'application/json' } });
  };
}
