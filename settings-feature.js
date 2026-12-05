const $ = (id) => document.getElementById(id);

export function createSettingsFeature(options) {
  const { t, getState, scheduleSave, requestConfirm, showNotice, resetAll, refreshGame } = options;

  function render() {
    const settings = getState().settings;
    $('themeSetting').value = settings.theme;
    $('timerSetting').checked = Boolean(settings.timer);
    $('highlightSetting').checked = Boolean(settings.highlight);
    $('largeCellsSetting').checked = Boolean(settings.largeCells);
  }

  function apply() {
    const settings = getState().settings;
    document.documentElement.dataset.theme = settings.theme;
    document.body.classList.toggle('large-cells', Boolean(settings.largeCells));
    document.body.classList.toggle('no-line-highlight', !settings.highlight);
    refreshGame();
  }

  function exportProgress() {
    try {
      const payload = { exportedAt: new Date().toISOString(), app: t('app.title'), progress: getState() };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'monochrome-nonogram-progress.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      showNotice(t('error.export'), 'error');
    }
  }

  function bind() {
    $('themeSetting').addEventListener('change', () => {
      getState().settings.theme = $('themeSetting').value;
      apply();
      scheduleSave();
    });
    $('timerSetting').addEventListener('change', () => {
      getState().settings.timer = $('timerSetting').checked;
      apply();
      scheduleSave();
    });
    $('highlightSetting').addEventListener('change', () => {
      getState().settings.highlight = $('highlightSetting').checked;
      apply();
      scheduleSave();
    });
    $('largeCellsSetting').addEventListener('change', () => {
      getState().settings.largeCells = $('largeCellsSetting').checked;
      apply();
      scheduleSave();
    });
    $('themeToggle').addEventListener('click', () => {
      const settings = getState().settings;
      settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
      apply();
      render();
      scheduleSave();
    });
    $('exportButton').addEventListener('click', exportProgress);
    $('settingsExportButton').addEventListener('click', exportProgress);
    $('clearProgressButton').addEventListener('click', () => {
      requestConfirm('settings.clearTitle', 'settings.clearMessage', resetAll);
    });
  }

  return { render, apply, bind, exportProgress };
}
