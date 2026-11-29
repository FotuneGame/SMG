(function () {
  const $ = id => document.getElementById(id);
  const matrixEditor = $('matrixEditor');
  const arrivalsEditor = $('arrivalsEditor');
  const channelsEditor = $('channelsEditor');
  const inputMode = $('inputMode');
  const solutionCard = $('solutionCard');
  const stepsContainer = $('stepsContainer');
  const errorMessage = $('errorMessage');
  const exampleTitles = {
    20: '20 · Седловая точка',
    21: '21 · Несколько седловых точек',
    22: '22 · Доминирование',
    23: '23 · Игра 2×2',
    24: '24 · Дублирование и симметрия',
    25: '25 · Игра 2×n',
    26: '26 · Игра n×2',
    27: '27 · Линейное программирование',
    28: '28 · Отрезок оптимальных стратегий',
    8: '8 · Сбыт продукции'
  };
  let graphObserver;
  let drawings = [];
  let stepNumber = 0;

  const sub = (name, index) => `${name}<sub>${index}</sub>`;
  const star = label => `${label}<sup>*</sup>`;
  const format = value => String(value).replace(/^-/, '−');
  const vector = (values, formatValue = format) => `(${values.map(formatValue).join('; ')})`;
  const sizeOf = game => `${game.rows.length}×${game.cols.length}`;
  const letters = { A: 'А', B: 'В' };
  const strategy = (side, item) => sub(letters[side], item.indices.map(i => i + 1).join(','));
  const frequency = (side, item) => sub(side === 'A' ? 'p' : 'q', item.indices.map(i => i + 1).join(','));

  function decimal(value, digits = 3) {
    const scale = 10n ** BigInt(digits);
    const magnitude = value.n < 0n ? -value.n : value.n;
    const rounded = (2n * magnitude * scale + value.d) / (2n * value.d);
    const sign = value.n < 0n && rounded > 0n ? '−' : '';
    return `${sign}${rounded / scale},${String(rounded % scale).padStart(digits, '0')}`;
  }

  const shortDecimal = value => decimal(value).replace(/0+$/, '').replace(/,$/, '');
  const tableNumber = value => `${format(value)} (${decimal(value).replace(',', '.')})`;

  function table(headers, rows, className = '') {
    return `<div class="table-wrapper"><table class="matrix-table ${className}"><thead><tr>${headers.map(cell =>
      `<th scope="col">${cell}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell, i) => {
      const data = typeof cell === 'object' && !(cell instanceof Fraction) ? cell : { content: cell };
      const attributes = data.className ? ` class="${data.className}"` : '';
      const content = data.content instanceof Fraction ? tableNumber(data.content) : data.content;
      if (i === 0) return `<th scope="row"${attributes}>${content}</th>`;
      return `<td${attributes}>${content}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function math(...lines) {
    return `<div class="equations-block math-block">${lines.map(line => `<div>${line}</div>`).join('')}</div>`;
  }

  function equationSystem(...lines) {
    return `<div class="equations-block math-block equation-system"><div>${lines.join('</div><div>')}</div></div>`;
  }

  function payoffTable(game, bounds) {
    const headers = ['А / В', ...game.cols.map(col => strategy('B', col))];
    const rows = game.matrix.map((values, i) => [strategy('A', game.rows[i]), ...values.map((value, j) => ({
      content: value,
      className: bounds && bounds.alpha.eq(bounds.beta) && bounds.maximin.includes(i) && bounds.minimax.includes(j) ? 'cell-saddle' : ''
    }))]);
    if (bounds) {
      headers.push(sub('α', 'i'));
      for (const [i, value] of bounds.rowMinima.entries()) {
        rows[i].push({ content: value, className: value.eq(bounds.alpha) ? 'cell-key' : '' });
      }
      rows.push([sub('β', 'j'), ...bounds.colMaxima.map(value => ({
        content: value, className: value.eq(bounds.beta) ? 'cell-key' : ''
      })), '']);
    }
    return table(headers, rows);
  }

  function step(title, content, label = '', open = false) {
    return `<details class="step-card"${open ? ' open' : ''}>
      <summary class="step-header"><span class="step-title-area"><span class="step-num">Пункт ${++stepNumber}</span>
        <span class="step-name">${title}</span></span><span class="step-meta">
        ${label ? `<span class="tag">${label}</span>` : ''}<span class="toggle-icon" aria-hidden="true">▼</span></span></summary>
      <div class="step-body">${content}</div></details>`;
  }

  function renderInputTable(editor, values, { corner, side, column, inputLabel }) {
    const cells = values.flat();
    editor.innerHTML = table([corner, ...values[0].map((_, j) => sub(column, j + 1))],
      values.map((row, i) => [sub(side, i + 1), ...row.map((_, j) =>
        `<input type="text" class="form-control payoff-input" aria-label="${inputLabel(i + 1, j + 1)}" autocomplete="off" spellcheck="false">`)]), 'editor-table');
    editor.querySelectorAll('input').forEach((input, index) => { input.value = cells[index]; });
  }

  function renderEditor(values) {
    renderInputTable(matrixEditor, values, { corner: 'А / В', side: 'А', column: 'В', inputLabel: (i, j) => `Стратегии А${i} и В${j}` });
    $('matrixSize').textContent = `${values.length}×${values[0].length}`;
    $('removeRow').disabled = values.length === 1;
    $('removeCol').disabled = values[0].length === 1;
  }

  function renderQueueEditors(arrivals, channels) {
    renderInputTable(arrivalsEditor, arrivals, { corner: 'А', side: 'А', column: 'λ', inputLabel: (i, k) => `Стратегия А${i}, интенсивность потока ${k}` });
    renderInputTable(channelsEditor, channels, { corner: 'В', side: 'В', column: 'n', inputLabel: (j, k) => `Стратегия В${j}, каналы для потока ${k}` });
    $('removeFlow').disabled = arrivals[0].length === 1;
    $('removeArrival').disabled = arrivals.length === 1;
    $('removeAllocation').disabled = channels.length === 1;
  }

  function readEditor(editor) {
    return Array.from(editor.querySelectorAll('tbody tr'), row => Array.from(row.querySelectorAll('input'), input => input.value));
  }

  function resetSolution() {
    errorMessage.hidden = true;
    solutionCard.hidden = true;
    graphObserver?.disconnect();
  }

  function showInputMode() {
    $('queueMode').hidden = inputMode.value !== 'queue';
    $('matrixMode').hidden = inputMode.value !== 'matrix';
    resetSolution();
  }

  function loadExample() {
    const example = $('exampleSelect').value;
    if (example === 'queue28') {
      $('serviceRate').value = QUEUE_EXAMPLE.serviceRate;
      $('totalChannels').value = QUEUE_EXAMPLE.totalChannels;
      renderQueueEditors(QUEUE_EXAMPLE.arrivals, QUEUE_EXAMPLE.channels);
      inputMode.value = 'queue';
    } else {
      renderEditor(EXAMPLES[example]);
      inputMode.value = 'matrix';
    }
    showInputMode();
  }

  function refusalFormula(load, channels) {
    const alpha = format(load);
    const base = load.d === 1n ? alpha : `(${alpha})`;
    const term = i => {
      if (i === 0n) return '1';
      if (i === 1n) return alpha;
      return `${base}<sup>${i}</sup> / ${i}!`;
    };
    const denominator = channels <= 4n
      ? Array.from({ length: Number(channels) + 1 }, (_, i) => term(BigInt(i))).join(' + ')
      : `∑<sub>i=0</sub><sup>${channels}</sup> ${base}<sup>i</sup> / i!`;
    return `${sub('P', 'отк')}(${alpha}, ${channels}) = (${term(channels)}) / (${denominator})`;
  }

  function renderQueueSteps(queue, game) {
    const flowIndices = queue.loads[0].map((_, k) => k + 1);
    const pairLabel = (i, j, separator = ' / ') => `${strategy('A', game.rows[i])}${separator}${strategy('B', game.cols[j])}`;
    const loadCalculations = queue.loads.flatMap((row, i) => row.map((load, k) =>
      `${sub('α', `${i + 1},${k + 1}`)} = (${format(queue.rates[i][k])}) / (${format(queue.mu)}) = ${format(load)} ≈ ${decimal(load)}`));
    const refusalCalculations = queue.pairs.flatMap((row, i) => row.flatMap((pair, j) => pair.refusals.map((probability, k) =>
      `${sub('P', `отк,${k + 1}`)}(${pairLabel(i, j, ', ')}) = ${refusalFormula(queue.loads[i][k], queue.allocations[j][k])} = ${format(probability)} ≈ ${decimal(probability)}`)));
    const loadTable = table(['А / Поток', ...flowIndices.map(k => sub('α', k))],
      queue.loads.map((row, i) => [strategy('A', game.rows[i]), ...row]));
    const refusalTable = table(['А / В', ...flowIndices.map(k => sub('P', `отк,${k}`))], queue.pairs.flatMap((row, i) =>
      row.map((pair, j) => [pairLabel(i, j), ...pair.refusals])));
    const first = step('Приведённая интенсивность и вероятность отказа', `
      <p>Производительность канала μ = ${format(queue.mu)}. Сторона В распределяет N = ${queue.total} каналов. Каждый поток обслуживается отдельной СМО с отказами.</p>
      ${math(`${sub('α', 'ik')} = ${sub('λ', 'ik')} / μ`,
        `${sub('P', 'отк')}(α, n) = (α<sup>n</sup> / n!) / (∑<sub>i=0</sub><sup>n</sup> α<sup>i</sup> / i!)`)}
      <h3>Приведённые интенсивности по потокам</h3>
      ${math(...loadCalculations)}
      ${loadTable}
      <h3>Вероятности отказа для всех сочетаний стратегий</h3>
      ${math(...refusalCalculations)}
      ${refusalTable}`, 'СМО', true);
    const calculations = queue.pairs.flatMap((row, i) => row.map((pair, j) => {
      const terms = pair.refusals.map((value, k) => `(${format(queue.rates[i][k])}) · (${format(value)})`);
      return `${sub('a', `${i + 1},${j + 1}`)} = ${terms.join(' + ')} = ${format(pair.payoff)} ≈ ${decimal(pair.payoff)}`;
    }));
    const second = step('Построение платёжной матрицы', `
      <p>Выигрыш А равен суммарной интенсивности необслуженных заявок. Для каждого потока умножаем его интенсивность на вероятность отказа и суммируем вклады.</p>
      ${math(`${sub('a', 'ij')} = ∑<sub>k=1</sub><sup>${flowIndices.length}</sup> ${sub('λ', 'ik')} · ${sub('P', 'отк')}(${sub('α', 'ik')}, ${sub('n', 'jk')})`, ...calculations)}
      <p>После точного значения в скобках указано округление до трёх знаков.</p>
      ${payoffTable(game)}`, sizeOf(game), true);
    return first + second;
  }

  function renderBounds({ initial, bounds }) {
    const { alpha, beta, maximin, minimax } = bounds;
    const choicesA = maximin.map(i => strategy('A', initial.rows[i])).join(', ');
    const choicesB = minimax.map(j => strategy('B', initial.cols[j])).join(', ');
    const positions = maximin.flatMap(i => minimax.map(j => sub('a', `${i + 1},${j + 1}`)));
    const matches21 = initial.rows.length === 4 && initial.cols.length === 5 &&
      initial.matrix.every((row, i) => row.every((value, j) => value.eq(Fraction.parse(EXAMPLES[21][i][j]))));
    return step('Нижняя и верхняя цены игры', `
      ${payoffTable(initial, bounds)}
      ${math(`${sub('α', 'i')} = min<sub>j</sub> ${sub('a', 'ij')}; &nbsp; α = max<sub>i</sub> ${sub('α', 'i')} = ${format(alpha)}`,
             `${sub('β', 'j')} = max<sub>i</sub> ${sub('a', 'ij')}; &nbsp; β = min<sub>j</sub> ${sub('β', 'j')} = ${format(beta)}`)}
      <p>Максиминные стратегии А — ${choicesA}. Минимаксные стратегии В — ${choicesB}.</p>
      <p>${alpha.eq(beta) ? `α = β. ${positions.length === 1 ? 'Седловая точка' : 'Седловые точки'} — ${positions.join(', ')}. Чистая цена игры V = ${format(alpha)}.` :
        'α &lt; β. Седловых точек нет. Ищем оптимальные смешанные стратегии.'}</p>
      ${matches21 ? `<p class="small-label">В табл. 24 методички ${sub('a', '41')} = 1, поэтому ${sub('α', '4')} = 1. Программа рассчитывает седловые точки по напечатанной матрице.</p>` : ''}`, sizeOf(initial), true);
  }

  function renderReduction(report) {
    const content = report.reductions.map((change, i) => {
      let title;
      let explanation;
      if (change.kind === 'symmetry') {
        title = 'Учет симметричных фрагментов';
        const joinPairs = (side, old, pairs) => pairs.map(([a, b]) =>
          `${strategy(side, old[a])} и ${strategy(side, old[b])}`).join('; ');
        explanation = `Строки ${joinPairs('A', change.before.rows, change.pairs.rows)} и столбцы ${joinPairs('B', change.before.cols, change.pairs.cols)} образуют симметричные фрагменты. В каждой паре берём стратегии с частотами 1/2 и заменяем выигрыши средними значениями.`;
      } else {
        const strategies = change.side === 'A' ? change.before.rows : change.before.cols;
        const kept = strategy(change.side, strategies[change.keep]);
        const removed = strategy(change.side, strategies[change.remove]);
        const before = change.side === 'A' ? change.before.matrix : transpose(change.before.matrix);
        if (change.kind === 'duplicate') {
          title = 'Учет дублирующих стратегий';
          explanation = `${kept} и ${removed} дают одинаковые результаты ${vector(before[change.keep])}. Оставляем ${kept}. В этой матрице общую частоту можно распределить между ними в любой пропорции.`;
        } else {
          title = 'Исключение заведомо невыгодной стратегии';
          const comparison = change.side === 'A' ? 'не меньше' : 'не больше';
          explanation = `${kept} доминирует над ${removed}. Для каждой стратегии другой стороны выигрыш А ${comparison} при выборе ${kept}, а хотя бы для одной строго ${change.side === 'A' ? 'больше' : 'меньше'}.<br>${kept} ${vector(before[change.keep])} · ${removed} ${vector(before[change.remove])}`;
        }
      }
      return `<div class="substep"><h3>Действие ${i + 1}. ${title}</h3><p>${explanation}</p>${payoffTable(change.game)}</div>`;
    });
    if (report.reducedSaddle) {
      const { maximin, minimax } = report.reducedSaddle;
      const pairs = maximin.flatMap(i => minimax.map(j => `(${strategy('A', report.reduced.rows[i])}, ${strategy('B', report.reduced.cols[j])})`));
      content.push(`<p>В упрощённой матрице α = β = ${format(report.value)}. Седловые точки — ${pairs.join(', ')}. Частоты исходных стратегий восстанавливаем с учётом упрощений.</p>`);
    }
    return step('Упрощение матрицы игры', content.join('') || '<p>Заведомо невыгодных и дублирующих стратегий, а также симметричных фрагментов для упрощения нет.</p>', sizeOf(report.reduced), true);
  }

  function payoffExpression(a, b, first, second) {
    return [[a, first], [b, second]].filter(([value]) => !value.isZero()).map(([value, variable], i) => {
      const negative = value.compare(ZERO) < 0;
      const magnitude = negative ? value.neg() : value;
      const sign = negative ? (i ? ' − ' : '−') : (i ? ' + ' : '');
      const factor = variable && magnitude.eq(ONE) ? '' : format(magnitude);
      return `${sign}${factor}${variable && magnitude.d !== 1n ? '·' : ''}${variable}`;
    }).join('') || '0';
  }

  function renderGraphSystem(graph, own, other) {
    const isA = graph.side === 'A';
    const rival = isA ? 'B' : 'A';
    const first = frequency(graph.side, own[0]);
    const second = frequency(graph.side, own[1]);
    const firstStar = star(first);
    const secondStar = star(second);
    const lineName = i => sub('V', i + 1);
    const payoff = i => payoffExpression(graph.lines[i].left, graph.lines[i].right, first, second);
    const index = item => item.indices.length === 1 ? item.indices[0] + 1 : `(${item.indices.map(i => i + 1).join(',')})`;
    const coefficient = (i, k) => sub('a', isA ? `${index(own[k])},${index(other[i])}` : `${index(other[i])},${index(own[k])}`);
    const operand = value => value.compare(ZERO) < 0 ? `(${format(value)})` : format(value);
    const condition = `${first} + ${second} = 1`;
    const equations = graph.lines.map((_, i) => `${lineName(i)} = ${payoff(i)} &nbsp;<span class="small-label">при ${strategy(rival, other[i])}</span>`);
    const fixedPoint = graph.from.eq(graph.to);

    if (!fixedPoint) {
      const comparison = isA ? '≥' : '≤';
      return `<p>На оптимальном отрезке V = ${format(graph.value)}. Частоты должны удовлетворять всем условиям.</p>
        ${equationSystem(...equations, condition, graph.lines.map((_, i) => `${lineName(i)} ${comparison} ${format(graph.value)}`).join('; &nbsp; '))}
        ${math(`${format(graph.from)} ≤ ${secondStar} ≤ ${format(graph.to)}`,
          `${firstStar} = 1 − ${secondStar}; &nbsp; ${format(ONE.sub(graph.to))} ≤ ${firstStar} ≤ ${format(ONE.sub(graph.from))}`)}`;
    }

    const valueLine = graph.lines[graph.active[0]];
    const leftWeight = ONE.sub(graph.from);
    const atBoundary = graph.from.eq(ZERO) || graph.from.eq(ONE);
    const price = `V = ${lineName(graph.active[0])} = ${operand(valueLine.left)}·(${format(leftWeight)}) + ${operand(valueLine.right)}·(${format(graph.from)}) = ${format(graph.value)}`;
    const firstCalculation = `${firstStar} = 1 − ${secondStar} = 1 − ${format(graph.from)} = ${format(leftWeight)}`;
    if (atBoundary) {
      return `<p>Оптимум огибающей находится на границе отрезка [0; 1].</p>
        ${equationSystem(...equations, condition, `${second} = ${format(graph.from)}`)}
        ${math(`${secondStar} = ${format(graph.from)}`, firstCalculation, price)}`;
    }

    const rising = graph.active.find(i => graph.lines[i].slope.compare(ZERO) > 0);
    const falling = graph.active.find(i => graph.lines[i].slope.compare(ZERO) < 0);
    const [i, j] = rising < falling ? [rising, falling] : [falling, rising];
    const [one, two] = [graph.lines[i], graph.lines[j]];
    const formula = `(${coefficient(j, 0)} − ${coefficient(i, 0)}) / ((${coefficient(i, 1)} − ${coefficient(i, 0)}) − (${coefficient(j, 1)} − ${coefficient(j, 0)}))`;
    const substitution = `(${operand(two.left)} − ${operand(one.left)}) / (${operand(one.slope)} − ${operand(two.slope)})`;
    return `<p>В оптимальной точке пересекаются отрезки ${lineName(i)} и ${lineName(j)}.</p>
      ${equationSystem(...equations, condition, `${lineName(i)} = ${lineName(j)} = V`)}
      <p>Подставляем ${first} = 1 − ${second} в равенство ${lineName(i)} = ${lineName(j)}.</p>
      ${math(`${payoffExpression(one.left, one.slope, '', second)} = ${payoffExpression(two.left, two.slope, '', second)}`,
        `${secondStar} = ${formula} = ${substitution} = ${format(graph.from)}`, firstCalculation, price)}`;
  }

  function renderGraph(graph, game, formatPayoff, calculation) {
    const isA = graph.side === 'A';
    const own = isA ? game.rows : game.cols;
    const other = isA ? game.cols : game.rows;
    const rival = isA ? 'B' : 'A';
    const varName = isA ? 'p' : 'q';
    const vectorName = isA ? 'P' : 'Q';
    const first = frequency(graph.side, own[0]);
    const second = frequency(graph.side, own[1]);
    const shown = graph.opposite.flatMap((value, i) => value.isZero() ? [] : [`${star(frequency(rival, other[i]))} = ${format(value)}`]);
    const active = graph.active.map(i => strategy(rival, other[i])).join(', ');
    const canvasId = `graph-${drawings.length}`;
    drawings.push({ id: canvasId, graph, labels: {
      left: `${letters[graph.side]}${own[0].indices.map(i => i + 1).join(',')}`,
      right: `${letters[graph.side]}${own[1].indices.map(i => i + 1).join(',')}`,
      axis: `${varName}${own[1].indices.map(i => i + 1).join(',')}`, optimum: `${vectorName}*`, formatPayoff
    } });
    const legend = graph.lines.map((_, i) => `<span><i style="background:${lineColors[i % lineColors.length]}"></i>${strategy(rival, other[i])}</span>`).join('');
    const fixedPoint = graph.from.eq(graph.to);
    const summary = fixedPoint ? 'В оптимальной точке' : `На левом конце отрезка ${star(vectorName)}`;
    const range = fixedPoint ? formatPayoff(graph.from) : `от ${formatPayoff(graph.from)} до ${formatPayoff(graph.to)}`;
    return `<section class="graph-panel">
      <h3>${isA ? 'Гарантированный выигрыш А' : 'Гарантированный проигрыш В'}</h3>
      <p>${isA ? 'Берём максимум нижней огибающей' : 'Берём минимум верхней огибающей'}. По горизонтали отложена частота ${second} от 0 до 1, а ${first} = 1 − ${second}.</p>
      <canvas id="${canvasId}" class="graph-canvas" role="img" aria-label="${isA ? 'Нижняя' : 'Верхняя'} огибающая. Цена игры ${formatPayoff(graph.value)}. Оптимальная частота ${range}."></canvas>
      <div class="graph-legend">${legend}<span><i class="envelope-key"></i>огибающая</span><span><i class="optimum-key"></i>оптимум</span></div>
      ${calculation || `${renderGraphSystem(graph, own, other)}
        <p>${summary} цену V дают отрезки ${active}. Один оптимальный выбор другой стороны — ${shown.join('; ')}.</p>`}
      </section>`;
  }

  function renderTwoByTwo({ game, p, q, value }, graphs, reduced, isQueue) {
    const [[a, b], [c, d]] = game.matrix.map(row => row.map(coefficient =>
      coefficient.compare(ZERO) < 0 ? `(${format(coefficient)})` : format(coefficient)));
    const denominator = `(${sub('a', '11')} + ${sub('a', '22')} − ${sub('a', '12')} − ${sub('a', '21')})`;
    const substitutedDenominator = `(${a} + ${d} − ${b} − ${c})`;
    const formatValue = isQueue ? shortDecimal : format;
    const relation = isQueue ? '≈' : '=';
    const panels = graphs.map(graph => {
      const isA = graph.side === 'A';
      const own = isA ? game.rows : game.cols;
      const [first, second] = own.map(item => frequency(graph.side, item));
      const [firstStar, secondStar] = [star(first), star(second)];
      const [left, right] = isA ? p : q;
      const equations = graph.lines.map((line, i) => `${sub('V', i + 1)} = ${payoffExpression(line.left, line.right, first, second)}`);
      const calculation = equationSystem(...equations, `${first} + ${second} = 1`, `${sub('V', 1)} = ${sub('V', 2)} = V`) +
        math(`${firstStar} = (${sub('a', '22')} − ${sub('a', isA ? '21' : '12')}) / ${denominator} = (${d} − ${isA ? c : b}) / ${substitutedDenominator} ${relation} ${formatValue(left)}`,
          `${secondStar} = 1 − ${firstStar} ${relation} 1 − ${formatValue(left)} ${relation} ${formatValue(right)}`);
      return renderGraph(graph, game, isQueue ? decimal : format, calculation);
    });
    const selected = game === reduced ? '' : `<p>Для решения достаточно стратегий ${game.rows.map(row => strategy('A', row)).join(', ')} и ${game.cols.map(col => strategy('B', col)).join(', ')}. Условия оптимальности проверяются по исходной матрице.</p>${payoffTable(game)}`;
    const [p1, p2] = game.rows.map(row => star(frequency('A', row)));
    const weight = isQueue ? probability => decimal(probability, 6) : format;
    return step('Решение игры 2×2', `
      ${selected}
      <p>Приравниваем выигрыши на полезных стратегиях по формулам (23)–(26). Индексы элементов соответствуют порядку строк и столбцов в матрице 2×2.</p>
      <div class="graph-grid">${panels.join('')}</div>
      ${math(`V = ${sub('a', '11')}${p1} + ${sub('a', '21')}${p2} ${relation} ${a} · ${weight(p[0])} + ${c} · ${weight(p[1])} ${relation} ${formatValue(value)}`)}`, '§ 4.2.1', true);
  }

  function renderLinear(linear, game) {
    const u = i => sub('u', i);
    const v = 'V′';
    const constraints = linear.shifted.map((row, i) => {
      const expression = row.map((value, j) => value.isZero() ? '' : `${value.eq(ONE) ? '' : `${format(value)}·`}${u(j + 1)}`).filter(Boolean).join(' + ');
      return `${strategy('A', game.rows[i])} &nbsp; ${expression || '0'} ≤ 1`;
    });
    const shift = linear.shift.isZero() ? '<p>Все элементы матрицы неотрицательны, поэтому сдвиг не нужен.</p>' :
      `<p>Вычитаем минимальный элемент ${format(linear.shift.neg())} из всех выигрышей. Частоты не меняются, новая цена V′ = V + ${format(linear.shift)}.</p>
      ${payoffTable({ ...game, matrix: linear.shifted })}`;
    const model = step('Сведение к задаче линейного программирования', `
      ${shift}
      <p>Решаем двойственную задачу для стороны В, как в примере 27. Вводим ${sub('u', 'j')} = ${sub('q', 'j')}/${v} и приводим ограничения к форме ОЗЛП.</p>
      ${math(`q = ${game.cols.map((_, j) => u(j + 1)).join(' + ')} → max; &nbsp; ${sub('u', 'j')} ≥ 0`, ...constraints,
        `${sub('u', 'n+i')} = 1 − ∑<sub>j</sub> ${sub('a′', 'ij')}${sub('u', 'j')} ≥ 0 &nbsp; (i = 1, …, ${game.rows.length})`)}`, '§ 4.2.3', true);
    const steps = linear.steps.map((record, i) => {
      const { table: grid, free, basic, pivot } = record;
      const headers = ['Базис', '1', ...free.map(j => `−${u(j)}`)];
      const rows = grid.map((values, r) => [r === 0 ? 'q' : u(basic[r - 1]), ...values.map((value, c) => ({
        content: value, className: pivot?.row === r && pivot.col === c ? 'pivot-cell' :
          pivot && (pivot.row === r || pivot.col === c) ? 'pivot-line' : ''
      }))]);
      const ratios = pivot ? pivot.ratios.flatMap((value, r) => value === null ? [] : [`${u(basic[r])} ${format(value)}`]) : [];
      const calculation = pivot ? `<p>Ведущий столбец −${u(free[pivot.col - 1])}, ведущая строка ${u(basic[pivot.row - 1])}. Генеральный элемент λ = ${format(pivot.value)}.</p>
        <p>Отношения свободных членов к положительным элементам ведущего столбца — ${ratios.join('; ')}. Переставляем ${u(free[pivot.col - 1])} и ${u(basic[pivot.row - 1])}.</p>` :
        '<p>Свободные члены неотрицательны, в строке q нет отрицательных коэффициентов. План допустим и оптимален.</p>';
      return step(`Линейный план ${i + 1}`, table(headers, rows) + calculation, pivot ? 'Симплекс-метод' : 'Оптимум', i === 0 || !pivot);
    });
    const final = linear.steps.at(-1);
    steps.push(step('Восстановление частот и цены игры', `
      <p>Частоты В получаем из базисного решения. Частоты А извлекаем из коэффициентов строки q при свободных переменных ${sub('u', 'n+i')}.</p>
      ${math(`${v} = 1/q = 1 / (${format(final.table[0][0])}) = ${format(linear.shiftedValue)}`,
        ...linear.q.map((value, j) => `${star(frequency('B', game.cols[j]))} = ${u(j + 1)}·${v} = ${format(value.div(linear.shiftedValue))} · ${format(linear.shiftedValue)} = ${format(value)}`),
        ...linear.p.map((value, i) => `${star(frequency('A', game.rows[i]))} = ${format(value.div(linear.shiftedValue))} · ${format(linear.shiftedValue)} = ${format(value)}`),
        `V = ${v} − ${format(linear.shift)} = ${format(linear.value)}`)}`, '', true));
    return model + steps.join('');
  }

  function renderBrown(report) {
    const { initial, brown } = report;
    const headers = ['Партия', 'А', 'P', 'Прогноз для В', 'В', 'Q', 'Прогноз для А', 'Выигрыш', 'Сумма', 'Средний'];
    const rows = [];
    for (const row of brown.steps) {
      rows.push([row.round, strategy('A', initial.rows[row.i]), vector(row.p, tableNumber), vector(row.byCol, tableNumber),
        strategy('B', initial.cols[row.j]), vector(row.q, tableNumber), vector(row.byRow, tableNumber), row.payoff, row.total, row.mean]);
    }
    if (brown.steps.length < brown.rounds) rows.splice(6, 0, ['⋯', ...Array(headers.length - 1).fill('')]);
    const first = brown.steps[0];
    return step('Моделирование партий по Брауну–Робинсон', `
      <p>Начальные стратегии — максиминная ${strategy('A', initial.rows[first.i])} и минимаксная ${strategy('B', initial.cols[first.j])}. Если таких стратегий несколько, берём первый номер для А и последний для В. В дальнейшем при равных прогнозах берём меньший номер.</p>
      <p>После каждой партии делим число применений каждой стратегии на число проведённых партий. Для следующей партии сторона А выбирает наибольший прогноз ∑<sub>j</sub>${sub('a', 'ij')}${sub('q', 'j')}, а сторона В — наименьший прогноз ∑<sub>i</sub>${sub('a', 'ij')}${sub('p', 'i')}.</p>
      <p>Прогнозы в таблице перечислены в порядке исходных стратегий. Средний выигрыш равен суммарному выигрышу, делённому на число партий.</p>
      ${table(headers, rows)}
      ${math(`min<sub>j</sub> ∑<sub>i</sub> ${sub('a', 'ij')}${sub('p', 'i')} = ${format(brown.lower)} ≤ V ≤ ${format(brown.upper)} = max<sub>i</sub> ∑<sub>j</sub> ${sub('a', 'ij')}${sub('q', 'j')}`)}`, '§ 4.2.4', true);
  }

  function duplicateFamilies(payoffs, weights, strategies, side, formatValue, relation) {
    return payoffs.flatMap((row, i) => {
      const same = payoffs.flatMap((other, j) => row.every((value, k) => value.eq(other[k])) ? [j] : []);
      const total = same.reduce((sum, j) => sum.add(weights[j]), ZERO);
      if (same.length < 2 || same[0] !== i || total.isZero()) return [];
      const terms = same.map(j => star(frequency(side, strategies[j]))).join(' + ');
      return [`${terms} ${relation} ${formatValue(total)}`];
    });
  }

  function renderOriginalFrequencies(report) {
    const lines = [];
    const game = report.twoByTwo?.game || report.reduced;
    for (const [side, items, weights, originals] of [
      ['A', game.rows, report.p, report.initial.rows], ['B', game.cols, report.q, report.initial.cols]
    ]) {
      for (const item of items) {
        if (item.indices.length === 1) continue;
        const total = item.indices.reduce((sum, i) => sum.add(weights[i]), ZERO);
        const combined = star(frequency(side, item));
        lines.push(`${combined} = ${format(total)}`);
        for (const i of item.indices) {
          const original = star(frequency(side, originals[i]));
          lines.push(`${original} = ${format(item.weights[i])} · ${combined} = ${format(weights[i])}`);
        }
      }
    }
    if (!lines.length) return '';
    return step('Переход к исходным стратегиям', `<p>Распределяем частоты укрупнённых стратегий между исходными согласно пропорциям, использованным при объединении.</p>${math(...lines)}`, '', true);
  }

  function renderResult(report) {
    const { p, q, value, initial } = report;
    const approx = report.method === 'brown';
    const pName = approx ? 'P' : star('P');
    const qName = approx ? 'Q' : star('Q');
    const formatValue = report.queue ? shortDecimal : format;
    const relation = report.queue ? '≈' : '=';
    const unit = report.queue ? '<span class="item-label">заявки за ед. времени</span>' : '';
    const useful = (probabilities, strategies, side) => strategies.flatMap((item, i) =>
      probabilities[i].isZero() ? [] : [strategy(side, item)]).join(', ');
    let proof;
    if (approx) {
      const { lower, upper } = report.brown;
      const limits = report.queue ? `≈ [${formatValue(lower)}; ${formatValue(upper)}]` : `${formatValue(lower)} ≤ V ≤ ${formatValue(upper)}`;
      proof = `<div class="result-check">Границы цены игры по опытным стратегиям ${limits}.</div>`;
    } else {
      const families = [...duplicateFamilies(initial.matrix, p, initial.rows, 'A', formatValue, relation),
        ...duplicateFamilies(transpose(initial.matrix), q, initial.cols, 'B', formatValue, relation)];
      proof = `<div class="result-check"><p>Полезные стратегии в указанном решении — ${useful(p, initial.rows, 'A')} для А и ${useful(q, initial.cols, 'B')} для В.</p>
        ${families.length ? `<p>Для дублирующих стратегий исходной матрицы частоты можно распределить произвольно при сохранении суммы ${families.join('; ')}.</p>` : ''}
        <p>Проверка по исходной матрице, формулы (28) и (29)${report.queue ? '. Значения округлены при выводе.' : ''}</p>
        <div class="math-block">∑<sub>i</sub> ${sub('a', 'ij')}${star(sub('p', 'i'))} ≥ V для каждого j &nbsp; ${vector(report.check.byCol, formatValue)}<br>
        ∑<sub>j</sub> ${sub('a', 'ij')}${star(sub('q', 'j'))} ≤ V для каждого i &nbsp; ${vector(report.check.byRow, formatValue)}</div></div>`;
    }
    $('finalResult').innerHTML = `<h3 class="result-title">${approx ? 'Приближённое решение' : 'Итоговое решение'}</h3>
      <div class="result-vectors"><div class="result-vector">${pName} ${relation} ${vector(p, formatValue)}</div>
      <div class="result-vector">${qName} ${relation} ${vector(q, formatValue)}</div></div>
      <div class="result-item result-q"><span class="item-label">${approx ? 'Средний выигрыш' : 'Цена игры'}</span>
      <span class="item-value">V ${approx ? '≈' : relation} ${formatValue(value)}</span>${unit}</div>${proof}`;
  }

  function displaySolution(report) {
    stepNumber = 0;
    drawings = [];
    let content = report.queue ? renderQueueSteps(report.queue, report.initial) : '';
    content += renderBounds(report);
    if (report.reduced) content += renderReduction(report);
    const plot = report.graphs[0];
    if (report.twoByTwo) {
      content += renderTwoByTwo(report.twoByTwo, plot.graphs, report.reduced, Boolean(report.queue));
    } else if (plot) {
      const { game, graphs } = plot;
      content += step(`Графическое решение игры ${sizeOf(game)}`,
        `<div class="graph-grid">${renderGraph(graphs[0], game, report.queue ? decimal : format)}</div>`, '§ 4.2.1–4.2.2', true);
    }
    if (report.linear) content += renderLinear(report.linear, report.reduced);
    if (report.brown) content += renderBrown(report);
    if (report.reduced) content += renderOriginalFrequencies(report);
    stepsContainer.innerHTML = content;
    renderResult(report);
    solutionCard.hidden = false;
    const byCanvas = new Map(drawings.map(drawing => [$(drawing.id), drawing]));
    graphObserver = new ResizeObserver(entries => {
      for (const { target } of entries) {
        const drawing = byCanvas.get(target);
        drawGraph(target, drawing.graph, drawing.labels);
      }
    });
    for (const canvas of byCanvas.keys()) graphObserver.observe(canvas);
  }

  $('exampleSelect').innerHTML = '<option value="queue28">Вариант 28 · СМО с отказами</option>' + [...Array.from({ length: 9 }, (_, i) => i + 20), 8]
    .map(i => `<option value="${i}">${exampleTitles[i]}</option>`).join('');
  $('exampleSelect').value = 'queue28';
  renderEditor(EXAMPLES[25]);
  loadExample();

  $('loadExample').addEventListener('click', loadExample);
  inputMode.addEventListener('change', showInputMode);
  const clearCells = editor => readEditor(editor).map(row => row.map(() => ''));
  $('clearForm').addEventListener('click', () => {
    resetSolution();
    if (inputMode.value === 'queue') {
      $('serviceRate').value = '';
      $('totalChannels').value = '';
      renderQueueEditors(clearCells(arrivalsEditor), clearCells(channelsEditor));
      $('serviceRate').focus();
    } else {
      renderEditor(clearCells(matrixEditor));
      matrixEditor.querySelector('input').focus();
    }
  });
  const changes = {
    addRow: values => values.push(values[0].map(() => '')),
    removeRow: values => values.pop(),
    addCol: values => values.forEach(row => row.push('')),
    removeCol: values => values.forEach(row => row.pop())
  };
  for (const [id, change] of Object.entries(changes)) {
    $(id).addEventListener('click', () => {
      const values = readEditor(matrixEditor);
      change(values);
      renderEditor(values);
      resetSolution();
    });
  }
  for (const [id, action, editors] of [
    ['addFlow', changes.addCol, [arrivalsEditor, channelsEditor]],
    ['removeFlow', changes.removeCol, [arrivalsEditor, channelsEditor]],
    ['addArrival', changes.addRow, [arrivalsEditor]],
    ['removeArrival', changes.removeRow, [arrivalsEditor]],
    ['addAllocation', changes.addRow, [channelsEditor]],
    ['removeAllocation', changes.removeRow, [channelsEditor]]
  ]) {
    $(id).addEventListener('click', () => {
      const arrivals = readEditor(arrivalsEditor);
      const channels = readEditor(channelsEditor);
      if (editors.includes(arrivalsEditor)) action(arrivals);
      if (editors.includes(channelsEditor)) action(channels);
      renderQueueEditors(arrivals, channels);
      resetSolution();
    });
  }
  $('matrixMode').addEventListener('input', resetSolution);
  $('queueMode').addEventListener('input', resetSolution);
  $('roundsInput').addEventListener('input', resetSolution);
  $('methodSelect').addEventListener('change', () => {
    const brown = $('methodSelect').value === 'brown';
    $('roundsOption').hidden = !brown;
    $('roundsInput').disabled = !brown;
    resetSolution();
  });
  $('gameForm').addEventListener('submit', event => {
    event.preventDefault();
    resetSolution();
    try {
      const method = $('methodSelect').value;
      const rounds = $('roundsInput').valueAsNumber;
      if (inputMode.value === 'queue') {
        const queue = buildQueueGame({ serviceRate: $('serviceRate').value, totalChannels: $('totalChannels').value,
          arrivals: readEditor(arrivalsEditor), channels: readEditor(channelsEditor) });
        displaySolution({ ...solveGame(queue.matrix, method, rounds), queue });
      } else {
        displaySolution(solveGame(readEditor(matrixEditor), method, rounds));
      }
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    }
  });
  for (const [id, open] of [['expandAll', true], ['collapseAll', false]]) {
    $(id).addEventListener('click', () => {
      for (const item of stepsContainer.querySelectorAll('details')) item.open = open;
    });
  }
})();
