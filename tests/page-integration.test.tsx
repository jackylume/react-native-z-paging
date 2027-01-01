import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useState, type Ref } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, ZPagingProvider, type PageParams, type ZPagingRef } from '../src';
import { PageRows, type PageRowsHandle } from '../src/components/PageRows';
import { list, pending, row, scroll, scrollData } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
});

test('限高弹窗只在打开时首查，关闭后迟到的结果不能写入重开的弹窗或底层列表', async () => {
  const first = pending<string[]>();
  const second = pending<string[]>();
  const query = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const changed = vi.fn();
  const background = vi.fn(() => ['底层']);
  function Screen() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <ZPaging query={background} renderItem={row} />
        <Pressable onPress={() => setOpen(true)}>
          <Text>打开</Text>
        </Pressable>
        {open && (
          <Modal transparent visible onRequestClose={() => setOpen(false)}>
            <View testID="sheet" style={{ maxHeight: 320 }}>
              <Pressable onPress={() => setOpen(false)}>
                <Text>关闭</Text>
              </Pressable>
              <ZPaging<string> query={query} renderItem={row} onListChange={changed} />
            </View>
          </Modal>
        )}
      </>
    );
  }
  await render(<Screen />);
  expect(query).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('打开'));
  expect(list('sheet').props.style.maxHeight).toBe(320);
  expect(query).toHaveBeenCalledOnce();
  await fireEvent.press(screen.getByText('关闭'));
  expect(screen.queryByTestId('sheet')).toBeNull();
  await fireEvent.press(screen.getByText('打开'));
  expect(query).toHaveBeenCalledTimes(2);
  await act(() => first.resolve(['旧弹窗']));
  expect(changed).not.toHaveBeenCalled();
  await act(() => second.resolve(['新弹窗']));
  expect(screen.getByText('新弹窗')).toBeTruthy();
  expect(changed.mock.calls).toEqual([[['新弹窗']]]);
  await fireEvent.press(screen.getByText('关闭'));
  expect(screen.getByText('底层')).toBeTruthy();
  expect(background).toHaveBeenCalledOnce();
});

test('整页 ScrollView 通过 RefreshControl 重载，同一末端去重，短追加形成新末端后可继续加载', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const outer = createRef<React.ComponentRef<typeof ScrollView>>();
  const refresh = pending<string[]>();
  const query = vi.fn(({ from, pageNo }: PageParams<string>) =>
    from === 'reload' ? refresh.promise : ['第' + pageNo + '页'],
  );
  const bottom = vi.fn();
  function Page() {
    const [busy, setBusy] = useState(false);
    return (
      <ScrollView
        ref={outer}
        testID="page"
        onScroll={(event) => ref.current?.onPageScroll(event)}
        refreshControl={
          <RefreshControl
            testID="refresh"
            refreshing={busy}
            onRefresh={() => {
              setBusy(true);
              void ref.current!.reload().finally(() => setBusy(false));
            }}
          />
        }
      >
        <Text>封面</Text>
        <ZPaging
          usePageScroll
          pageScrollRef={outer}
          ref={ref}
          renderItem={row}
          query={query}
          pageSize={1}
          onReachBottom={bottom}
        />
      </ScrollView>
    );
  }
  await render(<Page />);
  await scroll(730, 1200, 'page');
  await scroll(800, 1200, 'page');
  expect(bottom).toHaveBeenCalledOnce();
  expect(screen.getByText('第2页')).toBeTruthy();
  await scroll(830, 1230, 'page');
  expect(screen.getByText('第3页')).toBeTruthy();
  await scroll(0, 1260, 'page');
  await fireEvent(list('refresh'), 'refresh');
  expect(list('refresh').props.refreshing).toBe(true);
  await act(() => refresh.resolve(['更新']));
  expect(list('refresh').props.refreshing).toBe(false);
  expect(screen.queryByText('第2页')).toBeNull();
  await scroll(800, 1200, 'page');
  expect(query.mock.calls.map(([p]) => [p.from, p.pageNo, p.lastItem])).toEqual([
    ['initial', 1, null],
    ['load-more', 2, '第1页'],
    ['load-more', 3, '第2页'],
    ['reload', 1, '第3页'],
    ['load-more', 2, '更新'],
  ]);
});

test('外层向当前子页分发刷新和触底，换页卸载旧实例，切回重新从第一页查询', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const late = pending<string[]>();
  const query = vi.fn((key: string, { from, pageNo }: PageParams<string>) =>
    key === '甲' && from === 'load-more' ? late.promise : [key + pageNo],
  );
  const offsets = vi.fn();
  function Child({ id }: { id: string }) {
    return (
      <View>
        <ZPaging
          ref={ref}
          usePageScroll
          testID="child"
          pageSize={1}
          renderItem={row}
          query={(p) => query(id, p)}
          onScrollTopChange={(y) => offsets(id, y)}
        />
      </View>
    );
  }
  function Parent() {
    const [id, setId] = useState('甲');
    return (
      <ScrollView
        testID="page"
        onScroll={(e) => ref.current?.onPageScroll(e)}
        refreshControl={
          <RefreshControl
            testID="refresh"
            refreshing={false}
            onRefresh={() => {
              void ref.current?.reload();
            }}
          />
        }
      >
        <Pressable onPress={() => setId(id === '甲' ? '乙' : '甲')}>
          <Text>换页</Text>
        </Pressable>
        <Child key={id} id={id} />
        <Pressable onPress={() => ref.current?.pageReachBottom()}>
          <Text>触底</Text>
        </Pressable>
      </ScrollView>
    );
  }
  const { unmount } = await render(<Parent />);
  const first = ref.current;
  await scroll(64, 1200, 'page');
  await fireEvent.press(screen.getByText('触底'));
  await fireEvent.press(screen.getByText('换页'));
  expect(ref.current).not.toBe(first);
  await scroll(85, 1200, 'page');
  await fireEvent(list('refresh'), 'refresh');
  await fireEvent.press(screen.getByText('触底'));
  await act(() => late.resolve(['过时']));
  expect(ref.current!.getState().totalList).toEqual(['乙1', '乙2']);
  await fireEvent.press(screen.getByText('换页'));
  await scroll(26, 1200, 'page');
  expect(ref.current!.getState().totalList).toEqual(['甲1']);
  expect(offsets.mock.calls).toEqual([
    ['甲', 64],
    ['乙', 85],
    ['甲', 26],
  ]);
  expect(query.mock.calls.map(([key, p]) => [key, p.from, p.pageNo])).toEqual([
    ['甲', 'initial', 1],
    ['甲', 'load-more', 2],
    ['乙', 'initial', 1],
    ['乙', 'reload', 1],
    ['乙', 'load-more', 2],
    ['甲', 'initial', 1],
  ]);
  await unmount();
  expect(ref.current).toBeNull();
});

test('pageReachBottom 忽略禁用、在途、失败和末页，重试仍取失败的那页', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const more = pending<string[]>();
  const query = vi
    .fn()
    .mockResolvedValueOnce(['a', 'b'])
    .mockReturnValueOnce(more.promise)
    .mockResolvedValueOnce(['c']);
  const page = (enabled: boolean) => (
    <ZPaging<string>
      ref={ref}
      query={query}
      renderItem={row}
      usePageScroll
      loadMoreEnabled={enabled}
      pageSize={2}
    />
  );
  const { rerender } = await render(page(false));
  const bottom = () => act(() => ref.current!.pageReachBottom());
  await bottom();
  expect(query).toHaveBeenCalledOnce();
  await rerender(page(true));
  await act(() => {
    ref.current!.onPageScroll(scrollData(800) as Parameters<ZPagingRef<string>['onPageScroll']>[0]);
    ref.current!.pageReachBottom();
  });
  await bottom();
  await act(() => more.reject(new Error('断网')));
  await bottom();
  expect(query).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByText('加载失败，点击重试'));
  await bottom();
  expect(query.mock.calls.map(([p]) => p.pageNo)).toEqual([1, 2, 2]);
  expect(ref.current!.getState()).toMatchObject({ noMore: true, totalList: ['a', 'b', 'c'] });
});

test('整页双列定位按行扣除安全区与导航栏，尺寸改变后使用新的测量值', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const scrollTo = vi.fn();
  const pageScrollRef = {
    current: { scrollTo } as unknown as React.ComponentRef<typeof ScrollView>,
  };
  const sizes = vi.fn();
  const data = ['a', 'b', 'c', 'd'];
  function Page({ safe, nav }: { safe: number; nav: number }) {
    return (
      <ZPaging
        ref={ref}
        testID="list"
        usePageScroll
        localData={data}
        onContentHeightChanged={sizes}
        pageScrollRef={pageScrollRef}
        numColumns={2}
        keyExtractor={(s) => s}
        ItemSeparatorComponent={() => <Text>分隔</Text>}
        renderTop={() => (
          <View style={{ paddingTop: safe }}>
            <Text>导航</Text>
          </View>
        )}
        ListHeaderComponent={<Text>说明</Text>}
        renderItem={(info) => (
          <Pressable onPress={() => ref.current?.scrollIntoViewById(info.item, safe + nav)}>
            {row(info)}
          </Pressable>
        )}
      />
    );
  }
  const { rerender } = await render(<Page safe={20} nav={44} />);
  expect(screen.getAllByText('分隔')).toHaveLength(1);
  await fireEvent.layout(list(), { width: 360, height: 240, y: 144 });
  await fireEvent.layout(screen.getByText('d').parent!.parent!, { y: 120 });
  await fireEvent.press(screen.getByText('d'));
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 200, animated: false });
  await rerender(<Page safe={44} nav={60} />);
  await fireEvent.layout(list(), { width: 360, height: 320, y: 182 });
  await fireEvent.layout(screen.getByText('c').parent!.parent!, { y: 151 });
  await fireEvent.press(screen.getByText('c'));
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 229, animated: false });
  ref.current!.scrollToTop();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: true });
  expect(sizes.mock.calls).toEqual([[240], [320]]);
});

test('业务封装透传 ref 与分页回调，拒绝错误键，失败后重试并重载', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn();
  function Orders({ ref }: { ref: Ref<ZPagingRef<string>> }) {
    return (
      <ZPagingProvider value={{ pageSize: 1, locale: 'en' }}>
        <ZPaging<string>
          ref={ref}
          dataKey="待付款"
          onQuery={query}
          renderItem={row}
          renderHeader={({ total }) => <Text>订单 {total}</Text>}
        />
      </ZPagingProvider>
    );
  }
  const { unmount } = await render(<Orders ref={ref} />);
  await act(async () => {
    await ref.current!.completeByKey(['其他'], '已完成');
  });
  expect(ref.current!.getState()).toMatchObject({ totalList: [], loading: true });
  await act(async () => {
    await ref.current!.completeByKey(['A'], '待付款');
  });
  await fireEvent.press(screen.getByText('Load more'));
  await act(async () => {
    await expect(ref.current!.completeByError('稍后再试')).rejects.toThrow('稍后再试');
  });
  await fireEvent.press(screen.getByText('稍后再试'));
  await act(async () => {
    await ref.current!.completeByTotal(['B'], 2);
  });
  expect(screen.getByText('订单 2')).toBeTruthy();
  await act(() => {
    void ref.current!.reload();
  });
  await act(async () => {
    await ref.current!.completeByNoMore(['C'], true);
  });
  expect(ref.current!.getState().totalList).toEqual(['C']);
  expect(query.mock.calls.map(([page, size, , from]) => [page, size, from])).toEqual([
    [1, 1, 'initial'],
    [2, 1, 'load-more'],
    [2, 1, 'load-more'],
    [1, 1, 'reload'],
  ]);
  await unmount();
  expect(ref.current).toBeNull();
});

test('整页行在测量前以列表起点定位，同一行复用高亮和分隔符接口不会改变定位', async () => {
  const ref = createRef<PageRowsHandle>();
  await render(
    <PageRows
      ref={ref}
      testID="list"
      items={['第一行', '第二行']}
      header={null}
      empty={null}
      footer={null}
      renderItem={({ item, separators }) => (
        <Pressable
          onPressIn={separators.highlight}
          onPressOut={separators.unhighlight}
          onPress={() => separators.updateProps('trailing', { active: true })}
        >
          <Text>{item}</Text>
        </Pressable>
      )}
    />,
  );
  await fireEvent.layout(list(), { width: 360, height: 240, y: 75 });
  expect(ref.current!.start()).toBe(75);
  expect(ref.current!.top(1)).toBe(75);
  const item = screen.getByText('第二行');
  await fireEvent.layout(item.parent!.parent!, { y: 85 });
  await fireEvent(item, 'pressIn');
  await fireEvent.press(item);
  await fireEvent(item, 'pressOut');
  expect(ref.current!.top(1)).toBe(160);
});
