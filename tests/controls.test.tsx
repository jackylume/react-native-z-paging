import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import {
  clearPagingCache,
  ZPaging,
  ZPagingProvider,
  type PageParams,
  type PagingCompletion,
  type ZPagingRef,
} from '../src';

afterEach(async () => {
  await cleanup();
  await clearPagingCache();
});

const props = {
  pageSize: 2,
  testID: 'items',
  renderItem: ({ item }: { item: string }) => <Text>{item}</Text>,
};

const more = () => fireEvent(screen.getByTestId('items'), 'endReached');

test('ref 刷新范围与重载不同，目标页失败后重试保留原参数，后续页恢复常规大小', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn(({ pageNo, pageSize }: PageParams) =>
    Promise.resolve(
      Array.from({ length: pageSize }, (_, i) => String((pageNo - 1) * pageSize + i)),
    ),
  );
  await render(<ZPaging {...props} ref={ref} query={query} auto={false} />);
  await act(() => ref.current!.reload());
  await act(() => ref.current!.doLoadMore());
  await act(() => ref.current!.refresh());
  expect(screen.getByText('3')).toBeTruthy();
  await more();
  query.mockRejectedValueOnce(new Error('离线'));
  await act(async () => {
    await expect(ref.current!.refreshToPage(4)).rejects.toThrow('离线');
  });
  expect(screen.getByText('5')).toBeTruthy();
  expect(screen.getByText('加载失败，点击重试')).toBeTruthy();
  await act(() => ref.current!.retry());
  expect(screen.getByText('7')).toBeTruthy();
  await more();
  expect(screen.getByText('9')).toBeTruthy();
  await act(() => ref.current!.reload());
  expect(screen.queryByText('2')).toBeNull();
  expect(query.mock.calls.map(([p]) => [p.pageNo, p.pageSize])).toEqual([
    [1, 2],
    [2, 2],
    [1, 4],
    [3, 2],
    [1, 8],
    [1, 8],
    [5, 2],
    [1, 2],
  ]);
});

test('非 1 起始页按实际覆盖范围刷新，使用扩展后的大小判断短页', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn().mockResolvedValueOnce(['a', 'b']).mockResolvedValue(['c', 'd', 'e']);
  await render(<ZPaging {...props} ref={ref} query={query} defaultPageNo={0} />);
  await act(() => ref.current!.refreshToPage(1));
  expect(query).toHaveBeenLastCalledWith({
    pageNo: 0,
    pageSize: 4,
    from: 'refresh',
    lastItem: 'b',
  });
  expect(screen.getByText('没有更多了')).toBeTruthy();
  await more();
  expect(query).toHaveBeenCalledTimes(2);
});

test('兼容 onQuery 两参数、手动失败、总数、显式 noMore 和重复完成', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const onQuery = vi.fn((pageNo: number, pageSize: number) => {
    if (pageNo === 1) void ref.current!.completeByTotal(['甲', '乙'], pageSize + 1);
    else void ref.current!.complete(false);
  });
  await render(
    <ZPaging
      {...props}
      ref={ref}
      onQuery={onQuery}
      renderHeader={({ total }) => <Text>总数 {total}</Text>}
    />,
  );
  expect(screen.getByText('总数 3')).toBeTruthy();
  await more();
  expect(screen.getByText('甲')).toBeTruthy();
  onQuery.mockImplementationOnce(() => {
    void ref.current!.completeByNoMore(['丙'], false);
    void ref.current!.complete(['重复']);
  });
  await act(() => ref.current!.retry());
  expect(screen.queryByText('重复')).toBeNull();
  expect(screen.getByText('丙')).toBeTruthy();
  onQuery.mockImplementationOnce(() => ref.current!.complete(['丁']));
  await more();
  expect(screen.getByText('没有更多了')).toBeTruthy();
  expect(onQuery.mock.calls.map(([pageNo]) => pageNo)).toEqual([1, 2, 2, 3]);
});

test('旧式异步 ref 完成回调不能把上一次搜索的结果写入新列表', async () => {
  const ref = createRef<ZPagingRef<string>>();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const list = (keyword: string) => (
    <ZPaging
      {...props}
      ref={ref}
      queryKey={[keyword]}
      onQuery={async () => {
        if (keyword === '旧') await pending;
        void ref.current!.complete([keyword]);
      }}
    />
  );
  const { rerender } = await render(list('旧'));
  await rerender(list('新'));
  await act(() => release());
  expect(screen.getByText('新')).toBeTruthy();
  expect(screen.queryByText('旧')).toBeNull();
});

test('请求绑定的 completion 支持并发换条件，忽略失效和重复结果', async () => {
  const tasks: PagingCompletion<string>[] = [];
  const list = (key: string) => (
    <ZPaging
      {...props}
      queryKey={[key]}
      onQuery={(_page, _size, done) => {
        tasks.push(done);
      }}
    />
  );
  const { rerender } = await render(list('旧'));
  await rerender(list('新'));
  expect(tasks).toHaveLength(2);
  await act(() => tasks[0].completeByNoMore(['过期'], true));
  expect(screen.queryByText('过期')).toBeNull();
  await act(() => tasks[1].complete(['最新']));
  expect(screen.getByText('最新')).toBeTruthy();
});

test('手动设置本地数据，支持替换、指定页和加载更多', async () => {
  const ref = createRef<ZPagingRef<string>>();
  await render(<ZPaging {...props} auto={false} ref={ref} />);
  await act(() => ref.current!.setLocalPaging(['1', '2', '3', '4', '5']));
  expect(screen.queryByText('3')).toBeNull();
  await act(() => ref.current!.refreshToPage(2));
  expect(screen.getByText('4')).toBeTruthy();
  await more();
  expect(screen.getByText('5')).toBeTruthy();
  await act(() => ref.current!.setLocalPaging(['新']));
  expect(screen.queryByText('1')).toBeNull();
  expect(screen.getByText('新')).toBeTruthy();
});

test('内存缓存按条件隔离，命中时恢复进度，清除后重查，失败不污染缓存', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi
    .fn()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockResolvedValueOnce(['丙', '丁'])
    .mockRejectedValueOnce(new Error('离线'))
    .mockResolvedValueOnce(['另一个'])
    .mockResolvedValueOnce(['戊'])
    .mockResolvedValueOnce(['重新加载']);
  const list = (key: string) => (
    <ZPaging
      {...props}
      query={query}
      ref={ref}
      queryKey={[key]}
      cacheKey="products"
      cacheMode="restore"
      autoCleanListWhenReload={false}
      showUpdateTime
    />
  );
  const { rerender } = await render(list('a'));
  await more();
  await act(async () => {
    await expect(ref.current!.reload()).rejects.toThrow('离线');
  });
  await rerender(list('b'));
  expect(screen.getByText('另一个')).toBeTruthy();
  await rerender(list('a'));
  expect(screen.getByText('丁')).toBeTruthy();
  expect(screen.getByText(/上次更新/)).toBeTruthy();
  expect(screen.queryByText('加载失败，点击重试')).toBeNull();
  expect(query).toHaveBeenCalledTimes(4);
  await more();
  expect(query).toHaveBeenLastCalledWith({
    pageNo: 3,
    pageSize: 2,
    from: 'load-more',
    lastItem: '丁',
  });
  await clearPagingCache('products');
  await cleanup();
  await render(list('a'));
  expect(screen.getByText('重新加载')).toBeTruthy();
});

test('嵌套全局配置与局部文案、固定区和滚动头尾共存，换条件保留搜索框实例', async () => {
  const query = vi.fn(async () => ['一']);
  const list = (key: string) => (
    <ZPagingProvider value={{ pageSize: 4, defaultPageNo: 0, noMoreText: 'End' }}>
      <ZPagingProvider value={{ emptyText: 'Empty' }}>
        <ZPaging
          query={query}
          testID="items"
          queryKey={[key]}
          noMoreText="Done"
          renderTop={() => <TextInput testID="search" />}
          renderBottom={() => <Text>结算</Text>}
          ListHeaderComponent={() => <Text>滚动头部</Text>}
          ListFooterComponent={<Text>滚动尾部</Text>}
          renderItem={({ item }) => <Text>{item.toUpperCase()}</Text>}
        />
      </ZPagingProvider>
    </ZPagingProvider>
  );
  const { rerender } = await render(list('a'));
  const search = screen.getByTestId('search');
  expect(query).toHaveBeenCalledWith({ pageNo: 0, pageSize: 4, from: 'initial', lastItem: null });
  expect(screen.getByText('Done')).toBeTruthy();
  expect(screen.getByText('滚动头部')).toBeTruthy();
  expect(screen.getByText('滚动尾部')).toBeTruthy();
  expect(screen.getByText('结算')).toBeTruthy();
  await rerender(list('b'));
  expect(screen.getByTestId('search')).toBe(search);
});

test('加载、追加、失败和结束都可自定义，错误传入原异常', async () => {
  let release!: (list: string[]) => void;
  const wait = () =>
    new Promise<string[]>((resolve) => {
      release = resolve;
    });
  const query = vi
    .fn(wait)
    .mockImplementationOnce(wait)
    .mockRejectedValueOnce(new Error('无法连接'));
  await render(
    <ZPaging
      {...props}
      query={query}
      renderLoading={() => <Text>骨架屏</Text>}
      renderLoadingMore={() => <Text>下一页</Text>}
      renderLoadMoreError={({ error, retry }) => (
        <Pressable onPress={retry}>
          <Text>{(error as Error).message}</Text>
        </Pressable>
      )}
      renderNoMore={() => <Text>完毕</Text>}
    />,
  );
  expect(screen.getByText('骨架屏')).toBeTruthy();
  await act(() => release(['甲', '乙']));
  await more();
  await fireEvent.press(screen.getByText('无法连接'));
  expect(screen.getByText('下一页')).toBeTruthy();
  await act(() => release(['丙']));
  expect(screen.getByText('完毕')).toBeTruthy();
});

test('聊天加载历史时插入新消息，旧页返回后新消息仍在，禁用普通下拉刷新', async () => {
  const ref = createRef<ZPagingRef<string>>();
  let release!: (list: string[]) => void;
  const query = vi
    .fn()
    .mockResolvedValueOnce(['今天', '昨天'])
    .mockReturnValueOnce(
      new Promise<string[]>((resolve) => {
        release = resolve;
      }),
    );
  await render(<ZPaging {...props} query={query} ref={ref} chatMode />);
  await fireEvent(screen.getByTestId('items'), 'refresh');
  expect(query).toHaveBeenCalledTimes(1);
  await more();
  await act(() => ref.current!.addChatRecordData('新消息'));
  await act(() => release(['前天']));
  expect(screen.getByText('前天')).toBeTruthy();
  expect(screen.getByText('新消息')).toBeTruthy();
  expect(screen.getByText('今天')).toBeTruthy();
});

test('聊天的即时消息不占历史记录总数，首屏返回时也不丢消息', async () => {
  const ref = createRef<ZPagingRef<string>>();
  let release!: (result: { list: string[]; total: number }) => void;
  const query = vi
    .fn()
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce({ list: ['历史3', '历史4'], total: 5 })
    .mockResolvedValueOnce({ list: ['历史5'], total: 5 });
  await render(<ZPaging {...props} chatMode ref={ref} query={query} />);
  await act(() => ref.current!.addChatRecordData('刚收到'));
  await act(() => release({ list: ['历史1', '历史2'], total: 5 }));
  expect(screen.getByText('刚收到')).toBeTruthy();
  await act(() => ref.current!.addChatRecordData('刚发出'));
  await more();
  await more();
  expect(screen.getByText('历史5')).toBeTruthy();
  expect(screen.getByText('刚发出')).toBeTruthy();
  expect(screen.getByText('没有更多了')).toBeTruthy();
});

test('旧请求失败或卸载后完成，都不能修改新条件下的数据或污染缓存', async () => {
  let reject!: (error: Error) => void;
  let release!: (rows: string[]) => void;
  const query = vi
    .fn()
    .mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    )
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValue(['当前']);
  const list = (keyword: string) => (
    <ZPaging {...props} query={query} cacheKey="late" queryKey={[keyword]} />
  );
  const { rerender, unmount } = await render(list('A'));
  await rerender(list('B'));
  await act(() => reject(new Error('旧请求失败')));
  expect(screen.queryByText('加载失败，点击重试')).toBeNull();
  await unmount();
  await act(() => release(['已卸载']));
  await render(list('B'));
  expect(query).toHaveBeenCalledTimes(3);
  expect(screen.getByText('当前')).toBeTruthy();
});

test('关闭自动请求后再启用会查询，刷新与加载开关不屏蔽主动请求', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi
    .fn()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockResolvedValueOnce(['丙'])
    .mockResolvedValue(['丁']);
  const list = (auto: boolean) => (
    <ZPaging
      {...props}
      auto={auto}
      ref={ref}
      query={query}
      loadMoreEnabled={false}
      refreshEnabled={false}
    />
  );
  const { rerender } = await render(list(false));
  await rerender(list(true));
  expect(screen.getByText('乙')).toBeTruthy();
  await act(() => ref.current!.doLoadMore());
  expect(screen.getByText('丙')).toBeTruthy();
  expect(screen.queryByText('没有更多了')).toBeNull();
  await act(() => ref.current!.reload());
  expect(screen.getByText('丁')).toBeTruthy();
  expect(query.mock.calls.map(([params]) => params.pageNo)).toEqual([1, 2, 1]);
});

test('手动查询抛出异常时进入失败状态，显式空页阻止持续触底', async () => {
  const onQuery = vi
    .fn((_page: number, _size: number, done: PagingCompletion<string>) => {
      void done.completeByNoMore([], false);
    })
    .mockRejectedValueOnce(new Error('连接中断'));
  const ref = createRef<ZPagingRef<string>>();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      onQuery={onQuery}
      renderError={({ error }) => <Text>{String(error)}</Text>}
    />,
  );
  expect(screen.getByText(/连接中断/)).toBeTruthy();
  await act(() => ref.current!.retry());
  expect(screen.getByText('暂无数据')).toBeTruthy();
  await more();
  expect(onQuery).toHaveBeenCalledTimes(2);
});
