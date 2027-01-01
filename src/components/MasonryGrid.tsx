import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { type ListRenderItemInfo, useWindowDimensions, View } from 'react-native';
import type { ZPagingProps } from '../types.js';
import { masonryLayout, visibleCells } from './masonryLayout.js';

export type MasonryHandle = {
  scroll: (y: number, viewport: number) => void;
  offset: (index: number, viewPosition: number) => number;
  invalidate: (index?: number) => void;
};
type GridProps<T> = Pick<
  ZPagingProps<T>,
  | 'keyExtractor'
  | 'renderItem'
  | 'getItemHeight'
  | 'estimatedItemHeight'
  | 'onVirtualListChange'
  | 'onVirtualPlaceholderTopHeight'
> & {
  ref: Ref<MasonryHandle>;
  items: T[];
  columns: number;
  separators: ListRenderItemInfo<T>['separators'];
};
export function MasonryGrid<T>({
  ref,
  items,
  columns,
  getItemHeight,
  estimatedItemHeight = 180,
  renderItem,
  keyExtractor,
  separators,
  onVirtualListChange,
  onVirtualPlaceholderTopHeight,
}: GridProps<T>) {
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const [viewport, setViewport] = useState(window.height);
  const [screen, setScreen] = useState(0);
  const [measured, setMeasured] = useState(
    () => new Map<string | number, { item: T; width: number; height: number }>(),
  );
  const pending = useRef(new Map<string | number, { item: T; width: number; height: number }>());
  const columnWidth = width / columns;
  const { positions, lanes, height } = useMemo(
    () =>
      masonryLayout(items.length, columns, columnWidth, (index) => {
        const item = items[index];
        if (getItemHeight) return getItemHeight(item, index, columnWidth);
        const cell = measured.get(keyExtractor?.(item, index) ?? index);
        return cell && cell.width === columnWidth && cell.item === item
          ? cell.height
          : estimatedItemHeight;
      }),
    [items, columns, columnWidth, getItemHeight, estimatedItemHeight, keyExtractor, measured],
  );
  useImperativeHandle(ref, () => ({
    scroll(y, size) {
      if (size <= 0) return;
      setViewport(size);
      setScreen(Math.floor(Math.max(0, y) / size));
    },
    offset(index, viewPosition) {
      const cell = positions[index];
      return cell ? cell.top - (viewport - cell.height) * viewPosition : 0;
    },
    invalidate(index) {
      if (index == null) pending.current = new Map();
      else if (index >= 0 && index < items.length)
        pending.current.delete(keyExtractor?.(items[index], index) ?? index);
      setMeasured((prev) => {
        if (index == null) return new Map();
        const next = new Map(prev);
        if (index >= 0 && index < items.length)
          next.delete(keyExtractor?.(items[index], index) ?? index);
        return next;
      });
    },
  }));
  const cells = useMemo(
    () => visibleCells(lanes, (screen - 1) * viewport, (screen + 3) * viewport),
    [lanes, screen, viewport],
  );
  const top = cells[0]?.top ?? 0;
  const reported = useRef<{ items?: T[]; top?: number }>({});
  useEffect(() => {
    if (!onVirtualListChange) return;
    const next = cells.map((cell) => items[cell.index]);
    const old = reported.current.items;
    if (old && old.length === next.length && old.every((item, i) => Object.is(item, next[i])))
      return;
    reported.current.items = next;
    onVirtualListChange(next);
  }, [items, cells, onVirtualListChange]);
  useEffect(() => {
    if (!onVirtualPlaceholderTopHeight || top === reported.current.top) return;
    reported.current.top = top;
    onVirtualPlaceholderTopHeight(top);
  }, [top, onVirtualPlaceholderTopHeight]);
  // 同一轮布局可能测量几十个卡片，合并后只复制一次尺寸表、重排一次。
  function measure(key: string | number, item: T, height: number) {
    const batch = pending.current;
    if (!batch.size)
      void Promise.resolve().then(() => {
        if (batch !== pending.current || !batch.size) return;
        pending.current = new Map();
        setMeasured((prev) => {
          const next = new Map(prev);
          for (const [id, cell] of batch) next.set(id, cell);
          if (next.size > items.length) {
            const keys = new Set(items.map((value, i) => keyExtractor?.(value, i) ?? i));
            for (const id of next.keys()) if (!keys.has(id)) next.delete(id);
          }
          return next;
        });
      });
    batch.set(key, { item, width: columnWidth, height });
  }
  return (
    <View
      style={{ height }}
      onLayout={(e) => {
        if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width);
      }}
    >
      {cells.map(({ index, left, top, height }) => {
        const item = items[index];
        const key = keyExtractor?.(item, index) ?? index;
        return (
          <View
            key={key}
            style={{
              position: 'absolute',
              left,
              top,
              width: columnWidth,
              height: getItemHeight ? height : undefined,
            }}
            onLayout={
              getItemHeight
                ? undefined
                : (e) => {
                    const actual = e.nativeEvent.layout.height;
                    if (actual > 0 && actual !== height) measure(key, item, actual);
                  }
            }
          >
            {renderItem?.({ item, index, separators })}
          </View>
        );
      })}
    </View>
  );
}
