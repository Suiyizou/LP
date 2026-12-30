// Break positions delimit indivisible chart blocks. Never cut inside a block.
export function paginateReport(height, maxHeight, pageBreaks = []) {
  if (!(height > 0) || !(maxHeight > 0)) return [];
  const breaks = [...new Set([0, height, ...pageBreaks])]
    .filter(n => Number.isFinite(n) && n >= 0 && n <= height).sort((a, b) => a - b);
  const slices = [];
  let start = 0;
  while (start < breaks.length - 1) {
    let end = start + 1;
    while (end + 1 < breaks.length && breaks[end + 1] - breaks[start] <= maxHeight) end++;
    const sliceHeight = breaks[end] - breaks[start];
    slices.push({ y: breaks[start], height: sliceHeight, scale: Math.min(1, maxHeight / sliceHeight) });
    start = end;
  }
  return slices;
}
