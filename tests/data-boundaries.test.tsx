import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, type PagingCompletion, type ZPagingRef } from '../src';
import { masonryLayout } from '../src/components/masonryLayout';
import { advance, list, pending, row } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('正数 delay 从到达后计时并优先于 minDelay，切换条件取消旧计时，失败也遵守同一等待', async () => {
  vi.useFakeTimers();
  const a = pending<string[]>(),
    b = pending<string[]>();
  const query = vi
    .fn()
    .mockReturnValueOnce(a.promise)
    .mockReturnValueOnce(b.promise)
    .mockRejectedValueOnce(new Error('断网'));
  const changed = vi.fn();
  const page = (key: string) => (
    <ZPaging<string>
      testID="list"
      renderItem={row}
      queryKey={[key]}
      query={query}
      delay={70}
      minDelay={300}
      onListChange={changed}
    />
  );
  const { rerender } = await render(page('a'));
  await advance(100);
  await act(() => a.resolve(['旧']));
  await advance(55);
  await rerender(page('b'));
  await advance(40);
  await act(() => b.resolve(['新']));
  await advance(69);
  expect(changed).not.toHaveBeenCalled();
  await advance(1);
  expect(changed.mock.calls).toEqual([[['新']]]);
  await fireEvent(list(), 'refresh');
  await advance(69);
  expect(screen.queryByText('加载失败，点击重试')).toBeNull();
  await advance(1);
  expect(screen.getByText('加载失败，点击重试')).toBeTruthy();
  expect(screen.getByText('新')).toBeTruthy();
});

test.each([true, false])(
  'autoCleanListWhenReload=%s 在重载失败时保留相应显示策略，重试替换旧页',
  async (clean) => {
    const query = vi
      .fn()
      .mockResolvedValueOnce(['原文'])
      .mockRejectedValueOnce(new Error('离线'))
      .mockResolvedValueOnce(['更新']);
    const end = vi.fn();
    const ref = createRef<ZPagingRef<string>>();
    await render(
      <ZPaging
        ref={ref}
        query={query}
        renderItem={row}
        autoCleanListWhenReload={clean}
        onRefreshEnd={end}
      />,
    );
    await act(async () => {
      await expect(ref.current!.reload()).rejects.toThrow('离线');
    });
    expect(ref.current!.getState().totalList).toEqual(clean ? [] : ['原文']);
    expect(!!screen.queryByText('原文')).toBe(!clean);
    await fireEvent.press(screen.getByText('加载失败，点击重试'));
    expect(ref.current!.getState()).toMatchObject({ totalList: ['更新'], error: undefined });
    expect(query.mock.calls.map(([p]) => p.from)).toEqual(['initial', 'reload', 'reload']);
    expect(end.mock.calls).toEqual([[false], [true]]);
  },
);

test('手动查询的本地切片可以报告失败，重试成功后失效回调不能再次提交', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const completions: PagingCompletion<string>[] = [];
  await render(
    <ZPaging
      ref={ref}
      pageSize={1}
      renderItem={row}
      onQuery={(_page, _size, done) => {
        completions.push(done);
      }}
    />,
  );
  await act(async () => {
    await expect(completions[0].setLocalPaging(['草稿'], false)).rejects.toThrow('Query failed');
  });
  await act(() => {
    void ref.current!.retry();
  });
  await act(async () => {
    await completions[1].setLocalPaging(['正文', '尾页']);
    await expect(completions[0].setLocalPaging(['旧'])).rejects.toThrow('Query failed');
    await ref.current!.doLoadMore();
  });
  expect(ref.current!.getState()).toMatchObject({
    totalList: ['正文', '尾页'],
    pageNo: 2,
    noMore: true,
  });
  await expect(ref.current!.setLocalPaging(['替换'], false)).resolves.toMatchObject({
    totalList: ['正文', '尾页'],
  });
});

test('未请求时调用完成方法不会写入列表，操作不可用的聊天和额外重试也不查询', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn(() => ['有效']);
  await render(<ZPaging ref={ref} query={query} renderItem={row} />);
  const api = ref.current!;
  for (const result of [
    api.complete(['无效']),
    api.completeByNoMore(['无效'], false),
    api.completeByTotal([], 100),
    api.completeByKey(['无效'], 'x'),
    api.completeByError('无效'),
    api.doChatRecordLoadMore(),
    api.retry(),
  ])
    await expect(result).resolves.toEqual({ totalList: ['有效'], noMore: true });
  api.addChatRecordData('无效');
  expect(api.getState().totalList).toEqual(['有效']);
  expect(query).toHaveBeenCalledOnce();
});

test('缺失 list 的响应进入错误态，重试接受负总数作为未知总数', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi
    .fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ list: ['正文'], total: -1 })
    .mockResolvedValueOnce({ list: [], total: -1 });
  await render(<ZPaging ref={ref} query={query} pageSize={1} renderItem={row} />);
  expect(ref.current!.getState().error).toBeInstanceOf(TypeError);
  await act(async () => {
    await ref.current!.retry();
  });
  expect(ref.current!.getState()).toMatchObject({ total: undefined, noMore: false });
  await act(async () => {
    await ref.current!.doLoadMore();
  });
  expect(ref.current!.getState()).toMatchObject({ totalList: ['正文'], noMore: true });
});

test('清空后旧的手动请求不再写入，未返回的 onQuery 异常不挂起下一次重载', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const first = pending<void>();
  const query = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockImplementationOnce(() => {
      throw new Error('同步失败');
    });
  await render(<ZPaging ref={ref} onQuery={query} renderItem={row} />);
  await act(() => {
    ref.current!.clear();
    void ref.current!.reload();
    ref.current!.clear();
    void ref.current!.reload();
    first.resolve();
  });
  expect(query).toHaveBeenCalledTimes(2);
  expect(ref.current!.getState()).toMatchObject({
    loading: false,
    totalList: [],
    error: new Error('同步失败'),
  });
});

test.each([
  [{ defaultPageNo: -1 }, 'Invalid defaultPageNo'],
  [{ pageSize: 1.5 }, 'Invalid pageSize'],
  [{ numColumns: 0 }, 'Invalid numColumns'],
] as const)('无效配置 %o 不发起请求', async (config, error) => {
  const query = vi.fn(() => ['正文']);
  await expect(render(<ZPaging {...config} query={query} renderItem={row} />)).rejects.toThrow(
    error,
  );
  expect(query).not.toHaveBeenCalled();
});

test('无效卡片尺寸、页码和编辑下标均不会污染已有内容', async () => {
  for (const height of [0, -1, NaN, Infinity])
    expect(() => masonryLayout(1, 2, 100, () => height)).toThrow('Invalid item height');
  const ref = createRef<ZPagingRef<string>>();
  await render(<ZPaging ref={ref} localData={['甲', '乙']} renderItem={row} />);
  const api = ref.current!;
  expect(() => api.refreshToPage(0)).toThrow('Invalid pageNo');
  expect(() => api.insertItem(-1, '丙')).toThrow('Invalid index');
  expect(() => api.updateItem(0.5, '丙')).toThrow('Invalid index');
  expect(() => api.removeItem(2)).toThrow('Invalid index');
  expect(api.getState().totalList).toEqual(['甲', '乙']);
});

test('首查、重载和范围刷新发生重叠时共享一次查询，后续下拉可异步转交给 refresh', async () => {
  const first = pending<string[]>();
  const query = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(['新']);
  const ref = createRef<ZPagingRef<string>>();
  const end = vi.fn();
  await render(
    <ZPaging
      testID="list"
      ref={ref}
      query={query}
      renderItem={row}
      onRefresh={async () => {
        await ref.current!.refresh();
      }}
      onRefreshEnd={end}
    />,
  );
  await act(async () => {
    const reload = ref.current!.reload();
    const range = ref.current!.refreshToPage(2);
    first.resolve(['首查']);
    expect(await reload).toEqual({ totalList: ['首查'], noMore: true });
    expect(await range).toEqual(await reload);
  });
  expect(query).toHaveBeenCalledOnce();
  await fireEvent(list(), 'refresh');
  expect(query.mock.calls.map(([p]) => p.from)).toEqual(['initial', 'refresh']);
  expect(ref.current!.getState().totalList).toEqual(['新']);
  expect(end).toHaveBeenCalledExactlyOnceWith(true);
});

test('下拉等待前置任务，任务抛出的字符串转为 Error，清空后不再发起后续请求', async () => {
  const wait = pending<void>();
  const onRefresh = vi.fn().mockRejectedValueOnce('网络中断').mockReturnValueOnce(wait.promise);
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn(() => ['初始']);
  await render(
    <ZPaging testID="list" ref={ref} query={query} renderItem={row} onRefresh={onRefresh} />,
  );
  await fireEvent(list(), 'refresh');
  expect(ref.current!.getState().error).toEqual(new Error('网络中断'));
  await fireEvent(list(), 'refresh');
  expect(ref.current!.getState().refreshing).toBe(true);
  await act(() => {
    ref.current!.clear();
    wait.resolve();
  });
  expect(query).toHaveBeenCalledOnce();
  expect(ref.current!.getState()).toMatchObject({ loading: false, totalList: [] });
});

test('按 queryKey 完成的手动请求仅接受结构匹配的键，原始异常对象可用于诊断', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn();
  const key = ['新闻', { page: '最新' }];
  const error = new TypeError('解码失败');
  await render(<ZPaging ref={ref} queryKey={key} onQuery={query} renderItem={row} />);
  await act(async () => {
    await ref.current!.completeByKey(['错误'], ['新闻', { page: '热门' }]);
    await expect(ref.current!.completeByError(error)).rejects.toBe(error);
  });
  expect(ref.current!.getState().error).toBe(error);
  await act(() => {
    void ref.current!.retry();
  });
  await act(async () => {
    await ref.current!.completeByKey(['正确'], ['新闻', { page: '最新' }]);
  });
  expect(ref.current!.getState().totalList).toEqual(['正确']);
});

test('关闭自动首查时更换本地数据，清除旧进度且未查询前不显示空态', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const page = (data: string[]) => (
    <ZPaging ref={ref} localData={data} auto={false} defaultPageNo={0} renderItem={row} />
  );
  const { rerender } = await render(page(['旧']));
  await act(async () => {
    await ref.current!.reload();
  });
  expect(screen.getByText('旧')).toBeTruthy();
  await rerender(page(['新']));
  expect(ref.current!.getState()).toMatchObject({ totalList: [], loading: false });
  expect(screen.queryByText('暂无数据')).toBeNull();
  await act(async () => {
    await ref.current!.reload();
  });
  expect(screen.getByText('新')).toBeTruthy();
});
