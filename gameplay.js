import {
  copyGrid,
  countCorrectFilled,
  countFilled,
  countIncorrectFilled,
  generateClues,
  isSolved,
  makeBlankGrid,
  normalizeMatrix,
} from './nonogram-engine.js';

const $ = (id) => document.getElementById(id);
const MAX_HISTORY = 120;

function formatTime(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function lineMatches(gridLine, solutionLine) {
  return solutionLine.every((cell, index) => cell ? gridLine[index] === 1 : gridLine[index] !== 1);
}

export function createGameplay(options) {
  const {
    t,
    getPuzzle,
    getProgress,
    getSettings,
    onProgress,
    onCompleted,
    navigate,
    requestConfirm,
  } = options;
  let current = null;
  let mode = 'fill';
  let undoStack = [];
  let redoStack = [];
  let clock = null;

  function elapsedNow() {
    if (!current) return 0;
    return current.elapsedMs + (current.startedAt ? Date.now() - current.startedAt : 0);
  }

  function persist() {
    if (!current) return;
    onProgress(current.puzzle.id, {
      grid: copyGrid(current.grid),
      elapsedMs: elapsedNow(),
      updatedAt: new Date().toISOString(),
      isDaily: current.isDaily,
    });
  }

  function updateTimer() {
    const timer = $('gameTimer');
    const timerWrap = document.querySelector('.timer-wrap');
    if (timer) timer.textContent = formatTime(elapsedNow());
    if (timerWrap) timerWrap.hidden = !getSettings().timer;
  }

  function pause() {
    if (!current || !current.startedAt) return;
    current.elapsedMs = elapsedNow();
    current.startedAt = null;
    if (clock) window.clearInterval(clock);
    clock = null;
    updateTimer();
    persist();
  }

  function runClock() {
    if (!current || current.startedAt || document.hidden || $('view-play')?.hidden) return;
    current.startedAt = Date.now();
    updateTimer();
    clock = window.setInterval(() => {
      updateTimer();
      if (Math.floor(elapsedNow() / 1000) % 15 === 0) persist();
    }, 1000);
  }

  function setFeedback(message, state = '') {
    const feedback = $('gameFeedback');
    if (!feedback) return;
    feedback.textContent = message;
    feedback.classList.toggle('is-error', state === 'error');
    feedback.classList.toggle('is-success', state === 'success');
  }

  function setMode(nextMode) {
    mode = nextMode === 'mark' ? 'mark' : 'fill';
    const fill = $('fillModeButton');
    const mark = $('markModeButton');
    fill?.classList.toggle('is-active', mode === 'fill');
    mark?.classList.toggle('is-active', mode === 'mark');
    fill?.setAttribute('aria-pressed', String(mode === 'fill'));
    mark?.setAttribute('aria-pressed', String(mode === 'mark'));
  }

  function updateHistoryButtons() {
    const undo = $('undoButton');
    const redo = $('redoButton');
    if (undo) undo.disabled = undoStack.length === 0;
    if (redo) redo.disabled = redoStack.length === 0;
  }

  function renderClue(container, clue, complete) {
    const values = clue.length ? clue : [0];
    for (const value of values) {
      const number = document.createElement('span');
      number.className = `clue-number${complete ? ' is-complete' : ''}`;
      number.textContent = String(value);
      container.append(number);
    }
  }

  function render() {
    const card = $('gameCard');
    const empty = $('gameEmpty');
    if (!current) {
      if (card) card.hidden = true;
      if (empty) empty.hidden = false;
      if ($('gameTitle')) $('gameTitle').textContent = t('game.choosePuzzleTitle');
      if ($('gameMeta')) $('gameMeta').textContent = t('game.choosePrompt');
      return;
    }
    const puzzle = current.puzzle;
    const matrix = current.matrix;
    document.body.classList.toggle('color-mode-disabled', getSettings().colorEnabled === false);
    const height = matrix.length;
    const width = matrix[0].length;
    const clues = generateClues(matrix);
    const rowClues = $('rowClues');
    const columnClues = $('columnClues');
    const board = $('boardGrid');
    if (card) card.hidden = false;
    if (empty) empty.hidden = true;
    $('gameTitle').textContent = puzzle.titleKey ? t(puzzle.titleKey) : puzzle.title;
    $('gameMeta').textContent = t('library.puzzleMeta', {
      width,
      height,
      theme: puzzle.themeKey ? t(puzzle.themeKey) : t(`theme.${String(puzzle.theme || 'nature').toLowerCase().replaceAll(' ', '')}`),
    });
    $('gamePuzzleMeta').textContent = t(`difficulty.${String(puzzle.difficulty || 'beginner').toLowerCase()}`);
    rowClues.replaceChildren();
    columnClues.replaceChildren();
    board.replaceChildren();
    board.style.setProperty('--grid-cols', String(width));
    board.style.setProperty('--grid-rows', String(height));
    columnClues.style.setProperty('--grid-cols', String(width));
    rowClues.style.setProperty('--grid-rows', String(height));
    columnClues.style.setProperty('--max-col-clues', String(Math.max(1, ...clues.columns.map((line) => line.length))));
    board.setAttribute('aria-rowcount', String(height));
    board.setAttribute('aria-colcount', String(width));

    for (let row = 0; row < height; row += 1) {
      const clueRow = document.createElement('div');
      clueRow.className = 'row-clue';
      clueRow.setAttribute('aria-hidden', 'true');
      renderClue(clueRow, clues.rows[row], lineMatches(current.grid[row], matrix[row]));
      rowClues.append(clueRow);
    }
    for (let column = 0; column < width; column += 1) {
      const clueColumn = document.createElement('div');
      clueColumn.className = 'clue-stack';
      clueColumn.setAttribute('aria-hidden', 'true');
      const columnGrid = matrix.map((row) => row[column]);
      const playerColumn = current.grid.map((row) => row[column]);
      renderClue(clueColumn, clues.columns[column], lineMatches(playerColumn, columnGrid));
      columnClues.append(clueColumn);
    }
    const highlight = Boolean(getSettings().highlight);
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const value = current.grid[row][column];
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'board-cell';
        cell.setAttribute('role', 'gridcell');
        cell.dataset.row = String(row);
        cell.dataset.column = String(column);
        cell.setAttribute('aria-label', t('game.cellLabel', {
          row: row + 1,
          column: column + 1,
          state: t(value === 1 ? 'game.cellFilled' : value === 2 ? 'game.cellMarked' : 'game.cellUnknown'),
        }));
        cell.setAttribute('aria-selected', String(current.focus.row === row && current.focus.column === column));
        cell.tabIndex = current.focus.row === row && current.focus.column === column ? 0 : -1;
        if (value === 1) cell.classList.add('is-filled');
        if (value === 2) cell.classList.add('is-marked');
        if (row === current.focus.row || column === current.focus.column) {
          if (highlight) cell.classList.add('is-active-line');
        }
        if (row === current.focus.row && column === current.focus.column) cell.classList.add('is-selected');
        if ((column + 1) % 5 === 0 && column < width - 1) cell.classList.add('is-major-column');
        if ((row + 1) % 5 === 0 && row < height - 1) cell.classList.add('is-major-row');
        board.append(cell);
      }
    }
    setMode(mode);
    updateHistoryButtons();
    updateTimer();
  }

  function focusCell(row, column) {
    current.focus = {
      row: Math.max(0, Math.min(current.matrix.length - 1, row)),
      column: Math.max(0, Math.min(current.matrix[0].length - 1, column)),
    };
    render();
    document.querySelector(`#boardGrid [data-row="${current.focus.row}"][data-column="${current.focus.column}"]`)?.focus({ preventScroll: true });
  }

  function finish() {
    if (!current) return;
    const completed = current;
    const duration = elapsedNow();
    current = null;
    if (clock) window.clearInterval(clock);
    clock = null;
    render();
    onCompleted(completed.puzzle, duration, completed.isDaily);
  }

  function makeMove(row, column, forcedMode = mode) {
    if (!current) return;
    const oldValue = current.grid[row]?.[column];
    if (oldValue === undefined) return;
    const nextValue = forcedMode === 'mark' ? (oldValue === 2 ? 0 : 2) : (oldValue === 1 ? 0 : 1);
    if (nextValue === oldValue) return;
    undoStack.push(copyGrid(current.grid));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    current.grid[row][column] = nextValue;
    current.focus = { row, column };
    setFeedback('');
    if (isSolved(current.grid, current.matrix)) {
      finish();
      return;
    }
    render();
    setFeedback('');
    persist();
    document.querySelector(`#boardGrid [data-row="${row}"][data-column="${column}"]`)?.focus({ preventScroll: true });
  }

  function undo() {
    if (!current || !undoStack.length) {
      setFeedback(t('game.noUndo'));
      return;
    }
    redoStack.push(copyGrid(current.grid));
    current.grid = undoStack.pop();
    render();
    persist();
  }

  function redo() {
    if (!current || !redoStack.length) {
      setFeedback(t('game.noRedo'));
      return;
    }
    undoStack.push(copyGrid(current.grid));
    current.grid = redoStack.pop();
    render();
    if (isSolved(current.grid, current.matrix)) finish();
    else persist();
  }

  function reset() {
    if (!current) return;
    requestConfirm('game.resetTitle', 'game.resetMessage', () => {
      current.grid = makeBlankGrid(current.matrix.length, current.matrix[0].length);
      current.elapsedMs = 0;
      current.startedAt = Date.now();
      undoStack = [];
      redoStack = [];
      setFeedback(t('game.resetDone'));
      render();
      persist();
    });
  }

  function check() {
    if (!current) return;
    const mistakes = countIncorrectFilled(current.grid, current.matrix);
    if (mistakes) setFeedback(t('game.checkMistakes', { count: mistakes }), 'error');
    else setFeedback(t('game.checkAlmost'));
  }

  function handleBoardClick(event) {
    const cell = event.target.closest('.board-cell');
    if (!cell || !current || !$('boardGrid').contains(cell)) return;
    makeMove(Number(cell.dataset.row), Number(cell.dataset.column));
  }

  function handleBoardKeydown(event) {
    const cell = event.target.closest('.board-cell');
    if (!cell || !current) return;
    const row = Number(cell.dataset.row);
    const column = Number(cell.dataset.column);
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[event.key]) {
      event.preventDefault();
      focusCell(row + moves[event.key][0], column + moves[event.key][1]);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      makeMove(row, column);
    } else if (event.key.toLowerCase() === 'x') {
      event.preventDefault();
      setMode('mark');
      makeMove(row, column, 'mark');
    } else if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      setMode('fill');
      makeMove(row, column, 'fill');
    }
  }

  $('boardGrid')?.addEventListener('click', handleBoardClick);
  $('boardGrid')?.addEventListener('keydown', handleBoardKeydown);
  $('fillModeButton')?.addEventListener('click', () => setMode('fill'));
  $('markModeButton')?.addEventListener('click', () => setMode('mark'));
  $('undoButton')?.addEventListener('click', undo);
  $('redoButton')?.addEventListener('click', redo);
  $('checkButton')?.addEventListener('click', check);
  $('resetButton')?.addEventListener('click', reset);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (document.getElementById('view-play') && !document.getElementById('view-play').hidden) runClock();
  });

  return {
    start(puzzleId, daily = false) {
      const puzzle = getPuzzle(puzzleId);
      if (!puzzle) {
        setFeedback(t('game.invalidPuzzle'), 'error');
        return false;
      }
      let matrix;
      try {
        matrix = normalizeMatrix(puzzle.matrix || puzzle.solution);
      } catch {
        setFeedback(t('game.invalidPuzzle'), 'error');
        return false;
      }
      const saved = getProgress(puzzleId);
      const savedGrid = saved?.grid;
      const gridIsValid = Array.isArray(savedGrid) && savedGrid.length === matrix.length && savedGrid.every((row) => Array.isArray(row) && row.length === matrix[0].length && row.every((cell) => [0, 1, 2].includes(cell)));
      if (clock) window.clearInterval(clock);
      undoStack = [];
      redoStack = [];
      current = {
        puzzle,
        matrix,
        grid: gridIsValid ? copyGrid(savedGrid) : makeBlankGrid(matrix.length, matrix[0].length),
        elapsedMs: Math.max(0, Number(saved?.elapsedMs) || 0),
        startedAt: null,
        isDaily: Boolean(daily || saved?.isDaily),
        focus: { row: 0, column: 0 },
      };
      setMode('fill');
      render();
      persist();
      navigate('play');
      runClock();
      return true;
    },
    show() {
      render();
      if (current && !$('view-play')?.hidden) runClock();
    },
    refresh() {
      render();
      updateTimer();
    },
    discard() {
      if (clock) window.clearInterval(clock);
      clock = null;
      current = null;
      undoStack = [];
      redoStack = [];
      render();
    },
    pause,
    getCurrentId() {
      return current?.puzzle.id || null;
    },
    getCurrentPuzzle() {
      return current?.puzzle || null;
    },
    getProgressPercent(puzzleId, puzzleMatrix) {
      const progress = current?.puzzle.id === puzzleId ? current : getProgress(puzzleId);
      const matrix = puzzleMatrix;
      if (!progress || !Array.isArray(progress.grid) || !Array.isArray(matrix)) return 0;
      const targetCount = countFilled(matrix);
      if (!targetCount) return 0;
      const correct = countCorrectFilled(progress.grid, matrix);
      return Math.round(Math.min(100, correct / targetCount * 100));
    },
  };
}
