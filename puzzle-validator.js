import { generateClues, normalizeMatrix } from './nonogram-engine.js';

const MAX_DIMENSION = 50;
const DEFAULT_NODE_LIMIT = 50000;
const DEFAULT_PATTERN_LIMIT = 50000;

function isBinaryCell(value) {
  return value === 0 || value === 1 || value === false || value === true || value === '0' || value === '1';
}

function inspectInput(input) {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Puzzle grid is empty.' };
  for (const row of input) {
    if (typeof row === 'string') {
      if (!/^[01]+$/.test(row)) return { error: 'Puzzle rows must contain only zeroes and ones.' };
    } else if (!Array.isArray(row) || row.some((cell) => !isBinaryCell(cell))) {
      return { error: 'Puzzle cells must contain only zeroes and ones.' };
    }
  }
  try {
    const matrix = normalizeMatrix(input);
    if (matrix.length > MAX_DIMENSION || matrix[0].length > MAX_DIMENSION) {
      return { error: `Puzzle dimensions cannot exceed ${MAX_DIMENSION} cells.` };
    }
    return { matrix };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Puzzle dimensions are invalid.' };
  }
}

function normalizeClue(clue, lineLength) {
  if (!Array.isArray(clue)) return null;
  if (clue.length === 0 || (clue.length === 1 && clue[0] === 0)) return [];
  if (clue.some((run) => !Number.isInteger(run) || run < 1)) return null;
  const minimum = clue.reduce((sum, run) => sum + run, 0) + clue.length - 1;
  return minimum <= lineLength ? clue.slice() : null;
}

function sameClueSet(actual, provided, lineCount, lineLength) {
  if (!Array.isArray(provided) || provided.length !== lineCount) return false;
  for (let index = 0; index < lineCount; index += 1) {
    const expected = normalizeClue(actual[index], lineLength);
    const received = normalizeClue(provided[index], lineLength);
    if (!expected || !received || expected.length !== received.length) return false;
    if (expected.some((run, runIndex) => run !== received[runIndex])) return false;
  }
  return true;
}

function buildLinePatterns(length, clue, limit) {
  const runs = normalizeClue(clue, length);
  if (!runs) return { patterns: [], invalid: true, overflow: false };
  if (!runs.length) return { patterns: ['0'.repeat(length)], invalid: false, overflow: false };

  const patterns = [];
  const cells = Array(length).fill('0');
  let overflow = false;
  const suffixLengths = Array(runs.length + 1).fill(0);
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    suffixLengths[index] = suffixLengths[index + 1] + runs[index];
  }

  function place(runIndex, earliestStart) {
    if (overflow) return;
    if (runIndex === runs.length) {
      patterns.push(cells.join(''));
      if (patterns.length > limit) overflow = true;
      return;
    }
    const separatorsAfter = runs.length - runIndex - 1;
    const latestStart = length - suffixLengths[runIndex] - separatorsAfter;
    for (let start = earliestStart; start <= latestStart; start += 1) {
      for (let offset = 0; offset < runs[runIndex]; offset += 1) cells[start + offset] = '1';
      if (runIndex === runs.length - 1) {
        patterns.push(cells.join(''));
        if (patterns.length > limit) overflow = true;
      } else {
        place(runIndex + 1, start + runs[runIndex] + 1);
      }
      for (let offset = 0; offset < runs[runIndex]; offset += 1) cells[start + offset] = '0';
      if (overflow) return;
    }
  }

  place(0, 0);
  return { patterns, invalid: false, overflow };
}

function canFinishColumn(clue, state, rowsRemaining) {
  if (state.index > clue.length) return false;
  let required = 0;
  if (state.run > 0) {
    if (state.index >= clue.length || state.run > clue[state.index]) return false;
    required += clue[state.index] - state.run;
    for (let index = state.index + 1; index < clue.length; index += 1) required += clue[index];
    required += clue.length - state.index - 1;
  } else {
    for (let index = state.index; index < clue.length; index += 1) required += clue[index];
    required += Math.max(0, clue.length - state.index - 1);
  }
  return required <= rowsRemaining;
}

function advanceColumn(clue, state, filled) {
  if (filled) {
    if (state.index >= clue.length || state.run + 1 > clue[state.index]) return null;
    return { index: state.index, run: state.run + 1 };
  }
  if (state.run === 0) return { index: state.index, run: 0 };
  if (state.index >= clue.length || state.run !== clue[state.index]) return null;
  return { index: state.index + 1, run: 0 };
}

function columnIsComplete(clue, state) {
  let index = state.index;
  if (state.run > 0) {
    if (index >= clue.length || state.run !== clue[index]) return false;
    index += 1;
  }
  return index === clue.length;
}

export function countSolutionsFromClues(rowClues, columnClues, width, height, options = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    return { status: 'invalid', solutionCount: 0, nodes: 0 };
  }
  if (!Array.isArray(rowClues) || rowClues.length !== height || !Array.isArray(columnClues) || columnClues.length !== width) {
    return { status: 'invalid', solutionCount: 0, nodes: 0 };
  }

  const rows = rowClues.map((clue) => normalizeClue(clue, width));
  const columns = columnClues.map((clue) => normalizeClue(clue, height));
  if (rows.some((clue) => clue === null) || columns.some((clue) => clue === null)) {
    return { status: 'invalid', solutionCount: 0, nodes: 0 };
  }

  const patternLimit = Math.max(1, Math.min(250000, Number(options.maxPatterns) || DEFAULT_PATTERN_LIMIT));
  const patterns = rows.map((clue) => buildLinePatterns(width, clue, patternLimit));
  if (patterns.some((result) => result.invalid)) return { status: 'invalid', solutionCount: 0, nodes: 0 };
  if (patterns.some((result) => result.overflow)) return { status: 'inconclusive', solutionCount: 0, nodes: 0 };
  if (patterns.some((result) => result.patterns.length === 0)) return { status: 'none', solutionCount: 0, nodes: 0 };

  const nodeLimit = Math.max(100, Math.min(1000000, Number(options.maxNodes) || DEFAULT_NODE_LIMIT));
  const initial = Array.from({ length: width }, () => ({ index: 0, run: 0 }));
  let nodes = 0;
  let solutionCount = 0;
  let exhausted = false;

  function visit(rowIndex, states) {
    if (solutionCount >= 2 || exhausted) return;
    if (rowIndex === height) {
      if (columns.every((clue, index) => columnIsComplete(clue, states[index]))) solutionCount += 1;
      return;
    }
    const rowsRemaining = height - rowIndex - 1;
    for (const pattern of patterns[rowIndex].patterns) {
      nodes += 1;
      if (nodes > nodeLimit) { exhausted = true; return; }
      const nextStates = Array(width);
      let possible = true;
      for (let column = 0; column < width; column += 1) {
        const next = advanceColumn(columns[column], states[column], pattern[column] === '1');
        if (!next || !canFinishColumn(columns[column], next, rowsRemaining)) {
          possible = false;
          break;
        }
        nextStates[column] = next;
      }
      if (possible) visit(rowIndex + 1, nextStates);
      if (solutionCount >= 2 || exhausted) return;
    }
  }

  visit(0, initial);
  const status = solutionCount > 1 ? 'multiple' : exhausted ? 'inconclusive' : solutionCount === 1 ? 'unique' : 'none';
  return { status, solutionCount, nodes };
}

export function validatePuzzle(input, options = {}) {
  const inspected = inspectInput(input);
  if (!inspected.matrix) return { valid: false, errors: [inspected.error], width: 0, height: 0, filled: 0, clues: null, solutionStatus: 'not-checked', solutionCount: null };

  const matrix = inspected.matrix;
  const height = matrix.length;
  const width = matrix[0].length;
  const filled = matrix.reduce((sum, row) => sum + row.reduce((rowSum, value) => rowSum + value, 0), 0);
  const errors = [];
  if (filled === 0) errors.push('Draw at least one filled square.');
  if (options.width !== undefined && options.width !== width) errors.push('Puzzle width does not match the grid.');
  if (options.height !== undefined && options.height !== height) errors.push('Puzzle height does not match the grid.');

  const clues = generateClues(matrix);
  if (options.rowClues && !sameClueSet(clues.rows, options.rowClues, height, width)) errors.push('Row clues do not match the solution.');
  if (options.columnClues && !sameClueSet(clues.columns, options.columnClues, width, height)) errors.push('Column clues do not match the solution.');

  let uniqueness = { status: 'not-checked', solutionCount: null, nodes: 0 };
  if (options.checkUniqueness && errors.length === 0) {
    uniqueness = countSolutionsFromClues(clues.rows, clues.columns, width, height, options);
    if (uniqueness.status === 'none' || uniqueness.status === 'invalid') errors.push('The generated clues do not describe a valid solution.');
  }

  return {
    valid: errors.length === 0,
    errors,
    width,
    height,
    filled,
    clues,
    solutionStatus: uniqueness.status,
    solutionCount: uniqueness.solutionCount,
    searchNodes: uniqueness.nodes,
  };
}
