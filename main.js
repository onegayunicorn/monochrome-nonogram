import { createGameplay } from './gameplay.js';
import { normalizeMatrix } from './nonogram-engine.js';
import { calculateProgressStats } from './statistics-engine.js';
import { createPuzzleCreator } from './puzzle-creator.js';
import { createWorkspaceViews } from './workspace-views.js';
import { createSettingsFeature } from './settings-feature.js';
import { createGitHubPublishingUI } from './github-publishing-ui.js';
import { registerOfflineSupport } from './offline-support.js';

const STORAGE_KEY = 'monochrome-nonogram-state-v1';
const DB_NAME = 'monochrome-nonogram';
const $ = (id) => document.getElementById(id);
const DIFFICULTY_KEYS = { Beginner: 'difficulty.beginner', Easy: 'difficulty.easy', Intermediate: 'difficulty.intermediate', Advanced: 'difficulty.advanced', Expert: 'difficulty.expert' };
const THEME_KEYS = { Nature: 'theme.nature', Animals: 'theme.animals', Shapes: 'theme.shapes', Objects: 'theme.objects', 'My creations': 'theme.myCreations' };
const BUILTIN_PUZZLES = [
  { id: 'sprout', titleKey: 'puzzles.sproutTitle', descriptionKey: 'puzzles.sproutDescription', theme: 'Nature', difficulty: 'Beginner', solution: ['00100', '01110', '00100', '00100', '00100'] },
  { id: 'heart', titleKey: 'puzzles.heartTitle', descriptionKey: 'puzzles.heartDescription', theme: 'Shapes', difficulty: 'Easy', solution: ['0110011', '1111111', '1111111', '0111110', '0011100', '0001000', '0000000'] },
  { id: 'moon', titleKey: 'puzzles.moonTitle', descriptionKey: 'puzzles.moonDescription', theme: 'Nature', difficulty: 'Easy', solution: ['0011100', '0111110', '1111111', '1111111', '1111111', '0111110', '0011100'] },
  { id: 'sailboat', titleKey: 'puzzles.sailboatTitle', descriptionKey: 'puzzles.sailboatDescription', theme: 'Objects', difficulty: 'Easy', solution: ['00010000', '00111000', '01111100', '00010000', '00010000', '11111111', '01111110', '00111100'] },
  { id: 'cat', titleKey: 'puzzles.catTitle', descriptionKey: 'puzzles.catDescription', theme: 'Animals', difficulty: 'Intermediate', solution: ['10000001', '11000011', '11100111', '11111111', '10111101', '11111111', '01111110', '00100100'] },
  { id: 'butterfly', titleKey: 'puzzles.butterflyTitle', descriptionKey: 'puzzles.butterflyDescription', theme: 'Animals', difficulty: 'Intermediate', solution: ['1000000001', '1100000011', '0110000110', '0011001100', '0001111000', '0001111000', '0011001100', '0110000110', '1100000011', '1000000001'] },
  { id: 'tree', titleKey: 'puzzles.treeTitle', descriptionKey: 'puzzles.treeDescription', theme: 'Nature', difficulty: 'Intermediate', solution: ['0000010000', '0000111000', '0001111100', '0011111110', '0111111111', '0000111000', '0000111000', '0000111000', '0001111100', '0001111100'] },
  { id: 'cloud', titleKey: 'puzzles.cloudTitle', descriptionKey: 'puzzles.cloudDescription', theme: 'Nature', difficulty: 'Intermediate', solution: ['000111000', '011111110', '111111111', '000101000', '000101000', '001111100'] },
  { id: 'mountain', titleKey: 'puzzles.mountainTitle', descriptionKey: 'puzzles.mountainDescription', theme: 'Nature', difficulty: 'Advanced', solution: ['000000110000', '000001111000', '000011111100', '000111111110', '001111111111', '011001100110', '111111111111', '000001100000'] },
];

let catalog = {};
let state = defaultState();
let gameplay;
let workspaceViews;
let creator;
let settingsFeature;
let publisherUI;
let activeView = 'overview';
let confirmAction = null;
let saveTimer = null;
let noticeTimer = null;
let databasePromise;

function defaultState() {
  return {
    version: 2,
    progress: {},
    completed: {},
    playCounts: {},
    customPuzzles: [],
    dailyCompletions: [],
    startedIds: [],
    sessions: 0,
    currentPuzzleId: null,
    settings: { theme: 'light', timer: true, highlight: true, largeCells: false },
  };
}

function lookup(key) { return String(key).split('.').reduce((value, part) => value && value[part], catalog); }
function t(key, values = {}) {
  try {
    const translated = window.miniappI18n?.t(key, values);
    if (typeof translated === 'string' && translated !== key) return translated;
  } catch { /* Standalone Pages uses the local source catalog. */ }
  let value = lookup(key);
  if (typeof value !== 'string') return key;
  for (const [name, replacement] of Object.entries(values || {})) value = value.replaceAll(`{${name}}`, String(replacement));
  return value;
}

function applyLocalTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key && lookup(key)) node.textContent = t(key);
  });
  const attributes = [['data-i18n-placeholder', 'placeholder'], ['data-i18n-title', 'title'], ['data-i18n-alt', 'alt'], ['data-i18n-aria-label', 'aria-label']];
  for (const [marker, attribute] of attributes) {
    document.querySelectorAll(`[${marker}]`).forEach((node) => {
      const key = node.getAttribute(marker);
      if (key && lookup(key)) node.setAttribute(attribute, t(key));
    });
  }
}

async function prepareLocale() {
  if (!window.miniappI18n?.t) {
    try {
      const response = await fetch(new URL('locales/en.json', document.baseURI), { cache: 'no-store' });
      if (response.ok) catalog = await response.json();
    } catch { catalog = {}; }
    if (Object.keys(catalog).length) applyLocalTranslations();
  }
  document.title = t('app.title');
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    let request;
    try { request = window.indexedDB.open(DB_NAME, 1); } catch (error) { reject(error); return; }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('state')) request.result.createObjectStore('state');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Database could not be opened'));
  }).catch((error) => { databasePromise = null; throw error; });
  return databasePromise;
}

async function readIndexedState() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('state', 'readonly').objectStore('state').get(STORAGE_KEY);
    request.onsuccess = () => resolve(request.result || '');
    request.onerror = () => reject(request.error || new Error('Saved state could not be read'));
  });
}

async function writeIndexedState(value) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('state', 'readwrite');
    transaction.objectStore('state').put(value, STORAGE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Saved state could not be written'));
    transaction.onabort = () => reject(transaction.error || new Error('Saved state write was cancelled'));
  });
}

function isRecord(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function sanitizeState(saved) {
  const next = defaultState();
  if (!isRecord(saved)) return next;
  next.progress = isRecord(saved.progress) ? saved.progress : {};
  next.completed = isRecord(saved.completed)
    ? Object.fromEntries(Object.entries(saved.completed)
      .filter(([, record]) => isRecord(record) && Number.isFinite(Number(record.bestMs)) && Number(record.bestMs) >= 0)
      .map(([id, record]) => [id, {
        bestMs: Number(record.bestMs),
        ...(Number.isFinite(Number(record.totalMs)) && Number(record.totalMs) >= 0 ? { totalMs: Number(record.totalMs) } : {}),
        ...(Number.isFinite(Number(record.completionCount)) && Number(record.completionCount) >= 0 ? { completionCount: Math.floor(Number(record.completionCount)) } : {}),
        ...(Number.isFinite(Number(record.attempts)) && Number(record.attempts) >= 0 ? { attempts: Math.floor(Number(record.attempts)) } : {}),
        ...(Number.isFinite(Number(record.lastMs)) && Number(record.lastMs) >= 0 ? { lastMs: Number(record.lastMs) } : {}),
        ...(typeof record.completedAt === 'string' ? { completedAt: record.completedAt } : {}),
      }]))
    : {};
  next.playCounts = isRecord(saved.playCounts)
    ? Object.fromEntries(Object.entries(saved.playCounts)
      .filter(([, count]) => Number.isFinite(Number(count)) && Number(count) >= 0)
      .map(([id, count]) => [id, Math.floor(Number(count))]))
    : {};
  next.customPuzzles = Array.isArray(saved.customPuzzles) ? saved.customPuzzles.filter((puzzle) => isRecord(puzzle) && typeof puzzle.id === 'string' && Array.isArray(puzzle.solution)) : [];
  next.dailyCompletions = Array.isArray(saved.dailyCompletions) ? [...new Set(saved.dailyCompletions.filter((date) => typeof date === 'string'))] : [];
  next.startedIds = Array.isArray(saved.startedIds) ? [...new Set(saved.startedIds.filter((id) => typeof id === 'string'))] : [];
  next.sessions = Math.max(0, Number(saved.sessions) || 0);
  next.currentPuzzleId = typeof saved.currentPuzzleId === 'string' ? saved.currentPuzzleId : null;
  next.settings = { ...next.settings, ...(isRecord(saved.settings) ? saved.settings : {}) };
  if (!['light', 'dark'].includes(next.settings.theme)) next.settings.theme = 'light';
  next.settings.timer = next.settings.timer !== false;
  next.settings.highlight = next.settings.highlight !== false;
  next.settings.largeCells = Boolean(next.settings.largeCells);
  return next;
}

async function loadState() {
  let raw = '';
  if (window.miniappsAI?.storage?.getItem) {
    try { raw = await window.miniappsAI.storage.getItem(STORAGE_KEY) || ''; } catch { raw = ''; }
  }
  if (!raw) {
    try { raw = await readIndexedState(); } catch { raw = ''; }
  }
  if (!raw) return;
  try { state = sanitizeState(JSON.parse(raw)); }
  catch { state = defaultState(); showNotice(t('error.load'), 'error'); }
}

function setSaveLabel(key) {
  const status = $('saveStatus')?.querySelector('span:last-child');
  if (status) status.textContent = t(key);
}
async function saveState() {
  try {
    const serialized = JSON.stringify(state);
    if (window.miniappsAI?.storage?.setItem) {
      try {
        await window.miniappsAI.storage.setItem(STORAGE_KEY, serialized);
        setSaveLabel('status.saved');
        return;
      } catch { /* IndexedDB is the standalone/offline fallback. */ }
    }
    await writeIndexedState(serialized);
    setSaveLabel('status.saved');
  } catch {
    setSaveLabel('status.saveError');
    showNotice(t('error.storage'), 'error');
  }
}
function scheduleSave() {
  setSaveLabel('status.saving');
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { saveTimer = null; void saveState(); }, 180);
}
function showNotice(message, kind = '') {
  const notice = $('appNotice');
  if (!notice) return;
  notice.textContent = message;
  notice.className = `app-notice${kind ? ` is-${kind}` : ''}`;
  notice.hidden = false;
  if (noticeTimer) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 5500);
}

function themeLabel(theme) { return t(THEME_KEYS[theme] || 'theme.nature'); }
function difficultyLabel(level) { return t(DIFFICULTY_KEYS[level] || 'difficulty.beginner'); }
function puzzleTitle(puzzle) { return puzzle?.titleKey ? t(puzzle.titleKey) : String(puzzle?.title || ''); }
function puzzleDescription(puzzle) { return puzzle?.descriptionKey ? t(puzzle.descriptionKey) : String(puzzle?.description || ''); }
function getPuzzles() {
  return [...BUILTIN_PUZZLES, ...state.customPuzzles].map((puzzle) => {
    try { return { ...puzzle, matrix: normalizeMatrix(puzzle.solution) }; } catch { return null; }
  }).filter(Boolean);
}
function getPuzzle(id) { return getPuzzles().find((puzzle) => puzzle.id === id) || null; }
function progressStats() { return calculateProgressStats(state, getPuzzles()); }
function solvedCount() { return progressStats().puzzlesSolved; }
function startedCount() { return progressStats().puzzlesStarted; }
function formatTime(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
function todayISO() { return new Date().toISOString().slice(0, 10); }
function dailyPuzzle() {
  const hash = Array.from(todayISO()).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return BUILTIN_PUZZLES[hash % BUILTIN_PUZZLES.length];
}
function dateLabel(date) {
  try { return new Intl.DateTimeFormat(window.miniappI18n?.getContext?.().resolvedLocale || 'en', { weekday: 'long', month: 'long', day: 'numeric' }).format(date); }
  catch { return date.toDateString(); }
}
function currentStreak() { return progressStats().currentDailyStreak; }
function completionRate() { return progressStats().completionRate; }

function handleProgress(id, progress) {
  state.progress[id] = progress;
  state.currentPuzzleId = id;
  scheduleSave();
}
function startPuzzle(id, daily = false) {
  const puzzle = getPuzzle(id);
  if (!puzzle) { showNotice(t('game.invalidPuzzle'), 'error'); return; }
  if (!state.progress[id]) state.sessions += 1;
  if (!state.startedIds.includes(id)) state.startedIds.push(id);
  state.currentPuzzleId = id;
  if (!gameplay.start(id, daily)) return;
  state.playCounts[id] = (Number(state.playCounts[id]) || 0) + 1;
  scheduleSave();
  workspaceViews.renderDashboard();
}
function handleCompletion(puzzle, elapsedMs, isDaily) {
  $('gameTitle').dataset.completedId = puzzle.id;
  const previous = state.completed[puzzle.id];
  const previousSamples = Number.isFinite(Number(previous?.completionCount))
    ? Math.max(0, Math.floor(Number(previous.completionCount)))
    : previous ? 1 : 0;
  const previousTotal = Number.isFinite(Number(previous?.totalMs))
    ? Math.max(0, Number(previous.totalMs))
    : previous ? Math.max(0, Number(previous.bestMs) || 0) : 0;
  state.completed[puzzle.id] = {
    bestMs: previous ? Math.min(Number(previous.bestMs) || elapsedMs, elapsedMs) : elapsedMs,
    lastMs: elapsedMs,
    totalMs: previousTotal + elapsedMs,
    completionCount: previousSamples + 1,
    completedAt: new Date().toISOString(),
    attempts: (Number(previous?.attempts) || 0) + 1,
  };
  delete state.progress[puzzle.id];
  state.currentPuzzleId = null;
  if (isDaily && !state.dailyCompletions.includes(todayISO())) state.dailyCompletions.push(todayISO());
  $('completionMessage').textContent = t('game.completionMessage', { title: puzzleTitle(puzzle), time: formatTime(elapsedMs) });
  $('completionTime').textContent = formatTime(elapsedMs);
  scheduleSave();
  workspaceViews.renderDashboard();
  workspaceViews.renderProgress();
  try { $('completionDialog').showModal(); } catch { showNotice(t('game.completedTitle'), 'success'); }
}
function requestConfirm(titleKey, messageKey, action) {
  confirmAction = action;
  $('confirmTitle').textContent = t(titleKey);
  $('confirmMessage').textContent = t(messageKey);
  try { $('confirmDialog').showModal(); } catch { confirmAction = null; }
}

function setView(name) {
  const panel = $(`view-${name}`);
  if (!panel) return;
  if (activeView === 'play' && name !== 'play') gameplay.pause();
  activeView = name;
  document.querySelectorAll('.view-panel').forEach((view) => { view.hidden = view !== panel; });
  document.querySelectorAll('.nav-link').forEach((button) => button.classList.toggle('is-active', button.dataset.view === name));
  const labels = { overview: 'nav.overview', play: 'nav.play', library: 'nav.library', create: 'nav.create', progress: 'nav.progress', settings: 'nav.settings', publisher: 'publisher.publish' };
  $('pageLabel').textContent = t(labels[name] || 'nav.overview');
  $('sidebar').classList.remove('is-open');
  $('sidebarScrim').hidden = true;
  if (name === 'overview') workspaceViews.renderDashboard();
  if (name === 'play') gameplay.show();
  if (name === 'library') workspaceViews.renderLibrary();
  if (name === 'create') creator.render();
  if (name === 'progress') workspaceViews.renderProgress();
  if (name === 'settings') settingsFeature.render();
}

async function loadGithubProfile() {
  try {
    const response = await fetch('https://api.github.com/users/onegayunicorn', { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!response.ok) throw new Error('Profile not available');
    const profile = await response.json();
    if (typeof profile.avatar_url === 'string') {
      $('profileAvatar').src = profile.avatar_url;
      $('profileAvatar').alt = String(profile.name || profile.login || 'onegayunicorn');
      $('profileAvatar').hidden = false;
      $('profileFallback').hidden = true;
    }
    $('profileName').textContent = String(profile.name || profile.login || 'onegayunicorn');
  } catch { $('profileName').textContent = 'onegayunicorn'; }
}

function resetAllProgress() {
  gameplay.pause();
  gameplay.discard();
  state = defaultState();
  scheduleSave();
  settingsFeature.apply();
  workspaceViews.renderDashboard();
  workspaceViews.renderLibrary();
  workspaceViews.renderProgress();
  showNotice(t('settings.cleared'), 'success');
}

function wireEvents() {
  document.querySelectorAll('.nav-link').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-view-link]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.viewLink)));
  $('publishShortcut').addEventListener('click', () => setView('publisher'));
  $('topPublish').addEventListener('click', () => setView('publisher'));
  $('browseButton').addEventListener('click', () => setView('library'));
  $('gameBackButton').addEventListener('click', () => setView('library'));
  $('gameEmptyBrowse').addEventListener('click', () => setView('library'));
  $('quickPlayButton').addEventListener('click', () => {
    const puzzles = getPuzzles();
    const pool = puzzles.filter((puzzle) => !state.completed[puzzle.id]);
    const choices = pool.length ? pool : puzzles;
    if (choices.length) startPuzzle(choices[Math.floor(Math.random() * choices.length)].id);
  });
  $('resumeButton').addEventListener('click', () => {
    const id = workspaceViews.getResumeId() || getPuzzles()[0]?.id;
    if (id) startPuzzle(id, Boolean(state.progress[id]?.isDaily));
  });
  $('dailyButton').addEventListener('click', () => startPuzzle(dailyPuzzle().id, true));
  $('mobileMenu').addEventListener('click', () => {
    const open = !$('sidebar').classList.contains('is-open');
    $('sidebar').classList.toggle('is-open', open);
    $('sidebarScrim').hidden = !open;
  });
  $('sidebarScrim').addEventListener('click', () => { $('sidebar').classList.remove('is-open'); $('sidebarScrim').hidden = true; });
  $('confirmCancel').addEventListener('click', () => { confirmAction = null; $('confirmDialog').close(); });
  $('confirmAccept').addEventListener('click', () => {
    const action = confirmAction;
    confirmAction = null;
    $('confirmDialog').close();
    if (typeof action === 'function') action();
  });
  $('completionBack').addEventListener('click', () => { $('completionDialog').close(); setView('overview'); });
  $('nextPuzzleButton').addEventListener('click', () => {
    $('completionDialog').close();
    const puzzles = getPuzzles();
    const index = puzzles.findIndex((puzzle) => puzzle.id === $('gameTitle').dataset.completedId);
    const next = puzzles[(index + 1 + puzzles.length) % puzzles.length];
    if (next) startPuzzle(next.id);
  });
}

async function init() {
  await prepareLocale();
  await loadState();
  gameplay = createGameplay({
    t,
    getPuzzle,
    getProgress: (id) => state.progress[id],
    getSettings: () => state.settings,
    onProgress: handleProgress,
    onCompleted: handleCompletion,
    navigate: setView,
    requestConfirm,
  });
  workspaceViews = createWorkspaceViews({
    t, getState: () => state, getPuzzles, getPuzzle, puzzleTitle, puzzleDescription,
    themeLabel, difficultyLabel, gameplay, startPuzzle, setView, dateLabel, todayISO,
    dailyPuzzle, currentStreak, completionRate, solvedCount, startedCount, formatTime,
  });
  creator = createPuzzleCreator({ t, getState: () => state, scheduleSave, renderLibrary: () => workspaceViews.renderLibrary(), showNotice, requestConfirm });
  settingsFeature = createSettingsFeature({
    t, getState: () => state, scheduleSave, requestConfirm, showNotice,
    resetAll: resetAllProgress, refreshGame: () => gameplay.refresh(),
  });
  publisherUI = createGitHubPublishingUI({ t, showNotice });
  workspaceViews.bind();
  creator.bind();
  settingsFeature.bind();
  publisherUI.bind();
  wireEvents();
  publisherUI.renderFiles();
  settingsFeature.apply();
  creator.render();
  workspaceViews.renderDashboard();
  workspaceViews.renderLibrary();
  workspaceViews.renderProgress();
  setView('overview');
  void loadGithubProfile();
  void registerOfflineSupport();
}

document.addEventListener('DOMContentLoaded', () => { void init(); }, { once: true });
