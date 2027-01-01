export type Cell = { index: number; top: number; left: number; height: number };
export function masonryLayout(
  count: number,
  columns: number,
  width: number,
  heightAt: (index: number) => number,
) {
  const heights: number[] = Array(columns).fill(0);
  const lanes: Cell[][] = Array.from({ length: columns }, () => []);
  const positions: Cell[] = [];
  for (let index = 0; index < count; index++) {
    const top = Math.min(...heights);
    const lane = heights.indexOf(top);
    const height = heightAt(index);
    if (!Number.isFinite(height) || height <= 0) throw new RangeError('Invalid item height');
    const cell = { index, top, left: lane * width, height };
    positions.push(cell);
    lanes[lane].push(cell);
    heights[lane] += height;
  }
  return { positions, lanes, height: Math.max(...heights) };
}

// 每列内部按高度递增。二分跳到窗口开头，避免每滚一屏都遍历完整数据。
export function visibleCells(lanes: Cell[][], start: number, end: number) {
  const cells: Cell[] = [];
  for (const lane of lanes) {
    let lo = 0,
      hi = lane.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lane[mid].top + lane[mid].height < start) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < lane.length && lane[i].top <= end; i++) cells.push(lane[i]);
  }
  return cells.sort((a, b) => a.index - b.index);
}
