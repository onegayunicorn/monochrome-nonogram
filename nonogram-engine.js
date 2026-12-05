export function normalizeMatrix(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error('Puzzle grid is empty.');
  }
  const matrix = input.map((row) => {
    if (typeof row === 'string') return Array.from(row, (cell) => cell === '1' ? 1 : 0);
    if (!Array.isArray(row)) throw new Error('Puzzle row is invalid.');
    return row.map((cell) => cell === 1 || cell === true ? 1 : 0);
  });
  const width = matrix[0]?.length ?? 0;
  if (width < 1 || width > 50 || matrix.length > 50 || matrix.some((row) => row.length !== width)) {
    throw new Error('Puzzle dimensions are not valid.');
  }
  return matrix;
}

export function matrixToRows(matrix) {
  return normalizeMatrix(matrix).map((row) => row.map((cell) => cell ? '1' : '0').join(''));
}

export function cluesForLine(line) {
  const runs = [];
  let run = 0;
  for (const cell of line) {
    if (cell === 1 || cell === true || cell === '1') {
      run += 1;
    } else if (run > 0) {
      runs.push(run);
      run = 0;
    }
  }
  if (run > 0) runs.push(run);
  return runs.length ? runs : [0];
}

export function generateClues(input) {
  const matrix = normalizeMatrix(input);
  const height = matrix.length;
  const width = matrix[0].length;
  const rows = matrix.map((row) => cluesForLine(row));
  const columns = Array.from({ length: width }, (_, column) =>
    cluesForLine(matrix.map((row) => row[column])),
  );
  return { rows, columns, width, height };
}

export function makeBlankGrid(height, width) {
  const safeHeight = Math.max(1, Math.min(50, Math.floor(Number(height) || 1)));
  const safeWidth = Math.max(1, Math.min(50, Math.floor(Number(width) || 1)));
  return Array.from({ length: safeHeight }, () => Array(safeWidth).fill(0));
}

export function copyGrid(grid) {
  return Array.isArray(grid) ? grid.map((row) => Array.isArray(row) ? row.slice() : []) : [];
}

export function countFilled(grid) {
  return grid.reduce((total, row) => total + row.filter((cell) => cell === 1).length, 0);
}

export function countIncorrectFilled(grid, solutionInput) {
  const solution = normalizeMatrix(solutionInput);
  let mistakes = 0;
  for (let row = 0; row < solution.length; row += 1) {
    for (let column = 0; column < solution[0].length; column += 1) {
      if (grid[row]?.[column] === 1 && solution[row][column] !== 1) mistakes += 1;
    }
  }
  return mistakes;
}

export function countCorrectFilled(grid, solutionInput) {
  const solution = normalizeMatrix(solutionInput);
  let correct = 0;
  for (let row = 0; row < solution.length; row += 1) {
    for (let column = 0; column < solution[0].length; column += 1) {
      if (grid[row]?.[column] === 1 && solution[row][column] === 1) correct += 1;
    }
  }
  return correct;
}

export function isSolved(grid, solutionInput) {
  const solution = normalizeMatrix(solutionInput);
  if (!Array.isArray(grid) || grid.length !== solution.length) return false;
  for (let row = 0; row < solution.length; row += 1) {
    if (!Array.isArray(grid[row]) || grid[row].length !== solution[0].length) return false;
    for (let column = 0; column < solution[0].length; column += 1) {
      if (solution[row][column] === 1 && grid[row][column] !== 1) return false;
      if (solution[row][column] === 0 && grid[row][column] === 1) return false;
    }
  }
  return true;
}

export function inspectPuzzle(input) {
  try {
    const matrix = normalizeMatrix(input);
    const filled = countFilled(matrix);
    return {
      valid: filled > 0,
      width: matrix[0].length,
      height: matrix.length,
      filled,
      clues: generateClues(matrix),
      error: filled > 0 ? '' : 'Draw at least one filled square.',
    };
  } catch (error) {
    return { valid: false, width: 0, height: 0, filled: 0, clues: null, error: error.message };
  }
}
