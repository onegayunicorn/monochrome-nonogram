import { connectGitHub, disconnectGitHub, getFilesToPublish, publishToPages } from './github-publisher.js';

const $ = (id) => document.getElementById(id);

export function createGitHubPublishingUI(options) {
  const { t, showNotice } = options;
  let repositories = [];

  function setStatus(message, kind = '') {
    const node = $('publishStatus');
    node.textContent = message;
    node.classList.toggle('is-error', kind === 'error');
    node.classList.toggle('is-success', kind === 'success');
  }

  function renderFiles() {
    const list = $('deployFileList');
    list.replaceChildren();
    for (const path of getFilesToPublish()) {
      const item = document.createElement('li');
      item.textContent = path;
      list.append(item);
    }
  }

  function renderRepositories(items) {
    repositories = items;
    const select = $('repositorySelect');
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('publisher.chooseRepository');
    select.append(placeholder);
    for (const repository of repositories) {
      const option = document.createElement('option');
      option.value = repository.full_name;
      option.textContent = t('publisher.repoLabel', { name: repository.full_name, branch: repository.default_branch || 'main' });
      select.append(option);
    }
    $('repositoryPanel').hidden = false;
    $('pagesResult').hidden = true;
    select.disabled = false;
    $('publishButton').disabled = true;
    if (!repositories.length) setStatus(t('publisher.emptyRepos'), 'error');
  }

  async function connect(event) {
    event.preventDefault();
    const tokenInput = $('githubToken');
    const button = $('githubConnectButton');
    const label = button.querySelector('span');
    button.disabled = true;
    label.textContent = t('publisher.connecting');
    try {
      const result = await connectGitHub(tokenInput.value);
      tokenInput.value = '';
      $('githubAccountLabel').textContent = t('publisher.connectedAs', { login: result.account.login });
      $('githubAccountRow').hidden = false;
      renderRepositories(result.repositories);
      if (result.repositories.length) setStatus('', '');
      else showNotice(t('publisher.emptyRepos'), 'error');
    } catch (error) {
      tokenInput.value = '';
      repositories = [];
      $('githubAccountRow').hidden = true;
      $('repositoryPanel').hidden = true;
      $('publishButton').disabled = true;
      showNotice(`${t('publisher.connectError')} ${error?.message || ''}`.trim(), 'error');
    } finally {
      button.disabled = false;
      label.textContent = t('publisher.connect');
    }
  }

  async function publish() {
    const selected = repositories.find((repository) => repository.full_name === $('repositorySelect').value);
    if (!selected) { setStatus(t('publisher.chooseFirst'), 'error'); return; }
    const button = $('publishButton');
    button.disabled = true;
    $('repositorySelect').disabled = true;
    $('githubDisconnectButton').disabled = true;
    $('pagesResult').hidden = true;
    try {
      const result = await publishToPages(selected, (step) => {
        const keys = {
          preparing: 'publisher.preparing',
          uploading: 'publisher.uploading',
          committing: 'publisher.committing',
          configuring: 'publisher.configuring',
        };
        setStatus(t(keys[step] || 'publisher.preparing'));
      });
      setStatus(t('publisher.ready'), 'success');
      $('pagesResult').href = result.url;
      $('pagesResult').hidden = false;
    } catch (error) {
      setStatus(`${t('publisher.publishError')} ${error?.message || ''}`.trim(), 'error');
    } finally {
      $('repositorySelect').disabled = false;
      $('githubDisconnectButton').disabled = false;
      button.disabled = !$('repositorySelect').value;
    }
  }

  function disconnect() {
    disconnectGitHub();
    repositories = [];
    $('githubAccountRow').hidden = true;
    $('repositoryPanel').hidden = true;
    $('githubToken').value = '';
    $('pagesResult').hidden = true;
    $('repositorySelect').disabled = false;
    $('githubDisconnectButton').disabled = false;
    setStatus('', '');
    showNotice(t('publisher.disconnected'), 'success');
  }

  function bind() {
    $('githubConnectForm').addEventListener('submit', connect);
    $('repositorySelect').addEventListener('change', () => {
      $('publishButton').disabled = !$('repositorySelect').value;
      $('pagesResult').hidden = true;
      setStatus('', '');
    });
    $('publishButton').addEventListener('click', publish);
    $('githubDisconnectButton').addEventListener('click', disconnect);
  }

  return { bind, renderFiles };
}
