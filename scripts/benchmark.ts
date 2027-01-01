import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { masonryLayout, visibleCells } from '../src/components/masonryLayout.ts';

const columns = 3;
const width = 120;
const viewport = 800;
const samples = 1000;
const heightAt = (i: number) => 96 + ((i * 73) % 187);

function medianTime(work: () => void) {
  const durations = [];
  work();
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    work();
    durations.push(performance.now() - start);
  }
  return durations.sort((a, b) => a - b)[3].toFixed(2);
}

function benchmark(count: number) {
  const layout = () => masonryLayout(count, columns, width, heightAt);
  const { positions, lanes, height } = layout();
  const heights: number[] = Array(columns).fill(0);
  for (const [i, cell] of positions.entries()) {
    const lane = cell.left / width;
    assert.equal(cell.index, i);
    assert.equal(cell.top, Math.min(...heights));
    assert.equal(cell.top, heights[lane]);
    heights[lane] += heightAt(i);
  }
  assert.equal(positions.length, count);
  assert.equal(height, Math.max(...heights));
  const starts = Array.from(
    { length: samples },
    (_, i) => Math.floor(((height - viewport) * i) / (samples - 1)) - viewport,
  );
  const windowAt = (start: number) => visibleCells(lanes, start, start + 4 * viewport);
  // 取首屏、中段和末屏，逐项对比线性扫描，计时不包含断言。
  for (const i of [0, 1, 83, 375, 500, 792, samples - 2, samples - 1]) {
    const start = starts[i];
    const expected = positions.filter(
      (cell) => cell.top + cell.height >= start && cell.top <= start + 4 * viewport,
    );
    assert.deepEqual(windowAt(start), expected);
  }
  const maxCells = Math.max(...starts.map((start) => windowAt(start).length));
  assert.ok(maxCells <= columns * (Math.ceil((4 * viewport) / 96) + 2));
  return {
    rows: count,
    layoutMs: medianTime(layout),
    windows: samples,
    windowsMs: medianTime(() => {
      for (const start of starts) windowAt(start);
    }),
    maxCells,
  };
}

console.log('Node', process.version, process.platform, process.arch);
console.table([10000, 100000].map(benchmark));
