import { createGameplay } from './gameplay.js';
import { createWorkspaceViews } from './workspace-views.js';
import { createPuzzleCreator } from './puzzle-creator.js';
import { createSettingsFeature } from './settings-feature.js';
import { createGitHubPublishingUI } from './github-publishing-ui.js';
import { registerOfflineSupport } from './offline-support.js';
import { loadImageFile, matrixFromImage, normalizeGridSize, fromTemplate } from './offline-ai.js';
import { normalizeMatrix, inspectPuzzle } from './nonogram-engine.js';
import { createBackgroundEngine } from './background-engine.js';
import { createScreensaver } from './screensaver.js';
import { createAdultContent } from './adult-content.js';

const STORAGE_KEY = 'monochrome-nonogram-state-v4';
const $ = (id) => document.getElementById(id);

function catalogValue(key) {
  return String(key).split('.').reduce((value, part) => value?.[part], fallbackCatalog);
}

function interpolate(value, values) {
  return String(value).replace(/\{(\w+)\}/g, (match, name) => values?.[name] ?? match);
}

const t = (key, values) => {
  const platformValue = window.miniappI18n?.t?.(key, values);
  if (platformValue && platformValue !== key) return platformValue;
  const localValue = catalogValue(key);
  return localValue == null ? key : interpolate(localValue, values);
};

async function loadFallbackCatalog() {
  try {
    const response = await fetch(new URL('./locales/en.json', import.meta.url), { cache: 'no-store' });
    if (!response.ok) return;
    const parsed = await response.json();
    if (parsed && typeof parsed === 'object') fallbackCatalog = parsed;
  } catch {
    fallbackCatalog = {};
  }
}

const SEED_PUZZLES = [
  { id: 'sprout', titleKey: 'puzzles.sproutTitle', descriptionKey: 'puzzles.sproutDescription', theme: 'Nature', difficulty: 'Beginner', matrix: [[0,0,1,0,0],[0,1,1,1,0],[1,1,1,1,1],[0,1,1,1,0],[0,0,1,0,0]], createdAt: '2026-01-01' },
  { id: 'heart', titleKey: 'puzzles.heartTitle', descriptionKey: 'puzzles.heartDescription', theme: 'Shapes', difficulty: 'Easy', matrix: [[0,1,0,1,0],[1,1,1,1,1],[1,1,1,1,1],[0,1,1,1,0],[0,0,1,0,0]], createdAt: '2026-01-02' },
  { id: 'moon', titleKey: 'puzzles.moonTitle', descriptionKey: 'puzzles.moonDescription', theme: 'Nature', difficulty: 'Beginner', matrix: [[0,1,1,1,0],[1,1,1,1,1],[1,1,1,0,0],[1,1,0,0,0],[0,0,0,0,0]], createdAt: '2026-01-03' },
  { id: 'sailboat', titleKey: 'puzzles.sailboatTitle', descriptionKey: 'puzzles.sailboatDescription', theme: 'Objects', difficulty: 'Intermediate', matrix: [[0,0,1,0,0,0,0],[0,1,1,1,0,0,0],[1,1,1,1,1,1,1],[0,1,0,1,0,1,0],[0,1,1,1,1,1,0],[1,1,1,1,1,1,1],[1,0,0,0,0,0,1]], createdAt: '2026-01-04' },
  { id: 'cat', titleKey: 'puzzles.catTitle', descriptionKey: 'puzzles.catDescription', theme: 'Animals', difficulty: 'Easy', matrix: [[1,0,0,0,1],[1,1,1,1,1],[1,0,1,0,1],[1,1,1,1,1],[0,1,1,1,0]], createdAt: '2026-01-05' },
  { id: 'butterfly', titleKey: 'puzzles.butterflyTitle', descriptionKey: 'puzzles.butterflyDescription', theme: 'Animals', difficulty: 'Intermediate', matrix: [[1,0,0,0,0,0,1],[1,1,0,0,0,1,1],[0,1,1,1,1,1,0],[0,0,1,1,1,0,0],[0,1,1,1,1,1,0],[1,1,0,0,0,1,1],[1,0,0,0,0,0,1]], createdAt: '2026-01-06' },
];

const DEFAULT_STATE = {
  progress: {}, completed: {}, customPuzzles: [], playCounts: {}, dailyCompletions: [], currentPuzzleId: null, activityCount: 0,
  adultAccess: { signedIn: false, ageConfirmed: false, enabled: false },
  settings: { theme: 'light', timer: true, highlight: true, largeCells: false, colorEnabled: true, background: { enabled: true, palette: 'paper', speed: 1, opacity: 16 }, screensaver: { enabled: true, timeoutSeconds: 60 } },
};

let state = structuredClone(DEFAULT_STATE);
let fallbackCatalog = {};
let saveTimer = 0;
let confirmAction = null;
let views;
let gameplay;
let creator;
let settingsFeature;
let background;
let screensaver;
let adultContent;

function mergeState(saved) {
  if (!saved || typeof saved !== 'object') return;
  state = { ...structuredClone(DEFAULT_STATE), ...saved, settings: { ...DEFAULT_STATE.settings, ...(saved.settings || {}), background: { ...DEFAULT_STATE.settings.background, ...(saved.settings?.background || {}) }, screensaver: { ...DEFAULT_STATE.settings.screensaver, ...(saved.settings?.screensaver || {}) } }, adultAccess: { ...DEFAULT_STATE.adultAccess, ...(saved.adultAccess || {}) } };
  if (!state.progress || typeof state.progress !== 'object') state.progress = {};
  if (!state.completed || typeof state.completed !== 'object') state.completed = {};
  if (!Array.isArray(state.customPuzzles)) state.customPuzzles = [];
  if (!Array.isArray(state.dailyCompletions)) state.dailyCompletions = [];
}

async function loadState() {
  try {
    const raw = await window.miniappsAI?.storage?.getItem?.(STORAGE_KEY);
    if (raw) mergeState(JSON.parse(raw));
  } catch { showNotice(t('error.load'), 'error'); }
}

function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    try { await window.miniappsAI?.storage?.setItem?.(STORAGE_KEY, JSON.stringify(state)); updateSaveStatus(false); }
    catch { showNotice(t('error.storage'), 'error'); updateSaveStatus(false, true); }
  }, 120);
  updateSaveStatus(true);
}

function updateSaveStatus(saving, error = false) {
  const node = $('saveStatus');
  if (!node) return;
  const text = node.querySelector('[data-i18n]');
  if (text) text.textContent = t(error ? 'status.saveError' : saving ? 'status.saving' : 'status.saved');
  node.classList.toggle('is-saving', saving);
  node.classList.toggle('is-error', error);
}

function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAriaLabel)); });
}

function showNotice(message, kind = '') {
  const node = $('appNotice');
  if (!node) return;
  node.textContent = message;
  node.className = `app-notice${kind ? ` is-${kind}` : ''}`;
  node.hidden = !message;
  if (message) window.setTimeout(() => { if (node.textContent === message) node.hidden = true; }, 4600);
}

function normalizeCustomPuzzle(puzzle) {
  try {
    const matrix = normalizeMatrix(puzzle?.matrix || puzzle?.solution);
    const audit = inspectPuzzle(matrix);
    if (!audit.valid) return null;
    return {
      ...puzzle,
      matrix,
      clues: puzzle.clues || audit.clues,
      filledCells: Number(puzzle.filledCells) || audit.filled,
      audit: { ...puzzle.audit, width: audit.width, height: audit.height, filled: audit.filled, clues: audit.clues },
    };
  } catch {
    return null;
  }
}

function allPuzzles() {
  const personal = state.customPuzzles.map(normalizeCustomPuzzle).filter(Boolean);
  const adult = adultContent?.list?.() || [];
  return [...SEED_PUZZLES, ...personal, ...adult];
}
function getPuzzle(id) { return allPuzzles().find((puzzle) => puzzle.id === id) || null; }
function puzzleTitle(puzzle) { return puzzle ? (puzzle.titleKey ? t(puzzle.titleKey) : puzzle.title || t('game.choosePuzzleTitle')) : t('game.choosePuzzleTitle'); }
function puzzleDescription(puzzle) { return puzzle ? (puzzle.descriptionKey ? t(puzzle.descriptionKey) : puzzle.description || '') : ''; }
function themeLabel(theme) {
  const keys = { Nature: 'theme.nature', Animals: 'theme.animals', Shapes: 'theme.shapes', Objects: 'theme.objects', 'My creations': 'theme.myCreations', '18+ Collection': 'theme.adult' };
  return t(keys[theme] || 'theme.nature');
}
function difficultyLabel(level) { return t(`difficulty.${String(level || 'beginner').toLowerCase()}`); }
function dailyPuzzle() { return SEED_PUZZLES[new Date().getUTCDate() % SEED_PUZZLES.length]; }
function todayISO() { return new Date().toISOString().slice(0, 10); }
function dateLabel(date) { try { return new Intl.DateTimeFormat(window.miniappI18n?.getContext?.().resolvedLocale || 'en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date); } catch { return ''; } }
function formatTime(ms) { const total = Math.floor(Math.max(0, Number(ms) || 0) / 1000); return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; }
function solvedCount() { return Object.keys(state.completed).length; }
function startedCount() { return new Set([...Object.keys(state.progress), ...Object.keys(state.completed)]).size; }
function currentStreak() { return state.dailyCompletions.includes(todayISO()) ? Math.max(1, state.dailyCompletions.length) : 0; }
function completionRate() { return startedCount() ? Math.round(solvedCount() / startedCount() * 100) : 0; }

function setView(view) {
  document.querySelectorAll('.view-panel').forEach((panel) => { panel.hidden = panel.id !== `view-${view}`; });
  document.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('is-active', button.dataset.view === view));
  const nav = document.querySelector(`[data-view="${view}"]`);
  const label = nav?.querySelector('[data-i18n]');
  $('pageLabel').textContent = view === 'publisher' ? t('publisher.title') : label ? label.textContent : view;
  if (view === 'overview') views.renderDashboard();
  if (view === 'library') views.renderLibrary();
  if (view === 'progress') views.renderProgress();
  if (view === 'play') gameplay.show();
  document.body.classList.toggle('sidebar-open', false);
  $('sidebar')?.classList.remove('is-open');
  $('sidebarScrim').hidden = true;
}

function requestConfirm(titleKey, messageKey, action, values) {
  confirmAction = action;
  $('confirmTitle').textContent = t(titleKey, values);
  $('confirmMessage').textContent = t(messageKey, values);
  $('confirmDialog').showModal();
}

function deleteCustomPuzzle(id) {
  const puzzle = state.customPuzzles.find((item) => item.id === id);
  if (!puzzle) return;
  requestConfirm('library.deleteTitle', 'library.deleteMessage', () => {
    state.customPuzzles = state.customPuzzles.filter((item) => item.id !== id);
    delete state.progress[id];
    delete state.completed[id];
    delete state.playCounts[id];
    if (state.currentPuzzleId === id) {
      state.currentPuzzleId = null;
      gameplay?.discard();
    }
    scheduleSave();
    views.renderDashboard();
    views.renderLibrary();
    views.renderProgress();
    showNotice(t('library.deletedNotice', { title: puzzle.title || t('library.customBadge') }), 'success');
  }, { title: puzzle.title || t('library.customBadge') });
}

function startPuzzle(id, daily = false) {
  if (adultContent.isRestrictedPuzzle(id) && !adultContent.hasConsent()) { adultContent.requestAccess(); return; }
  state.currentPuzzleId = id;
  state.playCounts[id] = (Number(state.playCounts[id]) || 0) + 1;
  state.activityCount += 1;
  scheduleSave();
  gameplay.start(id, daily);
}

function onProgress(id, progress) {
  state.progress[id] = { ...state.progress[id], ...progress };
  state.currentPuzzleId = id;
  state.activityCount += 1;
  scheduleSave();
}

function onCompleted(puzzle, duration, isDaily) {
  const id = puzzle.id;
  const record = { completedAt: new Date().toISOString(), lastMs: duration, bestMs: Math.min(duration, Number(state.completed[id]?.bestMs) || duration) };
  state.completed[id] = { ...state.completed[id], ...record };
  state.progress[id] = { ...state.progress[id], completed: true, updatedAt: record.completedAt, elapsedMs: duration };
  state.currentPuzzleId = null;
  if (isDaily && !state.dailyCompletions.includes(todayISO())) state.dailyCompletions.push(todayISO());
  state.activityCount += 1;
  scheduleSave();
  views.renderDashboard();
  views.renderProgress();
  $('completionMessage').textContent = t('game.completionMessage', { title: puzzleTitle(puzzle), time: formatTime(duration) });
  $('completionTime').textContent = formatTime(duration);
  $('completionDialog').showModal();
}

function bindNavigation() {
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-view-link]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.viewLink)));
  $('quickPlayButton').addEventListener('click', () => startPuzzle(views.getResumeId() || dailyPuzzle().id));
  $('browseButton').addEventListener('click', () => setView('library'));
  $('dailyButton').addEventListener('click', () => startPuzzle(dailyPuzzle().id, true));
  $('resumeButton').addEventListener('click', () => startPuzzle(views.getResumeId() || dailyPuzzle().id));
  $('gameBackButton').addEventListener('click', () => setView('library'));
  $('gameEmptyBrowse').addEventListener('click', () => setView('library'));
  $('mobileMenu').addEventListener('click', () => { $('sidebar').classList.add('is-open'); $('sidebarScrim').hidden = false; });
  $('sidebarScrim').addEventListener('click', () => { $('sidebar').classList.remove('is-open'); $('sidebarScrim').hidden = true; });
  $('topPublish').addEventListener('click', () => setView('publisher'));
  $('publishShortcut').addEventListener('click', () => setView('publisher'));
  $('completionBack').addEventListener('click', () => { $('completionDialog').close(); setView('overview'); });
  $('nextPuzzleButton').addEventListener('click', () => { $('completionDialog').close(); const next = allPuzzles().find((p) => !state.completed[p.id] && !adultContent.isRestrictedPuzzle(p.id)); startPuzzle(next?.id || dailyPuzzle().id); });
}

function bindConfirm() {
  $('confirmCancel').addEventListener('click', () => { confirmAction = null; $('confirmDialog').close(); });
  $('confirmAccept').addEventListener('click', () => { const action = confirmAction; confirmAction = null; $('confirmDialog').close(); action?.(); });
}

function bindAuth() {
  $('authCancel').addEventListener('click', () => $('authDialog').close());
  $('authForm').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!$('authAge').checked) { $('authFeedback').textContent = t('auth.required'); return; }
    adultContent.grant({ displayName: $('authName').value.trim(), email: $('authEmail').value.trim() });
    $('authDialog').close();
    $('authForm').reset();
    views.renderLibrary();
    renderAdultAccess();
  });
}

function renderAdultAccess() {
  const button = $('adultAccessButton');
  if (!button) return;
  const active = adultContent.hasConsent();
  button.textContent = t(active ? 'adult.disable' : 'adult.enable');
  button.onclick = active ? () => {
    adultContent.disable();
    views.renderLibrary();
    renderAdultAccess();
  } : adultContent.requestAccess;
}

function bindExtraSettings() {
  const settings = state.settings;
  $('backgroundEnabledSetting').addEventListener('change', (e) => background.update({ enabled: e.target.checked }));
  $('backgroundPaletteSetting').addEventListener('change', (e) => background.update({ palette: e.target.value }));
  $('backgroundSpeedSetting').addEventListener('input', (e) => background.update({ speed: Number(e.target.value) }));
  $('backgroundOpacitySetting').addEventListener('input', (e) => background.update({ opacity: Number(e.target.value) }));
  $('screensaverEnabledSetting').addEventListener('change', (e) => { settings.screensaver.enabled = e.target.checked; scheduleSave(); screensaver.refresh(); });
  $('colorSetting').addEventListener('change', (e) => { settings.colorEnabled = e.target.checked; scheduleSave(); gameplay?.refresh(); });
  settingsFeature.render();
  $('backgroundEnabledSetting').checked = settings.background.enabled;
  $('backgroundPaletteSetting').value = settings.background.palette;
  $('backgroundSpeedSetting').value = settings.background.speed;
  $('backgroundOpacitySetting').value = settings.background.opacity;
  $('screensaverEnabledSetting').checked = settings.screensaver.enabled;
  $('colorSetting').checked = settings.colorEnabled !== false;
  settingsFeature.apply();
  renderAdultAccess();
}

function bindImageCreator() {
  let image = null;
  let rotation = 0;
  let previewUrl = '';
  const updateImagePreview = () => {
    const preview = $('imagePreview');
    preview.style.filter = $('creatorColorSetting').checked ? 'none' : 'grayscale(1)';
    preview.style.transform = `rotate(${rotation}deg)`;
  };
  $('creatorImageInput').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    image = null;
    rotation = 0;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    const preview = $('imagePreview');
    preview.removeAttribute('src');
    preview.hidden = true;
    $('imageControls').hidden = true;
    $('imageUploadFeedback').textContent = '';
    if (!file) return;
    try {
      image = await loadImageFile(file);
      previewUrl = URL.createObjectURL(file);
      preview.alt = file.name || t('creator.uploadedImageAlt');
      preview.onload = () => {
        preview.hidden = false;
        updateImagePreview();
      };
      preview.onerror = () => {
        preview.hidden = true;
        $('imageUploadFeedback').textContent = t('creator.imagePreviewError');
      };
      preview.src = previewUrl;
      preview.hidden = false;
      $('imageControls').hidden = false;
      updateImagePreview();
      $('imageUploadFeedback').textContent = t('creator.imageReady');
    } catch (error) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = '';
      event.target.value = '';
      $('imageUploadFeedback').textContent = error.message || t('creator.imageError');
    }
  });
  $('convertImageButton').addEventListener('click', () => {
    if (!image) { $('imageUploadFeedback').textContent = t('creator.chooseImage'); return; }
    try {
      const size = normalizeGridSize($('imageGridSize').value);
      const result = matrixFromImage(image, size, size, { threshold: Number($('imageThreshold').value), crop: Number($('imageCrop').value), rotation, invert: $('imageInvert').checked });
      creator.loadMatrix(result.matrix, { source: 'image' });
      $('imageUploadFeedback').textContent = t('creator.imageConverted', { width: size, height: size, mode: $('creatorColorSetting').checked ? t('creator.colorOn') : t('creator.colorOff') });
    } catch (error) { $('imageUploadFeedback').textContent = error.message || t('creator.imageError'); }
  });
  $('rotateLeftButton').addEventListener('click', () => { rotation = (rotation + 270) % 360; updateImagePreview(); });
  $('rotateRightButton').addEventListener('click', () => { rotation = (rotation + 90) % 360; updateImagePreview(); });
  $('creatorColorSetting').addEventListener('change', updateImagePreview);
  $('offlineAssistButton').addEventListener('click', () => {
    const prompt = window.prompt(t('creator.assistantPrompt'), 'heart');
    if (!prompt) return;
    const key = /book/i.test(prompt) ? 'books' : /cuff/i.test(prompt) ? 'cuffs' : /couple/i.test(prompt) ? 'couple' : /anatom/i.test(prompt) ? 'anatomy' : /smil/i.test(prompt) ? 'smiley' : /random/i.test(prompt) ? 'random' : 'heart';
    creator.loadMatrix(fromTemplate(key, 9, 9), { source: 'assistant' });
    showNotice(t('creator.assistantDone'), 'success');
  });
}

async function init() {
  await loadFallbackCatalog();
  applyTranslations();
  await loadState();
  const root = document.documentElement;
  root.dataset.theme = state.settings.theme;
  adultContent = createAdultContent({ getState: () => state, scheduleSave, t, showNotice });
  background = createBackgroundEngine({ getSettings: () => state.settings, scheduleSave, getActivity: () => state.activityCount });
  background.bind();
  gameplay = createGameplay({ t, getPuzzle, getProgress: (id) => state.progress[id], getSettings: () => state.settings, onProgress, onCompleted, navigate: setView, requestConfirm });
  creator = createPuzzleCreator({ t, getState: () => state, scheduleSave, renderLibrary: () => views?.renderLibrary(), showNotice, requestConfirm });
  settingsFeature = createSettingsFeature({ t, getState: () => state, scheduleSave, requestConfirm, showNotice, resetAll: async () => { state = structuredClone(DEFAULT_STATE); await window.miniappsAI?.storage?.removeItem?.(STORAGE_KEY); location.reload(); }, refreshGame: () => gameplay?.refresh() });
  views = createWorkspaceViews({ t, getState: () => state, getPuzzles: allPuzzles, getPuzzle, puzzleTitle, puzzleDescription, themeLabel, difficultyLabel, gameplay, startPuzzle, deletePuzzle: deleteCustomPuzzle, setView, dateLabel, todayISO, dailyPuzzle, currentStreak, completionRate, solvedCount, startedCount, formatTime });
  screensaver = createScreensaver({ getSettings: () => state.settings, onPause: () => gameplay?.pause(), onResume: () => { if (!$('view-play').hidden) gameplay?.show(); } });
  bindNavigation();
  bindConfirm();
  bindAuth();
  views.bind();
  creator.bind();
  creator.render();
  settingsFeature.bind();
  bindExtraSettings();
  bindImageCreator();
  const publisher = createGitHubPublishingUI({ t, showNotice });
  publisher.bind();
  publisher.renderFiles();
  screensaver.bind();
  document.addEventListener('pointerdown', () => { state.activityCount += 1; }, { passive: true });
  setView('overview');
  registerOfflineSupport().catch(() => {});
}

init().catch(() => showNotice(t('error.load'), 'error'));
