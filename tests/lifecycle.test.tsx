import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { FlatList, Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, type ZPagingRef, type PageParams, clearPagingCache } from '../src';

const props = {
  pageSize: 2,
  testID: 'list',
  renderItem: ({ item }: { item: number }) => <Text>{String(item)}</Text>,
};
const create = () => createRef<ZPagingRef<number>>();
afterEach(async () => {
  await cleanup();
  await clearPagingCache();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('中途关闭 auto 不挂起当前请求，也不重置页码', async () => {
  const ref = create();
  let finish!: (rows: number[]) => void;
  const query = vi.fn(
    () =>
      new Promise<number[]>((resolve) => {
        finish = resolve;
      }),
  );
  const view = (auto: boolean) => <ZPaging {...props} query={query} ref={ref} auto={auto} />;
  const { rerender } = await render(view(true));
  await rerender(view(false));
  await act(() => finish([1, 2]));
  expect(ref.current!.getState()).toMatchObject({ totalList: [1, 2], loading: false });
  await rerender(view(true));
  expect(query).toHaveBeenCalledTimes(1);
});

test('定时提交前 clear 和变更条件作废旧数据，minDelay 只等待剩余时间', async () => {
  vi.useFakeTimers();
  const ref = create();
  const query = vi.fn(async ({ pageNo }: PageParams) => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return [pageNo];
  });
  const view = (key: string) => (
    <ZPaging {...props} ref={ref} query={query} queryKey={[key]} minDelay={100} />
  );
  const { rerender } = await render(view('a'));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(65);
  });
  expect(ref.current!.getState().loading).toBe(true);
  await rerender(view('b'));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(99);
  });
  expect(screen.queryByText('1')).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(screen.getByText('1')).toBeTruthy();
  await act(() => {
    void ref.current!.reload();
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(80);
    ref.current!.clear();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.queryByText('1')).toBeNull();
  expect(ref.current!.getState().loading).toBe(false);
});
test('本地翻页延时与取消，自动补页不覆盖用户清空', async () => {
  vi.useFakeTimers();
  const ref = create();
  await render(<ZPaging {...props} localData={[1, 2, 3]} localPagingLoadingTime={100} ref={ref} />);
  await act(() => {
    void ref.current!.doLoadMore();
  });
  expect(screen.queryByText('3')).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByText('3')).toBeTruthy();
  await act(async () => {
    await ref.current!.reload();
    void ref.current!.doLoadMore();
    ref.current!.clear();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByText('暂无数据')).toBeTruthy();
});
test('按钮重载可禁用清空和回顶，同时显示全屏 loading 和底部加载状态', async () => {
  const ref = create();
  let finish!: (rows: number[]) => void;
  const query = vi
    .fn()
    .mockResolvedValueOnce([1, 2])
    .mockImplementationOnce(
      () =>
        new Promise<number[]>((resolve) => {
          finish = resolve;
        }),
    );
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      {...props}
      query={query}
      ref={ref}
      autoCleanListWhenReload={false}
      autoScrollToTopWhenReload={false}
      fullScreenLoading
      showLoadingWhenReload
      showLoadingMoreWhenReload
      renderLoading={() => <Text>全屏等待</Text>}
      renderLoadingMore={() => <Text>尾部等待</Text>}
    />,
  );
  await act(() => {
    void ref.current!.reload(true);
  });
  expect(screen.getByText('1')).toBeTruthy();
  expect(screen.getByText('全屏等待')).toBeTruthy();
  expect(screen.getByText('尾部等待')).toBeTruthy();
  expect(offset).not.toHaveBeenCalled();
  await act(() => finish([7]));
  expect(screen.queryByText('全屏等待')).toBeNull();
  expect(screen.getByText('7')).toBeTruthy();
});
test('显式关闭自动 reload 的下拉可自行结束，迟到的结束信号不会终止新刷新', async () => {
  const ref = create();
  const ends: (() => void)[] = [];
  const query = vi.fn(() => [1]);
  await render(
    <ZPaging
      {...props}
      ref={ref}
      query={query}
      reloadWhenRefresh={false}
      onRefresh={(end) => {
        ends.push(end);
      }}
    />,
  );
  const pull = () => fireEvent(screen.getByTestId('list'), 'refresh');
  await pull();
  await act(() => ends[0]());
  await pull();
  await act(() => ends[0]());
  expect(ref.current!.getState().refreshing).toBe(true);
  await act(() => ends[1]());
  expect(ref.current!.getState().refreshing).toBe(false);
  expect(query).toHaveBeenCalledTimes(1);
});
test('concat=false 只替换当前页，不缩减总数，关闭 reject 时保留失败状态', async () => {
  const ref = create();
  const query = vi
    .fn()
    .mockResolvedValueOnce({ list: [1, 2], total: 5 })
    .mockResolvedValueOnce({ list: [3, 4], total: 5 })
    .mockRejectedValueOnce(new Error('offline'));
  await render(
    <ZPaging {...props} query={query} ref={ref} concat={false} callNetworkReject={false} />,
  );
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  expect(ref.current!.getState()).toMatchObject({ total: 5, totalList: [3, 4], noMore: false });
  await act(async () => {
    await expect(ref.current!.doLoadMore()).resolves.toEqual({ totalList: [3, 4], noMore: false });
  });
  expect(ref.current!.getState().error).toBeInstanceOf(Error);
});
test('第一页显式空页还有更多时允许点击，避免盲目自动循环', async () => {
  const ref = create();
  const query = vi
    .fn()
    .mockResolvedValueOnce({ list: [], noMore: false })
    .mockResolvedValueOnce([8]);
  await render(<ZPaging {...props} ref={ref} query={query} />);
  await fireEvent(screen.getByTestId('list'), 'endReached');
  expect(query).toHaveBeenCalledOnce();
  await fireEvent.press(screen.getByText('点击加载更多'));
  expect(screen.getByText('8')).toBeTruthy();
});
test('手动首查同样支持持久化模式，使用恢复策略时不会多查', async () => {
  const ref = create();
  const query = vi.fn(() => [4]);
  const list = <ZPaging {...props} query={query} auto={false} ref={ref} cacheKey="manual" />;
  await render(list);
  await act(async () => {
    await ref.current!.reload();
  });
  await cleanup();
  await render(list);
  expect(screen.getByText('4')).toBeTruthy();
  expect(query).toHaveBeenCalledOnce();
});
test('更换数据源后旧 ref 不得再向缓存写入数据', async () => {
  const ref = create();
  const query = vi
    .fn()
    .mockResolvedValueOnce([1])
    .mockResolvedValueOnce([2])
    .mockResolvedValueOnce([3]);
  const list = (k: string) => (
    <ZPaging
      {...props}
      query={query}
      cacheKey="names"
      cacheMode="restore"
      ref={ref}
      queryKey={[k]}
    />
  );
  const { rerender } = await render(list('a'));
  const old = ref.current!;
  await rerender(list('b'));
  await act(async () => {
    await old.reload();
  });
  expect(query).toHaveBeenCalledTimes(2);
  await rerender(list('a'));
  expect(screen.getByText('1')).toBeTruthy();
});

test('关闭自动重查后，onRefresh 可以转交给手动 reload 且只结束一次', async () => {
  const ref = create();
  const query = vi.fn().mockResolvedValueOnce([1]).mockResolvedValueOnce([2]);
  const end = vi.fn();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      query={query}
      reloadWhenRefresh={false}
      onRefresh={() => ref.current?.reload()}
      onRefreshEnd={end}
    />,
  );
  await fireEvent(screen.getByTestId('list'), 'refresh');
  expect(query).toHaveBeenCalledTimes(2);
  expect(screen.getByText('2')).toBeTruthy();
  expect(end).toHaveBeenCalledTimes(1);
  expect(ref.current!.getState().refreshing).toBe(false);
});
test('下拉失败不展示成功提示，手动重试恢复内容', async () => {
  const ref = create();
  const query = vi
    .fn()
    .mockResolvedValueOnce([1])
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([2]);
  const end = vi.fn();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      query={query}
      refreshCompleteDelay={800}
      useCustomRefresh={false}
      onRefreshEnd={end}
    />,
  );
  await fireEvent(screen.getByTestId('list'), 'refresh');
  expect(end).toHaveBeenCalledWith(false);
  expect(screen.getByText('1')).toBeTruthy();
  expect(screen.queryByText('刷新完成')).toBeNull();
  await fireEvent.press(screen.getByText('加载失败，点击重试'));
  expect(end.mock.calls).toEqual([[false], [true]]);
  expect(screen.getByText('2')).toBeTruthy();
});
