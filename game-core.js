class Fraction {
  constructor(n, d = 1n) {
    if (d === 0n) throw new Error('Знаменатель дроби должен быть ненулевым.');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    let a = n < 0n ? -n : n;
    let b = d;
    while (b !== 0n) [a, b] = [b, a % b];
    this.n = n / a;
    this.d = d / a;
  }

  static parse(input) {
    if (input instanceof Fraction) return input;
    const value = String(input).trim().replaceAll('−', '-').replace(',', '.');
    const fraction = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(value);
    if (fraction) return new Fraction(BigInt(fraction[1]), BigInt(fraction[2]));
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
      throw new Error('Введите целое число, десятичную или обыкновенную дробь.');
    }
    const [whole, decimal = ''] = value.split('.');
    return new Fraction(BigInt(whole + decimal), 10n ** BigInt(decimal.length));
  }

  add(b) { return new Fraction(this.n * b.d + b.n * this.d, this.d * b.d); }
  sub(b) { return new Fraction(this.n * b.d - b.n * this.d, this.d * b.d); }
  mul(b) { return new Fraction(this.n * b.n, this.d * b.d); }
  div(b) { return new Fraction(this.n * b.d, this.d * b.n); }
  neg() { return new Fraction(-this.n, this.d); }

  compare(b) {
    const difference = this.n * b.d - b.n * this.d;
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  }

  eq(b) { return this.n === b.n && this.d === b.d; }
  isZero() { return this.n === 0n; }
  toString() { return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`; }
}

const ZERO = Fraction.parse(0);
const ONE = Fraction.parse(1);
const HALF = Fraction.parse('1/2');

function extremeIndex(values, maximize) {
  let best = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i].compare(values[best]) === (maximize ? 1 : -1)) best = i;
  }
  return best;
}

function transpose(matrix) {
  return matrix[0].map((_, j) => matrix.map(row => row[j]));
}

function basisVector(length, index) {
  return Array.from({ length }, (_, i) => i === index ? ONE : ZERO);
}

function getBounds(matrix) {
  const rowMinima = matrix.map(row => row[extremeIndex(row, false)]);
  const colMaxima = transpose(matrix).map(col => col[extremeIndex(col, true)]);
  const alpha = rowMinima[extremeIndex(rowMinima, true)];
  const beta = colMaxima[extremeIndex(colMaxima, false)];
  const maximin = rowMinima.flatMap((value, i) => value.eq(alpha) ? [i] : []);
  const minimax = colMaxima.flatMap((value, j) => value.eq(beta) ? [j] : []);
  return { rowMinima, colMaxima, alpha, beta, maximin, minimax };
}

function makeStrategies(length) {
  return Array.from({ length }, (_, i) => ({ indices: [i], weights: basisVector(length, i) }));
}

function findDominance(rows, maximize) {
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < rows.length; j++) {
      if (i === j) continue;
      const comparisons = rows[i].map((value, k) => value.compare(rows[j][k]));
      if (i < j && comparisons.every(order => order === 0)) {
        return { kind: 'duplicate', keep: i, remove: j };
      }
      const better = maximize ? 1 : -1;
      if (comparisons.includes(better) && !comparisons.includes(-better)) {
        return { kind: 'dominated', keep: i, remove: j };
      }
    }
  }
  return null;
}

function findSymmetry(matrix) {
  const columns = transpose(matrix);
  for (let i = 0; i < matrix.length; i++) {
    for (let j = i + 1; j < matrix.length; j++) {
      const used = new Set();
      const pairs = [];
      for (let k = 0; k < columns.length; k++) {
        const col = columns[k];
        if (used.has(k) || col[i].eq(col[j])) continue;
        const partner = columns.findIndex((other, l) => l > k && !used.has(l) &&
          other[i].eq(col[j]) && other[j].eq(col[i]) &&
          other.every((value, row) => row === i || row === j || value.eq(col[row])));
        if (partner === -1) break;
        used.add(k);
        used.add(partner);
        pairs.push([k, partner]);
      }
      const unequal = columns.filter(col => !col[i].eq(col[j])).length;
      if (unequal > 0 && used.size === unequal) return { rows: [[i, j]], cols: pairs };
    }
  }
  return null;
}

function mergeStrategies(strategies, pairs) {
  const merged = [...strategies];
  for (const [i, j] of pairs) {
    merged[i] = {
      indices: [...strategies[i].indices, ...strategies[j].indices].sort((a, b) => a - b),
      weights: strategies[i].weights.map((weight, k) => weight.add(strategies[j].weights[k]).mul(HALF))
    };
    merged[j] = null;
  }
  return merged.filter(Boolean);
}

function mergeMatrixRows(matrix, pairs) {
  const merged = [...matrix];
  for (const [i, j] of pairs) {
    merged[i] = matrix[i].map((value, k) => value.add(matrix[j][k]).mul(HALF));
    merged[j] = null;
  }
  return merged.filter(Boolean);
}

function simplifyGame(initial) {
  const steps = [];
  let game = initial;
  while (true) {
    const { matrix, rows, cols } = game;
    const rowChange = findDominance(matrix, true);
    const colChange = rowChange ? null : findDominance(transpose(matrix), false);
    const change = rowChange || colChange;
    let step;
    if (change) {
      const { remove } = change;
      game = rowChange ? {
        matrix: matrix.filter((_, i) => i !== remove), rows: rows.filter((_, i) => i !== remove), cols
      } : {
        matrix: matrix.map(row => row.filter((_, j) => j !== remove)), rows, cols: cols.filter((_, j) => j !== remove)
      };
      step = { ...change, side: rowChange ? 'A' : 'B' };
    } else {
      if (rows.length === 2 && cols.length === 2) break;
      const rowSymmetry = findSymmetry(matrix);
      const colSymmetry = rowSymmetry ? null : findSymmetry(transpose(matrix));
      if (!rowSymmetry && !colSymmetry) break;
      const pairs = rowSymmetry || { rows: colSymmetry.cols, cols: colSymmetry.rows };
      game = {
        matrix: transpose(mergeMatrixRows(transpose(mergeMatrixRows(matrix, pairs.rows)), pairs.cols)),
        rows: mergeStrategies(rows, pairs.rows), cols: mergeStrategies(cols, pairs.cols)
      };
      step = { kind: 'symmetry', pairs };
    }
    steps.push({ ...step, before: { matrix, rows, cols }, game });
  }
  return { game, steps };
}

function isGraphSize({ rows, cols }) {
  return Math.min(rows.length, cols.length) === 2;
}

function interpolate(line, t) {
  return line.left.add(line.slope.mul(t));
}

function graphicalSolution(game, side) {
  const isA = side === 'A';
  const pairs = isA ? transpose(game.matrix) : game.matrix;
  const lines = pairs.map(([left, right]) => ({ left, right, slope: right.sub(left) }));
  const cuts = new Map([['0', ZERO], ['1', ONE]]);
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const diff = lines[i].slope.sub(lines[j].slope);
      if (diff.isZero()) continue;
      const t = lines[j].left.sub(lines[i].left).div(diff);
      if (t.compare(ZERO) > 0 && t.compare(ONE) < 0) cuts.set(String(t), t);
    }
  }
  const points = [...cuts.values()].sort((a, b) => a.compare(b)).map(t => {
    const values = lines.map(line => interpolate(line, t));
    const line = extremeIndex(values, !isA);
    return { t, value: values[line], line };
  });
  const value = points[extremeIndex(points.map(point => point.value), isA)].value;
  const optimal = points.filter(point => point.value.eq(value));
  const from = optimal[0].t;
  const to = optimal.at(-1).t;
  const active = lines.flatMap((line, i) => interpolate(line, from).eq(value) ? [i] : []);
  const good = isA ? -1 : 1;
  const pure = active.find(i => [lines[i].left, lines[i].right].every(v => v.compare(value) !== -good));
  let opposite;
  if (pure !== undefined) {
    opposite = basisVector(lines.length, pure);
  } else {
    const increasing = active.find(i => lines[i].slope.compare(ZERO) > 0);
    const decreasing = active.find(i => lines[i].slope.compare(ZERO) < 0);
    const weight = lines[decreasing].slope.neg().div(lines[increasing].slope.sub(lines[decreasing].slope));
    opposite = lines.map((_, i) => i === increasing ? weight : i === decreasing ? ONE.sub(weight) : ZERO);
  }
  const own = [ONE.sub(from), from];
  return { side, lines, points, from, to, value, active, opposite, p: isA ? own : opposite, q: isA ? opposite : own };
}

function solveTwoByTwo([[a, b], [c, d]]) {
  const denominator = a.add(d).sub(b).sub(c);
  if (denominator.isZero()) return null;
  const firstP = d.sub(c).div(denominator);
  const firstQ = d.sub(b).div(denominator);
  if ([firstP, firstQ].some(value => value.compare(ZERO) <= 0 || value.compare(ONE) >= 0)) return null;
  const p = [firstP, ONE.sub(firstP)];
  const q = [firstQ, ONE.sub(firstQ)];
  return { p, q, value: a.mul(p[0]).add(c.mul(p[1])) };
}

function findTwoByTwo(game) {
  const { matrix, rows, cols } = game;
  if (rows.length === 2 && cols.length === 2) {
    const solution = solveTwoByTwo(matrix);
    return solution && { game, ...solution };
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = i + 1; k < rows.length; k++) {
      for (let j = 0; j < cols.length - 1; j++) {
        for (let l = j + 1; l < cols.length; l++) {
          const submatrix = [[matrix[i][j], matrix[i][l]], [matrix[k][j], matrix[k][l]]];
          const solution = solveTwoByTwo(submatrix);
          if (!solution) continue;
          const { p, q, value } = solution;
          const rowsValid = matrix.every(row => row[j].mul(q[0]).add(row[l].mul(q[1])).compare(value) <= 0);
          const colsValid = rowsValid && matrix[i].every((a, col) => a.mul(p[0]).add(matrix[k][col].mul(p[1])).compare(value) >= 0);
          if (colsValid) return { game: { matrix: submatrix, rows: [rows[i], rows[k]], cols: [cols[j], cols[l]] }, ...solution };
        }
      }
    }
  }
  return null;
}

function solveLinear(matrix) {
  const m = matrix.length;
  const n = matrix[0].length;
  const payoffs = matrix.flat();
  const min = payoffs[extremeIndex(payoffs, false)];
  const shift = min.compare(ZERO) < 0 ? min.neg() : ZERO;
  const shifted = matrix.map(row => row.map(value => value.add(shift)));
  let table = [[ZERO, ...Array(n).fill(ONE.neg())], ...shifted.map(row => [ONE, ...row])];
  let free = Array.from({ length: n }, (_, j) => j + 1);
  let basic = Array.from({ length: m }, (_, i) => n + i + 1);
  const steps = [];
  while (true) {
    const current = { table, free, basic };
    steps.push(current);
    let col = -1;
    for (let j = 1; j <= n; j++) {
      if (table[0][j].compare(ZERO) < 0 && (col === -1 || free[j - 1] < free[col - 1])) col = j;
    }
    if (col === -1) break;
    const ratios = table.slice(1).map(values => values[col].compare(ZERO) > 0 ? values[0].div(values[col]) : null);
    let row = -1;
    for (let i = 0; i < m; i++) {
      if (ratios[i] === null) continue;
      if (row === -1 || ratios[i].compare(ratios[row - 1]) < 0 ||
          (ratios[i].eq(ratios[row - 1]) && basic[i] < basic[row - 1])) row = i + 1;
    }
    if (row === -1) throw new Error('В симплекс-таблице отсутствует ведущая строка.');
    const pivot = table[row][col];
    current.pivot = { row, col, value: pivot, ratios };
    const normalized = table[row].map((value, j) => j === col ? ONE.div(pivot) : value.div(pivot));
    table = table.map((values, i) => i === row ? normalized : values.map((value, j) => {
      const product = values[col].mul(normalized[j]);
      return j === col ? product.neg() : value.sub(product);
    }));
    [free, basic] = [free.map((v, j) => j + 1 === col ? basic[row - 1] : v),
      basic.map((v, i) => i + 1 === row ? free[col - 1] : v)];
  }
  const shiftedValue = ONE.div(table[0][0]);
  const q = Array.from({ length: n }, (_, j) => {
    const i = basic.indexOf(j + 1);
    return i === -1 ? ZERO : table[i + 1][0].mul(shiftedValue);
  });
  const p = Array.from({ length: m }, (_, i) => {
    const j = free.indexOf(n + i + 1);
    return j === -1 ? ZERO : table[0][j + 1].mul(shiftedValue);
  });
  return { p, q, value: shiftedValue.sub(shift), shiftedValue, shift, shifted, steps };
}

function solveBrown(matrix, bounds, rounds) {
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 100000) {
    throw new Error('Введите число партий от 1 до 100000.');
  }
  const rowTotals = matrix.map(() => ZERO);
  const colTotals = matrix[0].map(() => ZERO);
  const rowCounts = rowTotals.map(() => 0);
  const colCounts = colTotals.map(() => 0);
  let i = bounds.maximin[0];
  let j = bounds.minimax.at(-1);
  let total = ZERO;
  let lower;
  let upper;
  const steps = [];
  for (let round = 1; round <= rounds; round++) {
    const count = Fraction.parse(round);
    const payoff = matrix[i][j];
    rowCounts[i]++;
    colCounts[j]++;
    for (let r = 0; r < rowTotals.length; r++) rowTotals[r] = rowTotals[r].add(matrix[r][j]);
    for (let c = 0; c < colTotals.length; c++) colTotals[c] = colTotals[c].add(matrix[i][c]);
    total = total.add(payoff);
    const nextI = extremeIndex(rowTotals, true);
    const nextJ = extremeIndex(colTotals, false);
    lower = colTotals[nextJ].div(count);
    upper = rowTotals[nextI].div(count);
    if (round <= 6 || round > rounds - 4) {
      steps.push({ round, i, j, payoff, total, mean: total.div(count), lower, upper, nextI, nextJ,
        p: rowCounts.map(n => Fraction.parse(n).div(count)), q: colCounts.map(n => Fraction.parse(n).div(count)),
        byRow: rowTotals.map(value => value.div(count)), byCol: colTotals.map(value => value.div(count)) });
    }
    i = nextI;
    j = nextJ;
  }
  const last = steps.at(-1);
  return { rounds, steps, p: last.p, q: last.q, value: last.mean, lower, upper };
}

function liftStrategy(frequencies, strategies) {
  return strategies[0].weights.map((_, i) => strategies.reduce((sum, strategy, j) =>
    sum.add(strategy.weights[i].mul(frequencies[j])), ZERO));
}

function guarantee(matrix, p, q) {
  const payoff = (values, weights) => values.reduce((sum, value, i) => sum.add(value.mul(weights[i])), ZERO);
  const byCol = transpose(matrix).map(col => payoff(col, p));
  const byRow = matrix.map(row => payoff(row, q));
  return { byCol, byRow, lower: byCol[extremeIndex(byCol, false)], upper: byRow[extremeIndex(byRow, true)] };
}

function solveGame(source, method = 'auto', rounds = 105) {
  if (!Array.isArray(source) || !source.length || !Array.isArray(source[0]) || !source[0].length ||
      source.some(row => !Array.isArray(row) || row.length !== source[0].length)) {
    throw new Error('Матрица должна содержать одинаковое ненулевое число элементов в каждой строке.');
  }
  const matrix = source.map((row, i) => row.map((value, j) => {
    try {
      return Fraction.parse(value);
    } catch (error) {
      throw new Error(`Строка ${i + 1}, столбец ${j + 1}. ${error.message}`);
    }
  }));
  const initial = { matrix, rows: makeStrategies(matrix.length), cols: makeStrategies(matrix[0].length) };
  const bounds = getBounds(matrix);
  const report = { initial, bounds, reductions: [], graphs: [] };
  if (bounds.alpha.eq(bounds.beta)) {
    const p = basisVector(initial.rows.length, bounds.maximin[0]);
    const q = basisVector(initial.cols.length, bounds.minimax[0]);
    return { ...report, method: 'pure', p, q, value: bounds.alpha, check: guarantee(matrix, p, q) };
  }
  if (method === 'brown') {
    const brown = solveBrown(matrix, bounds, rounds);
    return { ...report, method: 'brown', p: brown.p, q: brown.q, value: brown.value, brown };
  }

  const { game, steps } = simplifyGame(initial);
  report.reductions = steps;
  report.reduced = game;
  const reducedBounds = getBounds(game.matrix);
  let solvedGame = game;
  let solution;
  if (reducedBounds.alpha.eq(reducedBounds.beta)) {
    solution = { p: basisVector(game.rows.length, reducedBounds.maximin[0]),
      q: basisVector(game.cols.length, reducedBounds.minimax[0]), value: reducedBounds.alpha };
    report.reducedSaddle = reducedBounds;
  } else {
    const twoByTwo = method === 'linear' ? null : findTwoByTwo(game);
    if (twoByTwo) {
      solution = twoByTwo;
      solvedGame = twoByTwo.game;
      report.twoByTwo = twoByTwo;
      report.graphs.push({ game: solvedGame, graphs: [graphicalSolution(solvedGame, 'A'), graphicalSolution(solvedGame, 'B')] });
    } else if (method !== 'linear' && isGraphSize(game)) {
      solution = graphicalSolution(game, game.rows.length === 2 ? 'A' : 'B');
      report.graphs.push({ game, graphs: [solution] });
    } else {
      solution = solveLinear(game.matrix);
      report.linear = solution;
    }
  }
  const p = liftStrategy(solution.p, solvedGame.rows);
  const q = liftStrategy(solution.q, solvedGame.cols);
  const check = guarantee(matrix, p, q);
  if (!check.lower.eq(solution.value) || !check.upper.eq(solution.value)) {
    throw new Error('Проверка оптимальности на исходной матрице не пройдена.');
  }
  return { ...report, method: report.linear ? 'linear' : 'graphical', p, q, value: solution.value, check };
}

function queueNumber(input, label) {
  try {
    return Fraction.parse(input);
  } catch (error) {
    throw new Error(`${label}. ${error.message}`);
  }
}

function channelCount(input, label) {
  const count = queueNumber(input, label);
  if (count.n < 0n || count.d !== 1n) {
    throw new Error(`${label}. Число каналов должно быть целым и неотрицательным.`);
  }
  return count.n;
}

function erlangB(load, channels) {
  if (channels === 0n) return ONE;
  if (load.isZero()) return ZERO;
  let refusal = ONE;
  for (let count = 1n; count <= channels; count++) {
    const offered = load.mul(refusal);
    refusal = offered.div(offered.add(new Fraction(count)));
  }
  return refusal;
}

function buildQueueGame({ serviceRate, totalChannels, arrivals, channels }) {
  const mu = queueNumber(serviceRate, 'Производительность канала μ');
  if (mu.n <= 0n) throw new Error('Производительность канала μ должна быть положительной.');
  const total = channelCount(totalChannels, 'Общее число каналов N');
  const flows = arrivals?.[0]?.length;
  if (!Array.isArray(arrivals) || !Array.isArray(channels) || !flows || !channels.length ||
      [...arrivals, ...channels].some(row => !Array.isArray(row) || row.length !== flows)) {
    throw new Error('Задайте стратегии обеих сторон с одинаковым числом потоков.');
  }

  const rates = arrivals.map((row, i) => row.map((input, k) => {
    const label = `Стратегия А${i + 1}, поток ${k + 1}`;
    const rate = queueNumber(input, label);
    if (rate.n < 0n) throw new Error(`${label}. Интенсивность λ должна быть неотрицательной.`);
    return rate;
  }));
  const allocations = channels.map((row, j) => {
    const split = row.map((input, k) => channelCount(input, `Стратегия В${j + 1}, поток ${k + 1}`));
    const used = split.reduce((sum, count) => sum + count, 0n);
    if (used !== total) throw new Error(`Стратегия В${j + 1} распределяет ${used} кан., всего должно быть ${total}.`);
    return split;
  });

  const loads = rates.map(row => row.map(rate => rate.div(mu)));
  const probabilities = new Map();
  const pairs = loads.map((row, i) => allocations.map(split => {
    const refusals = row.map((load, k) => {
      const key = `${load}:${split[k]}`;
      if (!probabilities.has(key)) probabilities.set(key, erlangB(load, split[k]));
      return probabilities.get(key);
    });
    const payoff = refusals.reduce((sum, refusal, k) => sum.add(rates[i][k].mul(refusal)), ZERO);
    return { refusals, payoff };
  }));
  return { mu, total, rates, allocations, loads, pairs, matrix: pairs.map(row => row.map(pair => pair.payoff)) };
}

const QUEUE_EXAMPLE = {
  serviceRate: '0,3',
  totalChannels: '4',
  arrivals: [['0,5', '0,5', '0'], ['0,4', '0,3', '0,3'], ['0,5', '0,3', '0,2']],
  channels: [[2, 1, 1], [3, 1, 0], [1, 2, 1]]
};

const EXAMPLES = {
  20: [[-1, 1, 0, 3, 5], [3, 2, 4, 3, 4], [4, -1, 1, 0, 1], [1, 0, -2, 4, 2]],
  21: [[-1, 1, 0, 3, 5], [3, 2, 2, 3, 4], [4, -1, 1, 0, 1], [1, 2, 2, 4, 2]],
  22: [[-1, 1, 0, 3, 5], [4, 2, 3, 3, 4], [3, -1, 1, 0, 1], [1, 4, -2, 4, 2]],
  23: [[2, 3], [4, -2]],
  24: [[0, 5, 4, 2, 3], [5, 0, 2, 4, 5], [5, 5, 1, 1, 2], [5, 0, 2, 4, 5]],
  25: [[3, 8, 4, 7], [8, 3, 6, 5]],
  26: [[3, 5], [5, 0], [1, 7], [4, 3]],
  27: [[2, -3, 4], [-3, 4, -5], [4, -5, 6]],
  28: [[9, 4, 6, 2], [1, 3, 6, 4], [1, 4, 5, 8], [6, 4, 2, 1]],
  8: [[0, '5/6', '1/2', '5/6', 1], [1, '1/2', '3/4', '3/4', '3/4']]
};

if (typeof module !== 'undefined') module.exports = { solveGame, buildQueueGame, EXAMPLES, QUEUE_EXAMPLE };
