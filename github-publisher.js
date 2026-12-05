const API_ROOT = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 30000;
const APP_FILES = [
  'index.html',
  'styles.css',
  'main.js',
  'nonogram-engine.js',
  'puzzle-validator.js',
  'statistics-engine.js',
  'gameplay.js',
  'workspace-views.js',
  'puzzle-creator.js',
  'settings-feature.js',
  'github-publishing-ui.js',
  'github-publisher.js',
  'offline-support.js',
  'background-engine.js',
  'screensaver.js',
  'adult-content.js',
  'offline-ai.js',
  'service-worker.js',
  'manifest.json',
  'app-icon.svg',
  'locales/en.json',
];

let accessToken = '';
let connectedAccount = null;

function makeError(message, status = 0) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function githubRequest(path, options = {}) {
  if (!accessToken) throw makeError('Connect GitHub before continuing.');
  let response;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method: options.method || 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${accessToken}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (error) {
    throw makeError(error?.name === 'AbortError'
      ? 'GitHub took too long to respond. Try again.'
      : 'GitHub could not be reached. Check your connection and try again.');
  } finally {
    window.clearTimeout(timeout);
  }

  let payload = {};
  try {
    const responseText = await response.text();
    if (responseText) payload = JSON.parse(responseText);
  } catch {
    payload = {};
  }
  if (!response.ok) {
    const message = typeof payload.message === 'string' ? payload.message : 'GitHub rejected the request.';
    throw makeError(message, response.status);
  }
  return payload;
}

export async function connectGitHub(tokenValue) {
  const candidate = String(tokenValue || '').trim();
  if (!candidate) throw makeError('Enter a GitHub token first.');
  accessToken = candidate;
  try {
    const account = await githubRequest('/user');
    const response = await githubRequest('/user/repos?per_page=100&sort=updated&affiliation=owner%2Ccollaborator%2Corganization_member');
    const repositories = Array.isArray(response)
      ? response.filter((repo) => repo && repo.full_name && !repo.archived && !repo.disabled && (repo.permissions?.push === true || repo.permissions?.admin === true))
      : [];
    connectedAccount = { login: String(account.login || ''), avatarUrl: String(account.avatar_url || '') };
    if (!connectedAccount.login) throw makeError('GitHub did not return an account name.');
    return { account: connectedAccount, repositories };
  } catch (error) {
    accessToken = '';
    connectedAccount = null;
    throw error;
  }
}

export function getConnectedAccount() {
  return connectedAccount ? { ...connectedAccount } : null;
}

export function disconnectGitHub() {
  accessToken = '';
  connectedAccount = null;
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function readAppFiles() {
  const files = await Promise.all(APP_FILES.map(async (path) => {
    let response;
    try {
      response = await fetch(new URL(path, import.meta.url), { cache: 'no-store' });
    } catch {
      throw makeError(`Could not read ${path} from this app.`);
    }
    if (!response.ok) throw makeError(`Could not read ${path} from this app.`, response.status);
    let content;
    try {
      content = await response.text();
    } catch {
      throw makeError(`Could not read ${path} from this app.`);
    }
    return { path, content };
  }));
  if (files.length !== new Set(files.map((file) => file.path)).size) {
    throw makeError('The deployment file list contains a duplicate path.');
  }
  return files;
}

function repositoryPath(fullName) {
  const parts = String(fullName || '').split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw makeError('Choose a valid repository.');
  return `/repos/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
}

function branchPath(branch) {
  return String(branch).split('/').map((part) => encodeURIComponent(part)).join('/');
}

async function configurePages(repoPath, branch) {
  const source = { branch, path: '/' };
  try {
    const existing = await githubRequest(`${repoPath}/pages`);
    if (existing.source?.branch === branch && existing.source?.path === '/') return existing;
    return await githubRequest(`${repoPath}/pages`, { method: 'PUT', body: { source } });
  } catch (error) {
    if (error.status !== 404) throw error;
    try {
      return await githubRequest(`${repoPath}/pages`, { method: 'POST', body: { source, build_type: 'legacy' } });
    } catch (createError) {
      if (createError.status !== 409 && createError.status !== 422) throw createError;
      const existing = await githubRequest(`${repoPath}/pages`);
      if (existing.source?.branch === branch && existing.source?.path === '/') return existing;
      return await githubRequest(`${repoPath}/pages`, { method: 'PUT', body: { source } });
    }
  }
}

export async function publishToPages(repository, onProgress = () => {}) {
  if (!accessToken) throw makeError('Connect GitHub before publishing.');
  if (!repository?.full_name) throw makeError('Choose a repository first.');
  const repoPath = repositoryPath(repository.full_name);
  const branch = String(repository.default_branch || 'main').trim();
  if (!branch || branch.includes('\0')) throw makeError('The selected repository has an invalid default branch.');

  onProgress('preparing');
  const files = await readAppFiles();
  onProgress('uploading');

  let currentRef = null;
  try {
    currentRef = await githubRequest(`${repoPath}/git/ref/heads/${branchPath(branch)}`);
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  let baseTree = null;
  let parentSha = null;
  if (currentRef?.object?.sha) {
    parentSha = currentRef.object.sha;
    const parentCommit = await githubRequest(`${repoPath}/git/commits/${encodeURIComponent(parentSha)}`);
    baseTree = parentCommit.tree?.sha || null;
  }

  const blobs = await Promise.all(files.map(async (file) => {
    const blob = await githubRequest(`${repoPath}/git/blobs`, {
      method: 'POST',
      body: { content: encodeBase64(file.content), encoding: 'base64' },
    });
    return { path: file.path, mode: '100644', type: 'blob', sha: blob.sha };
  }));

  onProgress('committing');
  const treePayload = { tree: blobs };
  if (baseTree) treePayload.base_tree = baseTree;
  const tree = await githubRequest(`${repoPath}/git/trees`, { method: 'POST', body: treePayload });
  const commit = await githubRequest(`${repoPath}/git/commits`, {
    method: 'POST',
    body: {
      message: 'Publish Monochrome Nonogram web app',
      tree: tree.sha,
      parents: parentSha ? [parentSha] : [],
    },
  });

  if (currentRef) {
    await githubRequest(`${repoPath}/git/refs/heads/${branchPath(branch)}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    });
  } else {
    await githubRequest(`${repoPath}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha: commit.sha },
    });
  }

  onProgress('configuring');
  const pages = await configurePages(repoPath, branch);
  const owner = repository.full_name.split('/')[0];
  const fallbackUrl = repository.name === `${owner}.github.io`
    ? `https://${owner}.github.io/`
    : `https://${owner}.github.io/${repository.name || repository.full_name.split('/')[1]}/`;
  return {
    url: String(pages.html_url || fallbackUrl),
    branch,
    fileCount: files.length,
    commit: commit.sha,
  };
}

export function getFilesToPublish() {
  return APP_FILES.slice();
}
