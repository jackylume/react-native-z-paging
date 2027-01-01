import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { FlatList, Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, type ZPagingRef } from '../src';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const list = () => screen.getByTestId('list');
const rows = [1, 2, 3, 4, 5, 6];
const props = {
  testID: 'list',
  localData: rows,
  pageSize: 4,
  renderItem: ({ item }: { item: number }) => <Text>行{item}</Text>,
};
const create = () => createRef<ZPagingRef<number>>();

test('重复调用 doLoadMore 等待同一页，未测量前遵守 insideMore=false', async () => {
  const query = vi.fn().mockResolvedValueOnce([1, 2]);
  let send!: (data: number[]) => void;
  query.mockImplementationOnce(
    () =>
      new Promise<number[]>((resolve) => {
        send = resolve;
      }),
  );
  const ref = create();
  await render(
    <ZPaging
      {...props}
      localData={undefined}
      query={query}
      ref={ref}
      pageSize={2}
      insideMore={false}
    />,
  );
  await fireEvent(list(), 'endReached');
  expect(query).toHaveBeenCalledTimes(1);
  await act(async () => {
    const first = ref.current!.doLoadMore();
    const second = ref.current!.doLoadMore();
    send([3]);
    expect(await first).toEqual(await second);
  });
  expect(query).toHaveBeenCalledTimes(2);
});
test('同步本地刷新产生刷新、完成、复位事件，完成提示可限制滚动', async () => {
  vi.useFakeTimers();
  const ref = create(),
    status = vi.fn(),
    restore = vi.fn(),
    ended = vi.fn();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      refreshDuration={0}
      refreshCompleteDelay={200}
      refreshCompleteScrollable={false}
      onRefreshStatusChange={status}
      onRestore={restore}
      onRefreshEnd={ended}
    />,
  );
  await act(async () => {
    await ref.current!.reload(true);
  });
  expect(status.mock.calls).toEqual([['refreshing'], ['complete']]);
  expect(ended).toHaveBeenCalledWith(true);
  expect(list().props.scrollEnabled).toBe(false);
  expect(restore).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(201);
  });
  expect(status.mock.calls.at(-1)).toEqual(['pulling']);
  expect(restore).toHaveBeenCalledOnce();
  expect(list().props.scrollEnabled).not.toBe(false);
});
test('纯刷新未注册业务回调时不挂起，默认加载提示不覆盖空页手动入口', async () => {
  const ref = create();
  const { rerender } = await render(<ZPaging<number> testID="list" ref={ref} refresherOnly />);
  await fireEvent(list(), 'refresh');
  expect(ref.current!.getState().refreshing).toBe(false);
  await rerender(<ZPaging {...props} loadMoreDefaultAsLoading />);
  expect(screen.getByText('加载中…')).toBeTruthy();
  await rerender(
    <ZPaging
      {...props}
      localData={undefined}
      query={() => ({ list: [], noMore: false })}
      loadMoreDefaultAsLoading
    />,
  );
  expect(screen.getByText('点击加载更多')).toBeTruthy();
});
test('支持按轴滚动、按索引定位与偏移，水平方向按原生横向滚动', async () => {
  const ref = create();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const at = vi.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
  const { rerender } = await render(<ZPaging {...props} ref={ref} numColumns={2} />);
  ref.current!.scrollToY(110, 10, true);
  expect(offset).toHaveBeenLastCalledWith({ offset: 100, animated: true });
  ref.current!.scrollIntoViewByIndex(3, 10);
  expect(at).toHaveBeenLastCalledWith({ index: 1, viewOffset: 10, animated: false });
  await rerender(<ZPaging {...props} ref={ref} horizontal />);
  ref.current!.scrollToX(100, 12);
  expect(offset).toHaveBeenLastCalledWith({ offset: 88, animated: false });
});
test('常规列表透传可见项并按行高报告顶部占位，重渲染不重复通知', async () => {
  const top = vi.fn(),
    visible = vi.fn(),
    native = vi.fn();
  await render(
    <ZPaging
      {...props}
      pageSize={6}
      getItemLayout={(_, index) => ({ index, length: 40, offset: 40 * index })}
      onViewableItemsChanged={native}
      onVirtualListChange={visible}
      onVirtualPlaceholderTopHeight={top}
    />,
  );
  const event = {
    viewableItems: [
      { item: 3, index: 2, isViewable: true },
      { item: 4, index: 3, isViewable: true },
    ],
    changed: [],
  };
  await fireEvent(list(), 'viewableItemsChanged', event);
  expect(native).toHaveBeenCalledWith(event);
  expect(visible).toHaveBeenLastCalledWith([3, 4]);
  expect(top).toHaveBeenLastCalledWith(80);
});
test('万条瀑布流滚动到末尾仅挂载窗口内项目，内联回调变更不重复通知', async () => {
  const data = Array.from({ length: 10000 }, (_, i) => i + 1);
  const visible = vi.fn(),
    top = vi.fn();
  const grid = () => (
    <ZPaging
      {...props}
      localData={data}
      pageSize={data.length}
      masonry
      getItemHeight={() => 100}
      onVirtualListChange={(items) => visible(items)}
      onVirtualPlaceholderTopHeight={(height) => top(height)}
    />
  );
  const { rerender } = await render(grid());
  expect(screen.getAllByText(/^行/).length).toBeLessThan(100);
  expect(screen.queryByText('行10000')).toBeNull();
  await rerender(grid());
  expect(visible).toHaveBeenCalledTimes(1);
  expect(top).toHaveBeenCalledTimes(1);
  await fireEvent.scroll(list(), {
    nativeEvent: {
      contentOffset: { x: 0, y: 499600 },
      contentSize: { width: 360, height: 500000 },
      layoutMeasurement: { width: 360, height: 400 },
    },
  });
  expect(screen.getByText('行10000')).toBeTruthy();
  expect(screen.queryByText('行1')).toBeNull();
  expect(screen.getAllByText(/^行/).length).toBeLessThan(30);
  expect(top.mock.calls.at(-1)![0]).toBeGreaterThan(490000);
});

test('动态增加或关闭可见区监听时保留 FlatList 的当前页', async () => {
  const ref = create();
  const changed = vi.fn();
  const view = (enabled: boolean) => (
    <ZPaging {...props} ref={ref} onVirtualListChange={enabled ? changed : undefined} />
  );
  const { rerender } = await render(view(false));
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  await rerender(view(true));
  await fireEvent(list(), 'viewableItemsChanged', {
    viewableItems: [{ item: 5, index: 4, isViewable: true }],
    changed: [],
  });
  expect(changed).toHaveBeenLastCalledWith([5]);
  await rerender(view(false));
  expect(ref.current!.getState().pageNo).toBe(2);
});
