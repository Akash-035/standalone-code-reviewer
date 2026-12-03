import { createHmac, createPrivateKey, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { reviewPullRequest } from './reviewer.js';
import { createProductRoutes } from './dashboard.js';

const required = [
  'GITHUB_APP_ID',
  'GITHUB_PRIVATE_KEY_BASE64',
  'GITHUB_WEBHOOK_SECRET',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
  'REVIEW_ALLOWED_REPOSITORY_IDS',
];
const config = Object.fromEntries(required.map((name) => [name, process.env[name]?.trim()]));
config.OPENROUTER_FALLBACK_MODEL = process.env.OPENROUTER_FALLBACK_MODEL?.trim();
const missing = required.filter((name) => !config[name]);
const allowedRepositoryIds = new Set(config.REVIEW_ALLOWED_REPOSITORY_IDS?.split(',').map((id) => id.trim()));
let privateKey;
let invalidConfig = null;
if ([...allowedRepositoryIds].some((id) => !/^[1-9]\d*$/.test(id))) {
  invalidConfig = 'REVIEW_ALLOWED_REPOSITORY_IDS must contain comma-separated numeric repository IDs';
}
if (config.GITHUB_APP_ID && !/^\d+$/.test(config.GITHUB_APP_ID)) {
  invalidConfig = 'GITHUB_APP_ID must be numeric';
}
if (config.GITHUB_PRIVATE_KEY_BASE64) {
  try {
    privateKey = createPrivateKey(Buffer.from(config.GITHUB_PRIVATE_KEY_BASE64, 'base64'));
    if (privateKey.asymmetricKeyType !== 'rsa') throw new Error();
  } catch {
    invalidConfig = 'GITHUB_PRIVATE_KEY_BASE64 must contain a base64-encoded RSA private key';
  }
}
config.privateKey = privateKey;

const ready = !missing.length && !invalidConfig;
const maxBodyBytes = 2 * 1024 * 1024;
const active = new Set();
const actions = new Set(['opened', 'reopened', 'synchronize', 'ready_for_review']);
const port = Number(process.env.PORT || 3000);
const productRoutes = createProductRoutes(config, allowedRepositoryIds);

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function verify(body, signature) {
  if (typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', config.GITHUB_WEBHOOK_SECRET).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

async function handle(request, response) {
  if (request.method === 'GET' && request.url === '/health') {
    return send(response, ready ? 200 : 503, { service: 'code-reviewer', ready, missing, invalidConfig });
  }
  if (await productRoutes(request, response)) return;
  if (request.method !== 'POST' || request.url !== '/webhooks/github') {
    return send(response, 404, { error: 'Not found' });
  }
  if (!ready) return send(response, 503, { error: 'Reviewer needs configuration' });

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      response.setHeader('Connection', 'close');
      return send(response, 413, { error: 'Request too large' });
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  if (!verify(body, request.headers['x-hub-signature-256'])) {
    return send(response, 401, { error: 'Invalid signature' });
  }

  const event = request.headers['x-github-event'];
  if (event === 'ping') return send(response, 200, { status: 'ok' });
  if (event !== 'pull_request') return send(response, 200, { status: 'ignored' });

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return send(response, 400, { error: 'Invalid JSON' });
  }
  const pr = payload?.pull_request;
  if (!actions.has(payload?.action) || pr?.draft) return send(response, 200, { status: 'ignored' });
  if (!Number.isSafeInteger(payload.installation?.id) ||
      !Number.isSafeInteger(payload.repository?.id) ||
      !/^[\w.-]+\/[\w.-]+$/.test(payload.repository.full_name) ||
      !Number.isSafeInteger(pr?.number) ||
      !/^[a-f0-9]{40}$/.test(pr?.head?.sha)) {
    return send(response, 400, { error: 'Invalid pull request payload' });
  }
  if (!allowedRepositoryIds.has(String(payload.repository.id)) || pr.head.repo?.id !== payload.repository.id) {
    return send(response, 200, { status: 'ignored' });
  }

  const job = [payload.repository.id, pr.number, pr.head.sha].join('/');
  if (active.has(job)) return send(response, 202, { status: 'already running' });
  if (active.size >= 4) return send(response, 503, { error: 'Reviewer busy' });
  active.add(job);
  send(response, 202, { status: 'accepted' });

  try {
    const result = await reviewPullRequest(config, payload);
    console.log(job, result);
  } catch (error) {
    console.error(job, error.message);
  } finally {
    active.delete(job);
  }
}

createServer((request, response) => {
  handle(request, response).catch(() => {
    if (!response.headersSent && !response.destroyed) {
      send(response, 500, { error: 'Request failed' });
    }
  });
}).listen(port, () => console.log('Code reviewer listening on port ' + port));
