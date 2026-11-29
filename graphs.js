const lineColors = ['#2563eb', '#d97706', '#0d9488', '#9333ea', '#dc2626', '#0891b2', '#4f46e5', '#65a30d'];

function drawGraph(canvas, graph, labels) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.font = '11px "Segoe UI", sans-serif';

  const payoffs = graph.lines.flatMap(line => [line.left, line.right]);
  const min = payoffs[extremeIndex(payoffs, false)];
  const max = payoffs[extremeIndex(payoffs, true)];
  const span = max.sub(min);
  const tick = [ZERO, Fraction.parse('1/4'), HALF, Fraction.parse('3/4'), ONE];
  const axisValues = tick.map(t => span.isZero() ? min : min.add(span.mul(t)));
  const formatPayoff = labels.formatPayoff || String;
  const shorten = value => {
    const label = formatPayoff(value);
    return label.length <= 11 ? label : `${label.slice(0, 9)}…`;
  };
  const left = Math.max(38, ...axisValues.map(value => ctx.measureText(shorten(value)).width + 14));
  const right = width - 26;
  const top = 22;
  const bottom = height - 49;
  const number = value => Number(value.n * 1000000000000n / value.d) / 1e12;
  const x = t => left + number(t) * (right - left);
  const y = value => top + (span.isZero() ? 0.5 : 1 - number(value.sub(min).div(span))) * (bottom - top);

  function path(points, color, lineWidth, dash = []) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    for (const [i, [pointX, pointY]] of points.entries()) {
      if (i === 0) ctx.moveTo(pointX, pointY);
      else ctx.lineTo(pointX, pointY);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function label(value, px, py, align = 'center', color = '#64748b') {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, px, py);
  }

  for (const value of span.isZero() ? [min] : axisValues) {
    const py = y(value);
    path([[left, py], [right, py]], '#e2e8f0', 1);
    label(shorten(value), left - 7, py + 4, 'right');
  }
  for (const t of tick) {
    const px = x(t);
    path([[px, top], [px, bottom]], '#e2e8f0', 1);
    label(String(t), px, bottom + 15);
  }
  path([[left, top], [left, bottom], [right, bottom], [right, top]], '#94a3b8', 1);
  label('V', left - 6, 13, 'right', '#0f172a');
  label(labels.left, left, bottom + 34, 'center', '#0f172a');
  label(labels.right, right, bottom + 34, 'right', '#0f172a');
  label(labels.axis, (left + right) / 2, bottom + 34, 'center', '#0f172a');

  for (const [i, line] of graph.lines.entries()) {
    path([[left, y(line.left)], [right, y(line.right)]], lineColors[i % lineColors.length], 1.5,
      i >= lineColors.length ? [5, 3] : []);
  }
  path(graph.points.map(point => [x(point.t), y(point.value)]), '#0f172a', 2.8);

  const from = x(graph.from);
  const to = x(graph.to);
  const level = y(graph.value);
  path([[left, level], [from, level]], '#15803d', 1.3, [4, 4]);
  path([[from, level], [to, level]], '#16a34a', 4);
  for (const px of new Set([from, to])) {
    path([[px, level], [px, bottom]], '#15803d', 1.3, [4, 4]);
    ctx.beginPath();
    ctx.arc(px, level, 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#15803d';
    ctx.fill();
  }
  label(labels.optimum, (from + to) / 2, level - 8, 'center', '#15803d');
}
