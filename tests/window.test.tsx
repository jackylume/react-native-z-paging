import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, ZPagingTabs, type PageParams, type ZPagingRef } from '../src';
import { advance, list, pending, row, scroll } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('单列动态高度与吸顶共存，外部可见项在跨窗口、行变高和返回时跟随实际测量', async () => {
  vi.useFakeTimers();
  const values = Array.from({ length: 300 }, (_, i) => '行' + i);
  const sizes = vi.fn();
  function Window() {
    const [visible, setVisible] = useState<string[]>([]);
    return (
      <>
        <Text testID="mirror">{visible.join(',')}</Text>
        <ZPaging
          testID="list"
          pageSize={300}
          localData={values}
          renderItem={row}
          keyExtractor={(s) => s}
          initialNumToRender={8}
          windowSize={3}
          ListHeaderComponent={<Text>筛选条件</Text>}
          stickyHeaderIndices={[0]}
          onVirtualListChange={setVisible}
          onContentHeightChanged={sizes}
          maxToRenderPerBatch={20}
          updateCellsBatchingPeriod={10}
        />
      </>
    );
  }
  await render(<Window />);
  const header = screen.getByText('筛选条件');
  async function measure(start: number, count: number, extra = 0) {
    for (let i = start; i < start + count; i++) {
      await fireEvent.layout(screen.getByText(values[i]).parent!, {
        x: 0,
        y: i * 50 + 44 + (i > 50 ? extra : 0),
        width: 360,
        height: 50 + (i === 50 ? extra : 0),
      });
    }
  }
  const mirror = () => list('mirror').props.children;
  await fireEvent.layout(list(), { height: 400, width: 360 });
  await fireEvent(list(), 'contentSizeChange', 360, 15044);
  await measure(0, 8);
  expect(screen.queryByText('行53')).toBeNull();
  await scroll(2500, 15044);
  await advance(200);
  await measure(49, 11);
  await scroll(2544, 15044);
  expect(mirror()).toBe(values.slice(50, 58).join(','));
  await measure(50, 10, 100);
  await fireEvent(list(), 'contentSizeChange', 360, 15144);
  await scroll(2545, 15144);
  expect(mirror()).toBe(values.slice(50, 57).join(','));
  expect(list().props.stickyHeaderIndices).toEqual([0]);
  expect(screen.getByText('筛选条件')).toBe(header);
  await scroll(0, 15144);
  await advance(200);
  expect(screen.queryByText('行53')).toBeNull();
  expect(mirror()).toBe(values.slice(0, 8).join(','));
  expect(sizes.mock.calls).toEqual([[15044], [15144]]);
  expect(screen.getByText('筛选条件')).toBe(header);
});

test('单列表的吸顶筛选栏在下拉和切换筛选重载时不卸载、不强制回顶', async () => {
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const ref = createRef<ZPagingRef<string>>();
  const onScrollTopChange = vi.fn();
  let category = '全部';
  const query = vi.fn(({ from }: PageParams<string>) => [category + from]);
  await render(
    <ZPaging
      ref={ref}
      testID="list"
      query={query}
      renderItem={row}
      stickyHeaderIndices={[0]}
      autoCleanListWhenReload={false}
      autoScrollToTopWhenReload={false}
      onScrollTopChange={onScrollTopChange}
      ListHeaderComponent={
        <Pressable
          onPress={() => {
            category = '书籍';
            void ref.current!.reload();
          }}
        >
          <Text>筛选</Text>
        </Pressable>
      }
    />,
  );
  const control = screen.getByText('筛选');
  await fireEvent(list(), 'refresh');
  expect(screen.getByText('全部user-pull-down')).toBeTruthy();
  await scroll(380);
  await fireEvent.press(control);
  expect(screen.getByText('书籍reload')).toBeTruthy();
  expect(screen.getByText('筛选')).toBe(control);
  expect(list().props.stickyHeaderIndices).toEqual([0]);
  expect(offset).not.toHaveBeenCalled();
  expect(onScrollTopChange.mock.calls).toEqual([[380]]);
  expect(query).toHaveBeenCalledTimes(3);
});

test('多 Tab 只刷新当前页，非活动列表不能自动追加，切回仍保留原页码和深层偏移', async () => {
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const refresh = pending<string[]>();
  const query = vi.fn((key: string, { from, pageNo }: PageParams<string>) =>
    from === 'user-pull-down' ? refresh.promise : [key + pageNo],
  );
  const refs = [createRef<ZPagingRef<string>>(), createRef<ZPagingRef<string>>()];
  const tabs = ['热门', '附近'].map((key, i) => ({
    key,
    title: key,
    render: () => (
      <ZPaging
        ref={refs[i]}
        testID={key}
        query={(p) => query(key, p)}
        pageSize={1}
        renderItem={row}
      />
    ),
  }));
  await render(<ZPagingTabs tabs={tabs} renderHeader={() => <Text>共享头部</Text>} />);
  expect(refs[1].current).toBeNull();
  await fireEvent.layout(screen.root!, { width: 360, height: 620 });
  await fireEvent.layout(screen.getByText('共享头部').parent!, { height: 100 });
  await scroll(260, 1200, '热门');
  await fireEvent(list('热门'), 'endReached');
  await fireEvent.press(screen.getByText('附近'));
  expect(offset).toHaveBeenLastCalledWith({ offset: 100, animated: false });
  await act(() => refs[0].current!.pageReachBottom());
  await scroll(0, 1200, '附近');
  await fireEvent(list('附近'), 'refresh');
  expect(refs[1].current!.getState().refreshing).toBe(true);
  expect(refs[0].current!.getState()).toMatchObject({ refreshing: false, pageNo: 2 });
  await act(() => refresh.resolve(['更新']));
  expect(refs[1].current!.getState().refreshing).toBe(false);
  expect(screen.getByText('更新')).toBeTruthy();
  await scroll(240, 1200, '附近');
  offset.mockClear();
  await fireEvent.press(screen.getByText('热门'));
  expect(offset).not.toHaveBeenCalled();
  expect(screen.getByText('热门2')).toBeTruthy();
  await fireEvent(list('热门'), 'endReached');
  expect(query.mock.calls.map(([key, p]) => [key, p.from, p.pageNo])).toEqual([
    ['热门', 'initial', 1],
    ['热门', 'load-more', 2],
    ['附近', 'initial', 1],
    ['附近', 'user-pull-down', 1],
    ['热门', 'load-more', 3],
  ]);
});

test('联动头部收起后动态缩短或增高，Tab 栏仍停在顶端，短滑和多指不切换', async () => {
  const tabs = ['甲', '乙'].map((key) => ({
    key,
    title: key,
    render: () => <ZPaging testID={key} query={() => [key + '内容']} renderItem={row} />,
  }));
  await render(<ZPagingTabs tabs={tabs} renderHeader={() => <Text>封面</Text>} />);
  const header = screen.getByText('封面').parent!;
  const translation = () => StyleSheet.flatten(header.parent!.props.style).transform[0].translateY;
  await fireEvent.layout(header, { height: 160 });
  await scroll(230, 1200, '甲');
  expect(translation()).toBe(-160);
  await fireEvent.layout(header, { height: 84 });
  expect(translation()).toBe(-84);
  await fireEvent.layout(header, { height: 180 });
  expect(translation()).toBe(-180);
  const touch = (pageX: number, pageY: number, count = 1) => ({
    nativeEvent: { pageX, pageY, touches: Array(count).fill({}) },
  });
  const root = screen.root!;
  await fireEvent(root, 'startShouldSetResponderCapture', touch(200, 40));
  expect(await fireEvent(root, 'moveShouldSetResponderCapture', touch(40, 45, 2))).toBe(false);
  expect(await fireEvent(root, 'moveShouldSetResponderCapture', touch(40, 190))).toBe(false);
  expect(await fireEvent(root, 'moveShouldSetResponderCapture', touch(170, 44))).toBe(true);
  await fireEvent(root, 'responderRelease', touch(170, 44));
  expect(screen.getByText('甲内容')).toBeTruthy();
});

test('自定义回顶显示实时进度，拦截后可放行，回到阈值后隐藏', async () => {
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const intercept = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const values = ['a', 'b'];
  function Page() {
    const [progress, set] = useState(0);
    return (
      <ZPaging
        testID="list"
        localData={values}
        renderItem={row}
        showBackToTop
        backToTopThreshold={20}
        backToTopAnimated={false}
        onScrollTopChange={(y) => set(Math.round(y / 8))}
        onBackToTopPress={intercept}
        renderBackToTop={({ scrollToTop }) => (
          <Pressable onPress={scrollToTop}>
            <Text>{progress}%</Text>
          </Pressable>
        )}
      />
    );
  }
  await render(<Page />);
  await scroll(200);
  await fireEvent.press(screen.getByText('25%'));
  expect(offset).not.toHaveBeenCalled();
  await scroll(560);
  expect(screen.queryByText('25%')).toBeNull();
  await fireEvent.press(screen.getByText('70%'));
  expect(offset).toHaveBeenCalledExactlyOnceWith({ offset: 0, animated: false });
  await scroll(20);
  expect(screen.queryByText(/%/)).toBeNull();
});

test('瀑布流容器变宽时丢弃旧宽度的高度，删换卡片后仅用现存键定位', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      ref={ref}
      testID="list"
      localData={['a', 'b', 'c', 'd']}
      keyExtractor={(s) => s}
      masonry
      estimatedItemHeight={80}
      renderItem={row}
      renderHeader={() => <Text>顶部</Text>}
    />,
  );
  await fireEvent.layout(screen.getByText('顶部').parent!, { height: 36 });
  const grid = screen.getByText('a').parent!.parent!;
  await fireEvent.layout(grid, { width: 360 });
  for (const key of ['a', 'b', 'c', 'd'])
    await fireEvent.layout(screen.getByText(key).parent!, { height: 145 });
  ref.current!.scrollToIndex({ index: 2 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 181 }));
  await fireEvent.layout(grid, { width: 540 });
  ref.current!.scrollToIndex({ index: 2 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 116 }));
  await act(() => ref.current!.resetTotalData(['e', 'f', 'g']));
  await fireEvent.layout(screen.getByText('e').parent!, { height: 125 });
  await fireEvent.layout(screen.getByText('f').parent!, { height: 100 });
  expect(ref.current!.scrollIntoViewById('a')).toBe(false);
  expect(ref.current!.scrollIntoViewById('g')).toBe(true);
  expect(offset).toHaveBeenLastCalledWith({ offset: 136, animated: false });
});

test('按 key、id 和后备下标分别定位，越界忽略，顶部插入默认回顶', async () => {
  const ref = createRef<ZPagingRef<{ key?: string; id?: number; title: string }>>();
  const at = vi.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      ref={ref}
      localData={[{ key: 'alpha', id: 9, title: '甲' }, { id: 7, title: '乙' }, { title: '丙' }]}
      renderItem={({ item }) => <Text>{item.title}</Text>}
    />,
  );
  const api = ref.current!;
  api.scrollToX(100);
  expect(offset).not.toHaveBeenCalled();
  api.scrollToIndex({ index: -1 });
  api.scrollToIndex({ index: 3 });
  expect(at).not.toHaveBeenCalled();
  expect(api.scrollIntoViewById('9')).toBe(false);
  for (const id of ['alpha', '7', '2']) expect(api.scrollIntoViewById(id)).toBe(true);
  expect(at.mock.calls.map(([p]) => p.index)).toEqual([0, 1, 2]);
  await act(() => api.addDataFromTop({ key: 'new', title: '新增' }));
  expect(offset).toHaveBeenCalledExactlyOnceWith({ offset: 0, animated: true });
  expect(screen.getByText('新增')).toBeTruthy();
});

test('横向列表按宽度判断不满屏，偏移、回顶和触摸方向按各自轴派发', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const dir = vi.fn(),
    position = vi.fn();
  const query = vi.fn().mockResolvedValueOnce(['甲']).mockResolvedValueOnce(['乙']);
  await render(
    <ZPaging<string>
      testID="list"
      query={query}
      pageSize={1}
      horizontal
      ref={ref}
      renderItem={row}
      insideMore
      onScrollTopChange={position}
      onTouchDirectionChange={dir}
      showBackToTop
      backToTopThreshold={100}
    />,
  );
  const measure = (width: number) =>
    fireEvent.layout(list().queryAll((n) => n.type.endsWith('ScrollContentView'))[0], {
      width,
      height: 180,
    });
  await fireEvent.layout(list(), { width: 360, height: 140 });
  await measure(290);
  expect(screen.getByText('乙')).toBeTruthy();
  await measure(680);
  ref.current!.scrollToY(30);
  expect(offset).not.toHaveBeenCalled();
  // RN 的 Android 横向滚动宿主不在 fireEvent.scroll 的识别范围内。
  await act(() =>
    list().props.onScroll({
      nativeEvent: {
        contentOffset: { x: 110, y: 0 },
        contentSize: { width: 680, height: 180 },
        layoutMeasurement: { width: 360, height: 140 },
      },
    }),
  );
  expect(position).toHaveBeenCalledExactlyOnceWith(110);
  expect(screen.getByText('返回顶部')).toBeTruthy();
  for (const [event, y] of [
    ['touchStart', 20],
    ['touchMove', 20],
    ['touchMove', 40],
    ['touchMove', 60],
    ['touchMove', 10],
  ] as const)
    await fireEvent(list(), event, { nativeEvent: { pageY: y } });
  expect(dir.mock.calls).toEqual([['down'], ['up']]);
  expect(query).toHaveBeenCalledTimes(2);
});

test('原生可见回调组接管可见项事件；无可见行时顶部占位回到零', async () => {
  vi.useFakeTimers();
  const changed = vi.fn(),
    native = vi.fn(),
    top = vi.fn();
  const data = ['甲', '乙', '丙'];
  const layout = (_: unknown, index: number) => ({ index, length: 100, offset: index * 100 });
  const { rerender } = await render(
    <ZPaging
      testID="list"
      key="group"
      localData={data}
      renderItem={row}
      getItemLayout={layout}
      onVirtualListChange={changed}
      viewabilityConfigCallbackPairs={[
        { viewabilityConfig: { itemVisiblePercentThreshold: 50 }, onViewableItemsChanged: native },
      ]}
    />,
  );

  await fireEvent.layout(list(), { height: 120, width: 360 });
  await fireEvent(list(), 'contentSizeChange', 360, 300);
  await advance(100);
  await fireEvent.scroll(list(), {
    nativeEvent: {
      contentOffset: { x: 0, y: 100 },
      contentSize: { height: 300, width: 360 },
      layoutMeasurement: { height: 120, width: 360 },
    },
  });
  await advance(100);
  expect(native).toHaveBeenCalledWith(
    expect.objectContaining({
      viewableItems: [expect.objectContaining({ item: '乙' })],
    }),
  );
  expect(changed).not.toHaveBeenCalled();
  await rerender(
    <ZPaging
      testID="list"
      key="ordinary"
      localData={data}
      renderItem={row}
      getItemLayout={layout}
      onVirtualListChange={changed}
      onVirtualPlaceholderTopHeight={top}
    />,
  );
  await fireEvent(list(), 'viewableItemsChanged', {
    viewableItems: [{ index: 2, item: '丙' }],
    changed: [],
  });
  await fireEvent(list(), 'viewableItemsChanged', { viewableItems: [], changed: [] });
  await fireEvent(list(), 'viewableItemsChanged', { viewableItems: [], changed: [] });
  expect(top.mock.calls).toEqual([[200], [0]]);
  expect(changed).toHaveBeenLastCalledWith([]);
});

test('瀑布流不混入宿主行的可见项；零高度滚动不会清空原窗口，空窗口可复原', async () => {
  const visible = vi.fn(),
    native = vi.fn(),
    top = vi.fn();
  const data = Array.from({ length: 100 }, (_, i) => '卡片' + i);
  await render(
    <ZPaging
      testID="list"
      masonry
      localData={data}
      pageSize={100}
      renderItem={row}
      getItemHeight={() => 100}
      onViewableItemsChanged={native}
      onVirtualListChange={visible}
      onVirtualPlaceholderTopHeight={top}
    />,
  );
  await fireEvent(list(), 'viewableItemsChanged', {
    viewableItems: [{ item: '宿主行', index: 0 }],
    changed: [],
  });
  expect(native).toHaveBeenCalled();
  expect(visible).toHaveBeenCalledOnce();
  await fireEvent.scroll(list(), {
    nativeEvent: {
      contentOffset: { x: 0, y: 3000 },
      contentSize: { width: 360, height: 5000 },
      layoutMeasurement: { width: 0, height: 0 },
    },
  });
  expect(visible).toHaveBeenCalledOnce();
  await scroll(4000, 5000);
  expect(top.mock.calls.at(-1)![0]).toBeGreaterThan(3000);
  await scroll(6000, 8000);
  expect(visible).toHaveBeenLastCalledWith([]);
  expect(top).toHaveBeenLastCalledWith(0);
  await scroll(0, 5000);
  expect(visible.mock.calls.at(-1)![0][0]).toBe('卡片0');
});

test('反向列表从物理顶部计算回顶距离，点击后定位到逻辑末端', async () => {
  const end = vi.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
  await render(
    <ZPaging
      chatMode
      showBackToTop
      backToTopThreshold={100}
      testID="list"
      localData={['新', '旧']}
      renderItem={row}
    />,
  );
  await scroll(750);
  expect(screen.queryByText('返回顶部')).toBeNull();
  await scroll(420);
  await fireEvent.press(screen.getByText('返回顶部'));
  expect(end).toHaveBeenCalledExactlyOnceWith({ animated: true });
});

test('同一帧重置瀑布流测量时，旧尺寸不能在下一微任务覆盖重置结果', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      ref={ref}
      localData={['a', 'b', 'c']}
      renderItem={row}
      masonry
      numColumns={1}
      estimatedItemHeight={80}
    />,
  );
  await act(() => {
    screen.getByText('a').parent!.props.onLayout({ nativeEvent: { layout: { height: 145 } } });
    ref.current!.updateVirtualListRender();
  });
  ref.current!.scrollToIndex({ index: 2 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 160 }));
  await fireEvent.layout(screen.getByText('a').parent!, { height: 120 });
  ref.current!.scrollToIndex({ index: 2 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 200 }));
});

test('瀑布流合并同帧测量，忽略零尺寸和已移除索引，缩短列表后重新测量', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      ref={ref}
      masonry
      numColumns={1}
      estimatedItemHeight={80}
      localData={['甲', '乙', '丙', '丁']}
      renderItem={row}
    />,
  );
  const cell = (label: string) => screen.getByText(label).parent!;
  await act(() => {
    for (const label of ['甲', '乙', '丙', '丁'])
      cell(label).props.onLayout({ nativeEvent: { layout: { height: 100 } } });
  });
  await fireEvent.layout(cell('甲').parent!, { width: 0 });
  await fireEvent.layout(cell('乙'), { height: 0 });
  ref.current!.scrollToIndex({ index: 3 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 300 }));
  await act(() => ref.current!.resetTotalData(['甲', '乙']));
  await act(() => ref.current!.didUpdateVirtualListCell(3));
  await fireEvent.layout(cell('甲'), { height: 120 });
  ref.current!.scrollToIndex({ index: 1 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 120 }));
});
