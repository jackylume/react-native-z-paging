import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { clearPagingCache, ZPaging, type ZPagingRef, type PagingStorage } from '../src';

afterEach(async () => {
  await cleanup();
  await clearPagingCache();
});
const props = { pageSize: 2, renderItem: ({ item }: { item: string }) => <Text>{item}</Text> };
function createStorage() {
  const db = new Map<string, string>();
  const store: PagingStorage = {
    getItem: async (key) => db.get(key) ?? null,
    setItem: async (key, value) => {
      db.set(key, value);
    },
    removeItem: async (key) => {
      db.delete(key);
    },
  };
  return { db, store };
}

test('持久缓存先回显再请求，default 不随下拉覆盖，手动更新仅保存首屏', async () => {
  const { store } = createStorage();
  const ref = createRef<ZPagingRef<string>>();
  let resolve!: (rows: string[]) => void;
  const query = vi
    .fn()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockResolvedValueOnce(['丙'])
    .mockResolvedValueOnce(['下拉'])
    .mockReturnValueOnce(
      new Promise<string[]>((done) => {
        resolve = done;
      }),
    );
  const list = (auto = true) => (
    <ZPaging {...props} ref={ref} auto={auto} query={query} cacheKey="books" storage={store} />
  );
  await render(list());
  await act(async () => {
    await ref.current!.doLoadMore();
    await ref.current!.reload();
  });
  await cleanup();
  await render(list());
  expect(screen.getByText('甲')).toBeTruthy();
  expect(screen.queryByText('丙')).toBeNull();
  expect(query).toHaveBeenCalledTimes(4);
  await act(async () => {
    resolve(['新1', '新2', '新3']);
  });
  await act(async () => {
    await ref.current!.updateCache();
  });
  await cleanup();
  await render(list(false));
  expect(screen.getByText('新2')).toBeTruthy();
  expect(screen.queryByText('新3')).toBeNull();
  await cleanup();
  await clearPagingCache('books', store);
  await render(list(false));
  expect(screen.queryByText('新2')).toBeNull();
});

test('持久存储并行写入隔离，always 更新最新值，restore 恢复完整分页与更新时间', async () => {
  const { store } = createStorage();
  const a = createRef<ZPagingRef<string>>(),
    b = createRef<ZPagingRef<string>>();
  const queryA = vi.fn().mockResolvedValueOnce(['A1']).mockResolvedValueOnce(['A2']);
  const queryB = vi.fn().mockResolvedValueOnce(['B1', 'B2']).mockResolvedValueOnce(['B3']);
  const list = (auto = true) => (
    <>
      <ZPaging
        {...props}
        cacheKey="a"
        cacheMode="always"
        ref={a}
        query={queryA}
        storage={store}
        auto={auto}
      />
      <ZPaging
        {...props}
        cacheKey="b"
        cacheMode="restore"
        ref={b}
        query={queryB}
        storage={store}
        showUpdateTime
        refreshUpdateTimeKey="history"
      />
    </>
  );
  await render(list());
  await act(async () => {
    await Promise.all([a.current!.reload(), b.current!.doLoadMore()]);
  });
  await cleanup();
  await render(list(false));
  expect(queryB).toHaveBeenCalledTimes(2);
  expect(screen.getByText('A2')).toBeTruthy();
  expect(screen.getByText('B3')).toBeTruthy();
  expect(screen.getByText(/上次更新/)).toBeTruthy();
  await cleanup();
  await clearPagingCache(undefined, store);
  await render(
    <ZPaging
      {...props}
      auto={false}
      storage={store}
      showUpdateTime
      refreshUpdateTimeKey="history"
    />,
  );
  expect(screen.getByText(/上次更新/)).toBeTruthy();
});

test('损坏或不可用的缓存不阻止远程查询，延迟读取不能覆盖手动重载', async () => {
  const { store, db } = createStorage();
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn().mockResolvedValue(['来自网络']);
  const list = <ZPaging {...props} ref={ref} query={query} cacheKey="test" storage={store} />;
  await render(list);
  await cleanup();
  db.set([...db.keys()][0], 'not json');
  await render(list);
  expect(screen.getByText('来自网络')).toBeTruthy();
  await cleanup();
  const onCacheError = vi.fn();
  const broken = {
    ...store,
    getItem: async () => {
      throw new Error('不可用');
    },
  };
  await render(
    <ZPaging
      {...props}
      storage={broken}
      onCacheError={onCacheError}
      cacheKey="bad"
      query={query}
    />,
  );
  expect(onCacheError).toHaveBeenCalled();
  expect(screen.getByText('来自网络')).toBeTruthy();
  await cleanup();
  let open!: (value: null) => void;
  const blocked = {
    ...store,
    getItem: () =>
      new Promise<null>((resolve) => {
        open = resolve;
      }),
  };
  await render(<ZPaging {...props} ref={ref} storage={blocked} query={query} cacheKey="blocked" />);
  await act(async () => {
    await ref.current!.reload();
    open(null);
  });
  expect(query).toHaveBeenCalledTimes(4);
  expect(screen.getByText('来自网络')).toBeTruthy();
});

test('结构错误的持久化快照不能被当作完整分页恢复', async () => {
  const { store, db } = createStorage();
  const query = vi.fn(() => ['新数据']);
  const view = (
    <ZPaging {...props} cacheKey="shape" cacheMode="restore" storage={store} query={query} />
  );
  await render(view);
  await cleanup();
  const [key, value] = [...db.entries()][0];
  const cache = JSON.parse(value);
  cache[0][1].data.items = 'bad';
  db.set(key, JSON.stringify(cache));
  await render(view);
  expect(query).toHaveBeenCalledTimes(2);
  expect(screen.getByText('新数据')).toBeTruthy();
});
test('无分页的纯刷新成功时间同样可跨组件恢复，失败不改写', async () => {
  const { store } = createStorage();
  const ref = createRef<ZPagingRef<string>>();
  const view = (
    <ZPaging
      {...props}
      testID="only"
      ref={ref}
      storage={store}
      refresherOnly
      showUpdateTime
      refreshUpdateTimeKey="only"
      onRefresh={async () => {}}
    />
  );
  await render(view);
  await fireEvent(screen.getByTestId('only'), 'refresh');
  expect(screen.getByText(/上次更新/)).toBeTruthy();
  await cleanup();
  const failed = (
    <ZPaging
      {...props}
      testID="only"
      ref={ref}
      storage={store}
      refresherOnly
      showUpdateTime
      refreshUpdateTimeKey="only"
      onRefresh={async () => {
        throw new Error('offline');
      }}
    />
  );
  await render(failed);
  const before = screen.getByText(/上次更新/).props.children;
  const writes = vi.spyOn(store, 'setItem');
  await fireEvent(screen.getByTestId('only'), 'refresh');
  expect(writes).not.toHaveBeenCalled();
  expect(screen.getByText(/上次更新/).props.children).toEqual(before);
});

test.each(['内存', '持久化'])(
  '%s最多保存 20 份快照，重写旧键后淘汰下一份最早的快照',
  async (mode) => {
    const storage = mode === '持久化' ? createStorage().store : undefined;
    const ref = createRef<ZPagingRef<string>>();
    const query = vi.fn(() => ['本次']);
    const view = (key: number, auto = true) => (
      <ZPaging
        {...props}
        ref={ref}
        query={query}
        queryKey={[key]}
        auto={auto}
        storage={storage}
        cacheKey="books"
        cacheMode="restore"
      />
    );
    const { rerender } = await render(view(0));
    for (let i = 1; i < 20; i++) await rerender(view(i));
    await rerender(view(0));
    expect(query).toHaveBeenCalledTimes(20);
    await act(() => ref.current!.resetTotalData(['已改写']));
    await ref.current!.updateCache();
    await rerender(view(20));
    expect(query).toHaveBeenCalledTimes(21);
    await rerender(view(1, false));
    expect(ref.current!.getState().totalList).toEqual([]);
    await rerender(view(0, false));
    expect(ref.current!.getState().totalList).toEqual(['已改写']);
    await rerender(view(2, false));
    expect(ref.current!.getState().totalList).toEqual(['本次']);
    await clearPagingCache('books', storage);
    await rerender(view(0, false));
    expect(ref.current!.getState().totalList).toEqual([]);
    expect(query).toHaveBeenCalledTimes(21);
  },
);

test('写入失败只报缓存错误，手动保存可重试，恢复不重复发起查询', async () => {
  const { store } = createStorage();
  const ref = createRef<ZPagingRef<string>>();
  const failed = vi.fn();
  const query = vi.fn(() => ['正文']);
  const full = new Error('空间不足');
  vi.spyOn(store, 'setItem').mockRejectedValueOnce(full).mockRejectedValueOnce(full);
  const view = (
    <ZPaging
      {...props}
      ref={ref}
      storage={store}
      cacheKey="disk"
      cacheMode="restore"
      query={query}
      onCacheError={failed}
    />
  );
  const { unmount } = await render(view);
  expect(screen.getByText('正文')).toBeTruthy();
  expect(failed).toHaveBeenCalledExactlyOnceWith(full);
  await expect(ref.current!.updateCache()).rejects.toBe(full);
  expect(failed).toHaveBeenCalledTimes(2);
  expect(ref.current!.getState().error).toBeUndefined();
  await ref.current!.updateCache();
  await unmount();
  await render(view);
  expect(query).toHaveBeenCalledOnce();
  expect(screen.getByText('正文')).toBeTruthy();
});

test('仅按刷新时间键恢复内存时间，不自动恢复列表，未启用查询也可显示', async () => {
  const query = vi.fn(() => ['甲']);
  const page = (auto: boolean) => (
    <ZPaging
      {...props}
      query={query}
      auto={auto}
      showUpdateTime
      updateTimeText="同步于"
      refreshUpdateTimeKey="memory-clock"
    />
  );
  const { unmount } = await render(page(true));
  const first = screen.getByText(/^同步于 /).props.children;
  await unmount();
  await render(page(false));
  expect(screen.getByText(/^同步于 /).props.children).toEqual(first);
  expect(screen.queryByText('甲')).toBeNull();
  expect(query).toHaveBeenCalledOnce();
});

test('等待持久缓存时关闭自动查询会退出首屏加载，再开启才查询，卸载后的旧 ref 不再通知', async () => {
  const { store } = createStorage();
  let resume!: (v: null) => void;
  vi.spyOn(store, 'getItem').mockImplementationOnce(
    () =>
      new Promise<null>((resolve) => {
        resume = resolve;
      }),
  );
  const query = vi.fn(() => ['新']);
  const changed = vi.fn();
  const ref = createRef<ZPagingRef<string>>();
  const page = (auto: boolean) => (
    <ZPaging
      {...props}
      ref={ref}
      query={query}
      storage={store}
      cacheKey="initial"
      auto={auto}
      onListChange={changed}
    />
  );
  const { rerender, unmount } = await render(page(true));
  expect(ref.current!.getState().loading).toBe(true);
  await rerender(page(false));
  await act(() => resume(null));
  expect(query).not.toHaveBeenCalled();
  expect(ref.current!.getState().loading).toBe(false);
  await rerender(page(true));
  const old = ref.current!;
  expect(old.getState().totalList).toEqual(['新']);
  await unmount();
  old.clear();
  old.resetTotalData(['迟到']);
  expect(changed.mock.calls).toEqual([[['新']]]);
  expect(old.getState().totalList).toEqual(['新']);
});

test('按名称清缓存不影响其他列表，卸载后迟到的读错误不转给新页面', async () => {
  const { store } = createStorage();
  const query = vi.fn(() => ['已缓存']);
  const error = vi.fn();
  const page = (name: string) => (
    <ZPaging
      {...props}
      cacheMode="restore"
      cacheKey={name}
      query={query}
      storage={store}
      onCacheError={error}
    />
  );
  const { rerender, unmount } = await render(page('orders'));
  await rerender(page('notes'));
  await clearPagingCache('orders', store);
  await rerender(page('orders'));
  await rerender(page('notes'));
  expect(query).toHaveBeenCalledTimes(3);
  expect(screen.getByText('已缓存')).toBeTruthy();
  let fail!: (reason: Error) => void;
  vi.spyOn(store, 'getItem').mockImplementationOnce(
    () =>
      new Promise<null>((_, reject) => {
        fail = reject;
      }),
  );
  await rerender(page('old'));
  await unmount();
  fail(new Error('读超时'));
  await render(page('notes'));
  expect(error).not.toHaveBeenCalled();
  expect(query).toHaveBeenCalledTimes(3);
});
