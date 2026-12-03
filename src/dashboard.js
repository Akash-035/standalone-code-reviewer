import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dashboard, landing, panel } from './product.js';

const assets = new Map([
  ['/product.css', { body: readFileSync(new URL('./public/product.css', import.meta.url)), type: 'text/css; charset=utf-8' }],
  ['/github-review.jpg', { body: readFileSync(new URL('./public/github-review.jpg', import.meta.url)), type: 'image/jpeg' }],
]);
const loginLifetime = 10 * 60;
const sessionLifetime = 60 * 60;
const randomId = () => randomBytes(32).toString('base64url');

function remember(store, id, value, seconds, limit) {
  for (const [key, entry] of store) {
    if (entry.until <= Date.now()) store.delete(key);
  }
  if (store.size >= limit) store.delete(store.keys().next().value);
  store.set(id, { ...value, until: Date.now() + seconds * 1000 });
}

function cookieValue(request, name) {
  const item = request.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(name + '='));
  const value = item?.slice(name.length + 1);
  return /^[\w-]{43}$/.test(value ?? '') ? value : undefined;
}

function send(response, status, body, type = 'text/html; charset=utf-8') {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

function redirect(response, location, cookies = []) {
  response.writeHead(303, { Location: location, 'Set-Cookie': cookies, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  response.end();
}

class GitHubError extends Error {
  constructor(status) {
    super('GitHub returned HTTP ' + status);
    this.status = status;
  }
}

function github(path, token) {
  return fetch('https://api.github.com' + path, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'codereviewerbyakash',
    },
    signal: AbortSignal.timeout(12_000),
  }).then(async response => {
    if (!response.ok) throw new GitHubError(response.status);
    return { data: await response.json(), links: response.headers.get('link') };
  });
}

async function allPages(path, token, key) {
  let address = new URL('https://api.github.com' + path);
  address.searchParams.set('per_page', '100');
  const entries = [];
  while (address) {
    const { data, links } = await github(address.pathname + address.search, token);
    entries.push(...(key ? data[key] : data));
    const next = links?.match(/<([^>]+)>; rel="next"/)?.[1];
    address = next ? new URL(next) : null;
    if (address && address.origin !== 'https://api.github.com') throw new Error('Unexpected GitHub pagination host');
  }
  return entries;
}

async function visibleRepositories(session, config) {
  const installations = await allPages('/user/installations', session.token, 'installations');
  const repositories = new Map();
  for (const installation of installations) {
    if (String(installation.app_id) !== config.GITHUB_APP_ID || installation.suspended_at) continue;
    const path = '/user/installations/' + installation.id + '/repositories';
    for (const repo of await allPages(path, session.token, 'repositories')) {
      repositories.set(repo.id, repo);
    }
  }
  return [...repositories.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
}

async function recentReviews(repo, token) {
  const [owner, name] = repo.full_name.split('/').map(encodeURIComponent);
  const path = '/repos/' + owner + '/' + name + '/pulls';
  const { data: pulls } = await github(path + '?state=all&sort=updated&direction=desc&per_page=12', token);
  const reviews = [];
  for (let offset = 0; offset < pulls.length; offset += 4) {
    const group = await Promise.all(pulls.slice(offset, offset + 4).map(async pull => {
      const items = await allPages(path + '/' + pull.number + '/reviews', token);
      return items.filter(item => item.user?.login === 'codereviewerbyakash[bot]' &&
          item.body?.startsWith('<!-- standalone-code-reviewer:') && item.submitted_at)
        .map(item => ({
          url: 'https://github.com/' + owner + '/' + name + '/pull/' + pull.number + '#pullrequestreview-' + item.id,
          title: pull.title, number: pull.number, date: item.submitted_at,
        }));
    }));
    reviews.push(...group.flat());
  }
  return reviews.sort((a, b) => b.date.localeCompare(a.date));
}

function oauthConfig() {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  const publicUrl = process.env.PUBLIC_BASE_URL?.trim();
  if (!clientId || !clientSecret || !publicUrl) return null;
  const url = new URL(publicUrl);
  if (url.origin !== publicUrl.replace(/\/$/, '') ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost'))) {
    throw new Error('PUBLIC_BASE_URL must be an HTTPS origin or http://localhost for development');
  }
  return { clientId, clientSecret, origin: url.origin, callback: url.origin + '/auth/github/callback', secure: url.protocol === 'https:' };
}

export function createProductRoutes(config, allowedRepositoryIds) {
  let oauth = null;
  try {
    oauth = oauthConfig();
  } catch (error) {
    console.error(error.message);
  }
  const pending = new Map();
  const sessions = new Map();
  const cookie = (name, value, age) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${oauth?.secure ? '; Secure' : ''}`;
  const signIn = '<a class="button primary" href="/auth/github">Continue with GitHub</a>';

  return async function productRoutes(request, response) {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/') {
      send(response, 200, landing());
      return true;
    }
    const asset = assets.get(url.pathname);
    if (request.method === 'GET' && asset) {
      send(response, 200, asset.body, asset.type);
      return true;
    }
    const dashboardRoute = request.method === 'GET' && ['/dashboard', '/auth/github', '/auth/github/callback'].includes(url.pathname);
    const logoutRoute = request.method === 'POST' && url.pathname === '/auth/logout';
    if (!dashboardRoute && !logoutRoute) return false;
    if (!oauth) {
      send(response, 503, panel('Dashboard unavailable', 'GitHub sign-in is being configured. Reviews remain available directly on your pull requests.'));
      return true;
    }

    const sessionId = cookieValue(request, 'review_session');
    if (logoutRoute) {
      if (request.headers.origin !== oauth.origin) {
        send(response, 403, panel('Sign out blocked', 'Return to the dashboard and try again.'));
        return true;
      }
      sessions.delete(sessionId);
      redirect(response, '/dashboard', [cookie('review_session', '', 0)]);
      return true;
    }

    if (url.pathname === '/auth/github') {
      const state = randomId();
      const verifier = randomId();
      remember(pending, state, { verifier }, loginLifetime, 500);
      const query = new URLSearchParams({
        client_id: oauth.clientId, redirect_uri: oauth.callback, state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256', prompt: 'select_account',
      });
      redirect(response, 'https://github.com/login/oauth/authorize?' + query, [cookie('review_oauth', state, loginLifetime)]);
      return true;
    }

    if (url.pathname === '/auth/github/callback') {
      const state = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      const attempt = pending.get(state);
      response.setHeader('Set-Cookie', cookie('review_oauth', '', 0));
      if (!code || !attempt || attempt.until <= Date.now() || cookieValue(request, 'review_oauth') !== state) {
        send(response, 400, panel('Sign-in session expired', 'Start a new GitHub sign-in from this browser.', signIn));
        return true;
      }
      pending.delete(state);
      try {
        const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: new URLSearchParams({
            client_id: oauth.clientId, client_secret: oauth.clientSecret,
            redirect_uri: oauth.callback, code, code_verifier: attempt.verifier,
          }),
          signal: AbortSignal.timeout(12_000),
        });
        const data = await tokenResponse.json();
        if (!tokenResponse.ok || !data.access_token) throw new Error('GitHub rejected the code exchange');
        const ttl = Number.isFinite(data.expires_in) && data.expires_in > 0 ? Math.min(data.expires_in, sessionLifetime) : sessionLifetime;
        const id = randomId();
        sessions.delete(sessionId);
        remember(sessions, id, { token: data.access_token }, ttl, 1000);
        redirect(response, '/dashboard', [cookie('review_oauth', '', 0), cookie('review_session', id, ttl)]);
      } catch {
        send(response, 502, panel('Sign-in failed', 'GitHub could not complete sign-in. Please try again.', signIn));
      }
      return true;
    }

    const session = sessions.get(sessionId);
    if (!session || session.until <= Date.now()) {
      sessions.delete(sessionId);
      send(response, 200, panel('Review usage', 'Sign in with GitHub to see your connected repositories and recent bot reviews.', signIn));
      return true;
    }

    try {
      const [{ data: user }, repositories] = await Promise.all([github('/user', session.token), visibleRepositories(session, config)]);
      const repoId = url.searchParams.get('repo');
      const selected = repoId ? repositories.find(repo => String(repo.id) === repoId) : repositories[0];
      if (repoId && !selected) {
        send(response, 404, panel('Repository unavailable', 'Choose a repository from your usage dashboard.', '<a class="button secondary" href="/dashboard">Back to dashboard</a>'));
        return true;
      }
      const reviews = selected ? await recentReviews(selected, session.token) : [];
      send(response, 200, dashboard(user, repositories, selected, allowedRepositoryIds.has(String(selected?.id)), reviews));
    } catch (error) {
      if (error instanceof GitHubError && error.status === 401) {
        sessions.delete(sessionId);
        redirect(response, '/dashboard', [cookie('review_session', '', 0)]);
      } else {
        send(response, 502, panel('Usage temporarily unavailable', 'The dashboard could not load recent reviews from GitHub. Try again shortly.'));
      }
    }
    return true;
  };
}
