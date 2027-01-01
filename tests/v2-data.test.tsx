import { act, cleanup, render, screen, fireEvent } from '@testing-library/react-native';
import { createRef } from 'react';
import { version } from '../package.json';
import { Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import {
  ZPaging,
  ZPagingProvider,
  clearPagingCache,
  type ZPagingRef,
  type PageParams,
  type PagingCompletion,
} from '../src';

afterEach(async () => {
  await cleanup();
  await clearPagingCache();
  vi.useRealTimers();
});

const rows = Array.from({ length: 9 }, (_, i) => i + 1);
const row = ({ item }: { item: number }) => <Text>项目{item}</Text>;
const props = { renderItem: row, pageSize: 4, testID: 'list' };
const refForList = () => createRef<ZPagingRef<number>>();

test('刷新目标大于总页数时回算实际页数，返回列表快照并保留请求来源', async () => {
  const ref = refForList();
  const query = vi.fn(({ pageNo, pageSize }: PageParams<number>) =>
    rows.slice((pageNo - 1) * pageSize, pageNo * pageSize),
  );
  await render(<ZPaging {...props} ref={ref} query={query} />);
  await act(async () => {
    expect(await ref.current!.refreshToPage(5)).toEqual({ totalList: rows, noMore: true });
    await ref.current!.refresh();
  });
  expect(query.mock.calls.map(([p]) => [p.pageNo, p.pageSize, p.from])).toEqual([
    [1, 4, 'initial'],
    [1, 20, 'refresh'],
    [1, 12, 'refresh'],
  ]);
  expect(ref.current!.getState()).toMatchObject({ pageNo: 3, noMore: true });
  expect(ref.current!.getVersion()).toBe(version);
});

test('完整返回值、失败 reject、重试和失败状态事件', async () => {
  const ref = refForList();
  const onListChange = vi.fn(),
    onLoadFailedChange = vi.fn(),
    onLoadMoreStatusChange = vi.fn();
  const query = vi
    .fn()
    .mockRejectedValueOnce(new Error('超时'))
    .mockResolvedValueOnce([1, 2, 3, 4])
    .mockResolvedValueOnce([5]);
  await render(
    <ZPaging
      {...props}
      auto={false}
      ref={ref}
      query={query}
      onListChange={onListChange}
      onLoadFailedChange={onLoadFailedChange}
      onLoadMoreStatusChange={onLoadMoreStatusChange}
    />,
  );
  await act(async () => {
    await expect(ref.current!.reload()).rejects.toThrow('超时');
  });
  expect(screen.getByText('加载失败，点击重试')).toBeTruthy();
  await act(async () => {
    expect(await ref.current!.retry()).toEqual({ totalList: [1, 2, 3, 4], noMore: false });
  });
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  expect(query.mock.calls[2][0]).toMatchObject({ from: 'load-more', lastItem: 4 });
  expect(onListChange).toHaveBeenLastCalledWith([1, 2, 3, 4, 5]);
  expect(onLoadFailedChange.mock.calls.map(([flag]) => flag)).toEqual([true, false]);
  expect(onLoadMoreStatusChange.mock.calls.map(([value]) => value)).toEqual(['loading', 'no-more']);
});

test('总数约束末页，空页显式还有更多时只允许主动继续', async () => {
  const ref = refForList();
  const onQuery = vi.fn((n: number, _size: number, done: PagingCompletion<number>) => {
    if (n === 1) void done.complete([1, 2, 3, 4]);
    if (n === 2) void done.completeByNoMore([], false);
    if (n === 3) void done.completeByTotal([5, 6, 7, 8], 6);
  });
  await render(<ZPaging {...props} ref={ref} onQuery={onQuery} />);
  await fireEvent(screen.getByTestId('list'), 'endReached');
  expect(screen.getByText('点击加载更多')).toBeTruthy();
  await fireEvent(screen.getByTestId('list'), 'endReached');
  expect(onQuery).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByText('点击加载更多'));
  expect(ref.current!.getState().totalList).toEqual([1, 2, 3, 4, 5, 6]);
  expect(screen.getByText('没有更多了')).toBeTruthy();
});

test('手动 completeByError 和 completeByKey 绑定到当前请求', async () => {
  const ref = refForList();
  const tasks: PagingCompletion<number>[] = [];
  await render(
    <ZPaging
      {...props}
      ref={ref}
      dataKey="a"
      onQuery={(_n, _s, d) => {
        tasks.push(d);
      }}
      renderError={({ error }) => <Text>{String(error)}</Text>}
    />,
  );
  await act(async () => {
    await expect(tasks[0].completeByError('连接失败')).rejects.toThrow('连接失败');
  });
  expect(screen.getByText(/连接失败/)).toBeTruthy();
  await act(() => {
    void ref.current!.retry();
  });
  await act(async () => {
    await tasks[1].completeByKey([9], 'b');
  });
  expect(screen.queryByText('项目9')).toBeNull();
  await act(async () => {
    expect(await tasks[1].completeByKey([3], 'a')).toEqual({ totalList: [3], noMore: true });
  });
  expect(screen.getByText('项目3')).toBeTruthy();
});

test('远程转本地后追加只切片，reload 和 refresh 会重新查询', async () => {
  const ref = refForList();
  const onQuery = vi.fn(() => {
    void ref.current!.setLocalPaging(rows);
  });
  await render(<ZPaging {...props} ref={ref} onQuery={onQuery} />);
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  expect(onQuery).toHaveBeenCalledTimes(1);
  await act(async () => {
    await ref.current!.refresh();
  });
  expect(onQuery).toHaveBeenCalledTimes(2);
  expect(screen.getByText('项目8')).toBeTruthy();
  await act(async () => {
    await ref.current!.reload();
  });
  expect(onQuery).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('项目8')).toBeNull();
});

test('增删改及替换不改远程页码，clear 取消未返回的请求并保持空列表', async () => {
  const ref = refForList();
  let send!: (v: number[]) => void;
  const query = vi
    .fn()
    .mockResolvedValueOnce([1, 2, 3, 4])
    .mockImplementationOnce(
      () =>
        new Promise<number[]>((resolve) => {
          send = resolve;
        }),
    )
    .mockResolvedValueOnce([9]);
  await render(<ZPaging {...props} ref={ref} query={query} />);
  await act(() => {
    ref.current!.addDataFromTop([10, 11], false);
    ref.current!.insertItem(1, 12);
    ref.current!.updateItem(0, 13);
    ref.current!.removeItem(2);
  });
  expect(ref.current!.getState()).toMatchObject({ pageNo: 1, totalList: [13, 12, 1, 2, 3, 4] });
  await act(() => {
    ref.current!.resetTotalData([7, 8]);
  });
  await act(() => {
    void ref.current!.doLoadMore();
  });
  expect(query.mock.calls[1][0]).toMatchObject({ pageNo: 2 });
  await act(() => {
    ref.current!.clear();
    send([5, 6]);
  });
  expect(screen.getByText('暂无数据')).toBeTruthy();
  expect(query).toHaveBeenCalledTimes(2);
  await act(async () => {
    await ref.current!.reload();
  });
  expect(screen.getByText('项目9')).toBeTruthy();
});
test('全局拦截器映射请求和响应，concat=false 追加时替换', async () => {
  const ref = refForList();
  const fetch = vi.fn(({ pageNo }: PageParams) => ({ records: pageNo === 1 ? [1, 2, 3, 4] : [5] }));
  await render(
    <ZPagingProvider
      value={{
        interceptor: {
          request: (p) => ({ ...p, token: 'ok' }),
          response: (result) => (result as { records: number[] }).records,
        },
      }}
    >
      <ZPaging<number>
        {...props}
        ref={ref}
        concat={false}
        fetch={fetch}
        fetchParams={{ sort: 'price' }}
      />
    </ZPagingProvider>,
  );
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  expect(fetch).toHaveBeenLastCalledWith(
    expect.objectContaining({ pageNo: 2, lastItem: 4, token: 'ok', sort: 'price' }),
  );
  expect(ref.current!.getState().totalList).toEqual([5]);
});

test('异步切换分类时只有本轮 done.setLocalPaging 能接管本地分页', async () => {
  const tasks: PagingCompletion<number>[] = [];
  const ref = refForList();
  const view = (key: string) => (
    <ZPaging
      {...props}
      queryKey={[key]}
      ref={ref}
      onQuery={(_n, _s, done) => {
        tasks.push(done);
      }}
    />
  );
  const { rerender } = await render(view('A'));
  await rerender(view('B'));
  await act(async () => {
    await tasks[0].setLocalPaging([99]);
    expect(ref.current!.getState().loading).toBe(true);
    await tasks[1].setLocalPaging(rows);
    await ref.current!.doLoadMore();
  });
  expect(tasks).toHaveLength(2);
  expect(ref.current!.getState().totalList).toEqual(rows.slice(0, 8));
});
test('主动指定追加失败原因时尾部展示对应文案，重试同一页', async () => {
  const onQuery = vi.fn((pageNo: number, _s: number, done: PagingCompletion<number>) => {
    if (pageNo === 1) void done.complete(rows.slice(0, 4));
    else if (onQuery.mock.calls.length === 2) void done.completeByError('网络断开，请点此重试');
    else void done.complete([5]);
  });
  await render(<ZPaging {...props} onQuery={onQuery} />);
  await fireEvent(screen.getByTestId('list'), 'endReached');
  await fireEvent.press(screen.getByText('网络断开，请点此重试'));
  expect(screen.getByText('项目5')).toBeTruthy();
  expect(onQuery.mock.calls.map((args) => args[0])).toEqual([1, 2, 2]);
});
