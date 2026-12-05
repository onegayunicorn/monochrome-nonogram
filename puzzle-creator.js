import { inspectPuzzle, matrixToRows, normalizeMatrix } from './nonogram-engine.js';
import { validatePuzzle } from './puzzle-validator.js';

const $ = (id) => document.getElementById(id);

export function createPuzzleCreator(options) {
  const { t, getState, scheduleSave, renderLibrary, showNotice, requestConfirm } = options;
  let matrix = Array.from({ length: 5 }, () => Array(5).fill(0));
  let mode = 'draw';
  let matrixSource = 'drawn';

  function setFeedback(message, kind = '') {
    const feedback = $('creatorFeedback');
    feedback.textContent = message;
    feedback.classList.toggle('is-error', kind === 'error');
    feedback.classList.toggle('is-success', kind === 'success');
  }

  function render() {
    const grid = $('editorGrid');
    if (!grid) return;
    grid.replaceChildren();
    const height = matrix.length;
    const width = matrix[0]?.length || 5;
    grid.style.setProperty('--editor-cols', String(width));
    $('editorDimensions').textContent = `${width} × ${height}`;
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `editor-cell${matrix[row][column] ? ' is-filled' : ''}`;
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', t('creator.editorCellLabel', {
          row: row + 1,
          column: column + 1,
          state: t(matrix[row][column] ? 'game.cellFilled' : 'game.cellUnknown'),
        }));
        cell.dataset.row = String(row);
        cell.dataset.column = String(column);
        grid.append(cell);
      }
    }
    const inspection = inspectPuzzle(matrix);
    $('editorCluePreview').textContent = inspection.valid
      ? t('creator.clueSummary', {
        rows: inspection.clues.rows.map((line) => line.join(' ')).join(' / '),
        columns: inspection.clues.columns.map((line) => line.join(' ')).join(' / '),
      })
      : t('creator.drawForClues');
  }

  function setMode(nextMode) {
    mode = nextMode === 'erase' ? 'erase' : 'draw';
    $('drawModeButton').classList.toggle('is-active', mode === 'draw');
    $('eraseModeButton').classList.toggle('is-active', mode === 'erase');
    $('drawModeButton').setAttribute('aria-pressed', String(mode === 'draw'));
    $('eraseModeButton').setAttribute('aria-pressed', String(mode === 'erase'));
  }

  function applySize() {
    const width = Number($('creatorWidth').value);
    const height = Number($('creatorHeight').value);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 5 || width > 50 || height < 5 || height > 50) {
      setFeedback(t('creator.resizeReset'), 'error');
      return;
    }
    const resize = () => {
      matrix = Array.from({ length: height }, () => Array(width).fill(0));
      matrixSource = 'drawn';
      render();
      setFeedback(t('creator.dimensionsChanged', { width, height }));
    };
    if (matrix.some((row) => row.some(Boolean)) && (width !== matrix[0].length || height !== matrix.length)) {
      requestConfirm('dialog.confirmTitle', 'creator.resizeReset', resize);
    } else resize();
  }

  function save(event) {
    event.preventDefault();
    const title = $('creatorName').value.trim();
    const inspection = validatePuzzle(matrix);
    if (!title) { setFeedback(t('creator.nameRequired'), 'error'); $('creatorName').focus(); return; }
    if (!inspection.valid) { setFeedback(t('creator.patternNeedsSquares'), 'error'); return; }
    let normalized;
    let audit;
    try {
      normalized = normalizeMatrix(matrix);
      audit = inspectPuzzle(normalized);
    } catch {
      setFeedback(t('creator.patternNeedsSquares'), 'error');
      return;
    }
    if (!audit.valid) { setFeedback(t('creator.patternNeedsSquares'), 'error'); return; }
    const puzzle = {
      id: `custom-${Date.now()}`,
      title,
      description: $('creatorDescription').value.trim(),
      theme: $('creatorTheme').value,
      difficulty: $('creatorDifficulty').value,
      matrix: normalized,
      solution: matrixToRows(normalized),
      clues: audit.clues,
      filledCells: audit.filled,
      source: matrixSource,
      audit: { width: audit.width, height: audit.height, filled: audit.filled, clues: audit.clues, checkedAt: new Date().toISOString() },
      createdAt: new Date().toISOString(),
    };
    getState().customPuzzles.unshift(puzzle);
    scheduleSave();
    renderLibrary();
    setFeedback(t('creator.savedPuzzle', { title }), 'success');
    showNotice(t('creator.savedPuzzle', { title }), 'success');
  }

  function bind() {
    $('creatorForm').addEventListener('submit', save);
    $('resizeEditorButton').addEventListener('click', applySize);
    $('fiftyGridButton').addEventListener('click', () => {
      $('creatorWidth').value = '50';
      $('creatorHeight').value = '50';
      applySize();
    });
    $('drawModeButton').addEventListener('click', () => setMode('draw'));
    $('eraseModeButton').addEventListener('click', () => setMode('erase'));
    $('editorGrid').addEventListener('click', (event) => {
      const cell = event.target.closest('.editor-cell');
      if (!cell) return;
      const row = Number(cell.dataset.row);
      const column = Number(cell.dataset.column);
      matrix[row][column] = mode === 'draw' ? 1 : 0;
      matrixSource = 'drawn';
      render();
      $('editorGrid').querySelector(`[data-row="${row}"][data-column="${column}"]`)?.focus({ preventScroll: true });
    });
    $('clearEditorButton').addEventListener('click', () => {
      matrix = matrix.map((row) => row.map(() => 0));
      matrixSource = 'drawn';
      render();
      setFeedback('');
    });
    $('validatePatternButton').addEventListener('click', () => {
      const inspection = validatePuzzle(matrix, { checkUniqueness: true });
      if (!inspection.valid) {
        setFeedback(t('creator.patternNeedsSquares'), 'error');
        return;
      }
      const messages = {
        unique: t('creator.patternUnique', { filled: inspection.filled }),
        multiple: t('creator.patternAmbiguous'),
        none: t('creator.patternNoSolution'),
        invalid: t('creator.patternNoSolution'),
        inconclusive: t('creator.patternCheckLimit'),
      };
      setFeedback(messages[inspection.solutionStatus] || t('creator.patternCheckLimit'), inspection.solutionStatus === 'unique' ? 'success' : inspection.solutionStatus === 'multiple' || inspection.solutionStatus === 'none' ? 'error' : '');
    });
  }

  function loadMatrix(nextMatrix, options = {}) {
    if (!Array.isArray(nextMatrix) || !nextMatrix.length || !Array.isArray(nextMatrix[0])) return false;
    const height = Math.max(5, Math.min(50, nextMatrix.length));
    const width = Math.max(5, Math.min(50, nextMatrix[0].length));
    matrix = Array.from({ length: height }, (_, row) => Array.from({ length: width }, (_, column) => nextMatrix[row]?.[column] ? 1 : 0));
    matrixSource = options.source || 'imported';
    $('creatorWidth').value = String(width);
    $('creatorHeight').value = String(height);
    render();
    return true;
  }

  return { render, bind, loadMatrix, getMatrix: () => matrix.map((row) => row.slice()) };
}
