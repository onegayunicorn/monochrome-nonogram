import { calculateProgressStats } from './statistics-engine.js';

const $ = (id) => document.getElementById(id);

export function createWorkspaceViews(options) {
  const {
    t,
    getState,
    getPuzzles,
    getPuzzle,
    puzzleTitle,
    puzzleDescription,
    themeLabel,
    difficultyLabel,
    gameplay,
    startPuzzle,
    deletePuzzle,
    setView,
    dateLabel,
    todayISO,
    dailyPuzzle,
    currentStreak,
    completionRate,
    solvedCount,
    startedCount,
    formatTime,
  } = options;
  const collections = [
    { value: 'Nature', key: 'theme.nature' },
    { value: 'Animals', key: 'theme.animals' },
    { value: 'Shapes', key: 'theme.shapes' },
    { value: 'Objects', key: 'theme.objects' },
    { value: 'My creations', key: 'theme.myCreations' },
  ];
  const difficultyKeys = {
    Beginner: 'difficulty.beginner',
    Easy: 'difficulty.easy',
    Intermediate: 'difficulty.intermediate',
    Advanced: 'difficulty.advanced',
    Expert: 'difficulty.expert',
  };
  const achievements = [
    { id: 'first', name: 'achievement.firstName', description: 'achievement.firstDescription', earned: () => solvedCount() >= 1 },
    { id: 'ten', name: 'achievement.tenName', description: 'achievement.tenDescription', earned: () => solvedCount() >= 10 },
    { id: 'daily', name: 'achievement.dailyName', description: 'achievement.dailyDescription', earned: () => getState().dailyCompletions.length >= 7 },
    { id: 'twentyFive', name: 'achievement.twentyFiveName', description: 'achievement.twentyFiveDescription', earned: () => solvedCount() >= 25 },
    { id: 'expert', name: 'achievement.expertName', description: 'achievement.expertDescription', earned: () => Object.keys(getState().completed).some((id) => getPuzzle(id)?.difficulty === 'Expert') },
  ];

  function resumeId() {
    const state = getState();
    if (state.currentPuzzleId && state.progress[state.currentPuzzleId]) return state.currentPuzzleId;
    return Object.entries(state.progress).sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')))[0]?.[0] || null;
  }

  function renderActivity(container, emptyState) {
    const state = getState();
    const entries = Object.entries(state.completed)
      .map(([id, record]) => ({ puzzle: getPuzzle(id), record }))
      .filter((entry) => entry.puzzle)
      .sort((a, b) => String(b.record.completedAt || '').localeCompare(String(a.record.completedAt || '')))
      .slice(0, 5);
    container.replaceChildren();
    emptyState.hidden = entries.length > 0;
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'activity-item';
      const square = document.createElement('span');
      square.className = 'activity-square';
      square.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('span');
      copy.className = 'activity-copy';
      const title = document.createElement('strong');
      title.textContent = puzzleTitle(entry.puzzle);
      const detail = document.createElement('small');
      detail.textContent = `${difficultyLabel(entry.puzzle.difficulty)} · ${t('dashboard.activityLine', { time: formatTime(entry.record.lastMs ?? entry.record.bestMs ?? 0) })}`;
      const date = document.createElement('span');
      date.className = 'activity-time';
      try { date.textContent = new Intl.DateTimeFormat(window.miniappI18n?.getContext?.().resolvedLocale || 'en', { month: 'short', day: 'numeric' }).format(new Date(entry.record.completedAt)); }
      catch { date.textContent = ''; }
      copy.append(title, detail);
      row.append(square, copy, date);
      container.append(row);
    }
  }

  function renderCollections() {
    const state = getState();
    const container = $('collectionGrid');
    container.replaceChildren();
    for (const collection of collections) {
      const amount = collection.value === 'My creations'
        ? state.customPuzzles.length
        : getPuzzles().filter((puzzle) => puzzle.theme === collection.value).length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'collection-button';
      const copy = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = t(collection.key);
      const count = document.createElement('small');
      count.textContent = t('dashboard.themeCount', { count: amount });
      copy.append(title, count);
      const arrow = document.createElement('span');
      arrow.className = 'collection-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      button.append(copy, arrow);
      button.addEventListener('click', () => {
        $('themeFilter').value = collection.value;
        setView('library');
      });
      container.append(button);
    }
  }

  function renderDashboard() {
    const state = getState();
    const puzzles = getPuzzles();
    const id = resumeId();
    const puzzle = getPuzzle(id) || puzzles[0];
    const saved = id ? state.progress[id] : null;
    const percent = puzzle && saved ? gameplay.getProgressPercent(puzzle.id, puzzle.matrix) : 0;
    $('resumeTitle').textContent = puzzleTitle(puzzle);
    $('resumeMeta').textContent = puzzle ? t('library.puzzleMeta', { width: puzzle.matrix[0].length, height: puzzle.matrix.length, theme: themeLabel(puzzle.theme) }) : t('dashboard.resumeNew');
    $('resumeProgressBar').style.width = `${percent}%`;
    $('resumeProgressText').textContent = t('dashboard.resumePercent', { percent });
    $('resumeButtonLabel').textContent = t(saved ? 'action.continuePuzzle' : 'action.quickPlay');
    $('todayLabel').textContent = dateLabel(new Date());
    $('dailyDate').textContent = dateLabel(new Date());
    const daily = dailyPuzzle();
    $('dailyTitle').textContent = puzzleTitle(daily);
    $('dailyMeta').textContent = state.dailyCompletions.includes(todayISO()) ? t('dashboard.dailyDone') : t('dashboard.dailyReady');
    $('statSolved').textContent = String(solvedCount());
    $('statStarted').textContent = String(startedCount());
    $('statStreak').textContent = String(currentStreak());
    $('statCompletion').textContent = `${completionRate()}%`;
    renderCollections();
    renderActivity($('activityList'), $('activityEmpty'));
  }

  function renderPuzzleCard(puzzle) {
    const state = getState();
    const isCustom = state.customPuzzles.some((item) => item.id === puzzle.id);
    const card = document.createElement('article');
    card.className = 'puzzle-card';
    const preview = document.createElement('div');
    preview.className = 'puzzle-card-preview';
    preview.setAttribute('aria-hidden', 'true');
    const miniGrid = document.createElement('span');
    miniGrid.className = 'mini-grid';
    miniGrid.style.gridTemplateColumns = `repeat(${puzzle.matrix[0].length}, minmax(0, 1fr))`;
    for (const row of puzzle.matrix) for (const value of row) {
      const pixel = document.createElement('i');
      if (value) pixel.className = 'is-filled';
      miniGrid.append(pixel);
    }
    preview.append(miniGrid);
    const body = document.createElement('div');
    body.className = 'puzzle-card-body';
    const top = document.createElement('div');
    top.className = 'puzzle-card-topline';
    const difficulty = document.createElement('span');
    difficulty.className = 'difficulty-badge';
    difficulty.textContent = difficultyLabel(puzzle.difficulty);
    const completed = Boolean(state.completed[puzzle.id]);
    const inProgress = Boolean(state.progress[puzzle.id]);
    top.append(difficulty);
    if (isCustom) {
      const customBadge = document.createElement('span');
      customBadge.className = 'difficulty-badge';
      customBadge.textContent = t('library.customBadge');
      top.append(customBadge);
    }
    if (isCustom && puzzle.source === 'image') {
      const uploadBadge = document.createElement('span');
      uploadBadge.className = 'difficulty-badge';
      uploadBadge.textContent = t('library.uploadedBadge');
      top.append(uploadBadge);
    }
    if (completed || inProgress) {
      const badge = document.createElement('span');
      badge.className = completed ? 'completion-badge' : 'difficulty-badge';
      badge.textContent = t(completed ? 'library.completedBadge' : 'library.inProgressBadge');
      top.append(badge);
    }
    const title = document.createElement('h3');
    title.textContent = puzzleTitle(puzzle);
    const description = document.createElement('p');
    description.className = 'puzzle-card-description';
    description.textContent = puzzleDescription(puzzle);
    const meta = document.createElement('p');
    meta.className = 'puzzle-card-meta';
    meta.textContent = t('library.puzzleMeta', { width: puzzle.matrix[0].length, height: puzzle.matrix.length, theme: themeLabel(puzzle.theme) });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button-outline';
    button.textContent = t(completed ? 'library.replayPuzzle' : inProgress ? 'library.resumePuzzle' : 'library.startPuzzle');
    button.setAttribute('aria-label', `${button.textContent}: ${puzzleTitle(puzzle)}`);
    button.addEventListener('click', () => startPuzzle(puzzle.id, Boolean(state.progress[puzzle.id]?.isDaily)));
    const actions = document.createElement('div');
    actions.className = 'puzzle-card-actions';
    actions.append(button);
    if (isCustom) {
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'text-button danger-text';
      deleteButton.textContent = t('library.deletePuzzle');
      deleteButton.setAttribute('aria-label', `${deleteButton.textContent}: ${puzzleTitle(puzzle)}`);
      deleteButton.addEventListener('click', () => deletePuzzle?.(puzzle.id));
      actions.append(deleteButton);
    }
    body.append(top, title, description, meta, actions);
    card.append(preview, body);
    return card;
  }

  function renderLibrary() {
    const state = getState();
    const search = $('searchInput').value.trim().toLocaleLowerCase();
    const difficulty = $('difficultyFilter').value;
    const size = $('sizeFilter').value;
    const theme = $('themeFilter').value;
    const progress = $('progressFilter').value;
    const sort = $('sortFilter').value;
    let puzzles = getPuzzles().filter((puzzle) => {
      const title = puzzleTitle(puzzle).toLocaleLowerCase();
      const text = `${title} ${puzzleDescription(puzzle).toLocaleLowerCase()} ${themeLabel(puzzle.theme).toLocaleLowerCase()}`;
      const custom = state.customPuzzles.some((item) => item.id === puzzle.id);
      if (search && !text.includes(search)) return false;
      if (difficulty !== 'all' && puzzle.difficulty !== difficulty) return false;
      const longestSide = Math.max(puzzle.matrix.length, puzzle.matrix[0].length);
      if (size === 'small' && longestSide > 5) return false;
      if (size === 'medium' && (longestSide < 6 || longestSide > 10)) return false;
      if (size === 'large' && (longestSide < 11 || longestSide > 15)) return false;
      if (size === 'xlarge' && (longestSide < 16 || longestSide > 50)) return false;
      if (theme === 'My creations' && !custom) return false;
      if (theme !== 'all' && theme !== 'My creations' && puzzle.theme !== theme) return false;
      if (progress === 'completed' && !state.completed[puzzle.id]) return false;
      if (progress === 'in-progress' && (!state.progress[puzzle.id] || state.completed[puzzle.id])) return false;
      if (progress === 'not-started' && (state.progress[puzzle.id] || state.completed[puzzle.id])) return false;
      return true;
    });
    if (sort === 'name') puzzles.sort((a, b) => puzzleTitle(a).localeCompare(puzzleTitle(b)));
    if (sort === 'size') puzzles.sort((a, b) => a.matrix.length * a.matrix[0].length - b.matrix.length * b.matrix[0].length);
    if (sort === 'newest') puzzles.sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
    if (sort === 'popular') puzzles.sort((a, b) => (Number(state.playCounts?.[b.id]) || 0) - (Number(state.playCounts?.[a.id]) || 0));
    $('libraryCount').textContent = t('library.puzzleCount', { count: puzzles.length });
    const grid = $('libraryGrid');
    grid.replaceChildren();
    for (const puzzle of puzzles) grid.append(renderPuzzleCard(puzzle));
    $('libraryEmpty').hidden = puzzles.length > 0;
  }

  function renderProgress() {
    const state = getState();
    const stats = calculateProgressStats(state, getPuzzles());
    $('progressSolved').textContent = String(stats.puzzlesSolved);
    $('progressStarted').textContent = String(stats.puzzlesStarted);
    $('progressStreak').textContent = String(stats.currentDailyStreak);
    $('progressCompletion').textContent = `${stats.completionRate}%`;
    $('progressBestTime').textContent = stats.bestTimeMs === null ? '—' : formatTime(stats.bestTimeMs);
    $('progressAverageTime').textContent = stats.averageTimeMs === null ? '—' : formatTime(stats.averageTimeMs);
    $('progressLongestStreak').textContent = String(stats.longestDailyStreak);
    const breakdown = $('difficultyBreakdown');
    breakdown.replaceChildren();
    for (const [level, key] of Object.entries(difficultyKeys)) {
      const count = stats.solvedByDifficulty[level] || 0;
      const row = document.createElement('div');
      row.className = 'breakdown-row';
      const label = document.createElement('span');
      label.textContent = t(key);
      const track = document.createElement('span');
      track.className = 'breakdown-track';
      const fill = document.createElement('i');
      fill.style.width = `${solvedCount() ? Math.round(count / solvedCount() * 100) : 0}%`;
      track.append(fill);
      const value = document.createElement('strong');
      value.textContent = String(count);
      row.append(label, track, value);
      breakdown.append(row);
    }
    const list = $('achievementList');
    list.replaceChildren();
    achievements.forEach((achievement, index) => {
      const earned = achievement.earned();
      const row = document.createElement('div');
      row.className = `achievement-item${earned ? ' is-earned' : ''}`;
      const mark = document.createElement('span');
      mark.className = 'achievement-mark';
      mark.textContent = String(index + 1).padStart(2, '0');
      const copy = document.createElement('span');
      copy.className = 'achievement-copy';
      const name = document.createElement('strong');
      name.textContent = t(achievement.name);
      const description = document.createElement('small');
      description.textContent = t(achievement.description);
      copy.append(name, description);
      const status = document.createElement('span');
      status.className = 'achievement-state';
      status.textContent = t(earned ? 'stats.earned' : 'stats.notYet');
      row.append(mark, copy, status);
      list.append(row);
    });
    renderActivity($('progressActivityList'), $('progressActivityEmpty'));
  }

  function bind() {
    $('searchInput').addEventListener('input', renderLibrary);
    ['difficultyFilter', 'sizeFilter', 'themeFilter', 'progressFilter', 'sortFilter'].forEach((id) => $(id).addEventListener('change', renderLibrary));
    $('clearFiltersButton').addEventListener('click', () => {
      $('searchInput').value = '';
      $('difficultyFilter').value = 'all';
      $('sizeFilter').value = 'all';
      $('themeFilter').value = 'all';
      $('progressFilter').value = 'all';
      $('sortFilter').value = 'featured';
      renderLibrary();
    });
  }

  return { renderDashboard, renderLibrary, renderProgress, getResumeId: resumeId, bind };
}
