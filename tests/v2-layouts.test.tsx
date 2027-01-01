import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import {
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  Text,
  Vibration,
  View,
  type ScrollView,
  type KeyboardEvent,
} from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, ZPagingProvider, type ZPagingRef } from '../src';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const props = {
  pageSize: 2,
  testID: 'list',
  renderItem: ({ item }: { item: string }) => <Text>{item}</Text>,
};
const list = () => screen.getByTestId('list');
const touch = (x: number, y: number) => ({ nativeEvent: { pageX: x, pageY: y, touches: [{}] } });
const scrollData = (y: number, height = 1200) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 340, height },
    layoutMeasurement: { width: 340, height: 400 },
  },
});
const measure = (height: number) => fireEvent(list(), 'contentSizeChange', 340, height);

test('首屏不足时每次测量最多补一页，撑满后停止，短列表可隐藏尾部', async () => {
  const query = vi.fn(({ pageNo }: { pageNo: number }) => [pageNo + 'a', pageNo + 'b']);
  const { rerender } = await render(<ZPaging {...props} query={query} insideMore />);
  await fireEvent.layout(list(), { width: 340, height: 400 });
  await measure(150);
  expect(query).toHaveBeenCalledTimes(2);
  await measure(320);
  expect(query).toHaveBeenCalledTimes(3);
  await measure(480);
  expect(query).toHaveBeenCalledTimes(3);
  await rerender(<ZPaging {...props} localData={['a']} hideNoMoreInside />);
  await fireEvent.layout(list(), { width: 340, height: 400 });
  await measure(180);
  expect(screen.queryByText('没有更多了')).toBeNull();
});
test('禁用触底加载仍可自定义按钮，显式禁用不满屏加载', async () => {
  const query = vi.fn().mockResolvedValueOnce(['a', 'b']).mockResolvedValueOnce(['c']);
  const onReachBottom = vi.fn();
  const { rerender } = await render(
    <ZPaging
      {...props}
      query={query}
      autoLoadMore={false}
      onReachBottom={onReachBottom}
      renderLoadMore={({ loadMore }) => (
        <Pressable onPress={loadMore}>
          <Text>查看更多</Text>
        </Pressable>
      )}
    />,
  );
  await fireEvent(list(), 'endReached');
  expect(query).toHaveBeenCalledTimes(1);
  expect(onReachBottom).toHaveBeenCalledOnce();
  await fireEvent.press(screen.getByText('查看更多'));
  expect(screen.getByText('c')).toBeTruthy();
  await rerender(<ZPaging {...props} query={query} hideNoMoreByLimit={5} />);
  expect(screen.queryByText('没有更多了')).toBeNull();
  await rerender(<ZPaging {...props} insideMore={false} localData={['a', 'b', 'c']} />);
  await fireEvent.layout(list(), { width: 340, height: 400 });
  await measure(170);
  await fireEvent(list(), 'endReached');
  expect(screen.queryByText('c')).toBeNull();
});
test('自动布局、左右插槽、纯刷新与手动结束', async () => {
  const query = vi.fn(() => ['数据']);
  const ref = createRef<ZPagingRef<string>>();
  const onRefresh = vi.fn(),
    onRefreshEnd = vi.fn();
  const { rerender } = await render(
    <ZPaging
      {...props}
      layoutOnly
      query={query}
      renderTop={() => <Text>顶部</Text>}
      renderBottom={() => <Text>底部</Text>}
      renderLeft={() => <Text>左列</Text>}
      renderRight={() => <Text>右列</Text>}
    >
      <Text>正文</Text>
    </ZPaging>,
  );
  for (const title of ['顶部', '底部', '左列', '右列', '正文'])
    expect(screen.getByText(title)).toBeTruthy();
  expect(query).not.toHaveBeenCalled();
  await rerender(
    <ZPaging {...props} ref={ref} refresherOnly onRefresh={onRefresh} onRefreshEnd={onRefreshEnd}>
      <Text>只刷新内容</Text>
    </ZPaging>,
  );
  expect(screen.getByText('只刷新内容')).toBeTruthy();
  await fireEvent(list(), 'refresh');
  expect(onRefresh).toHaveBeenCalledOnce();
  expect(ref.current!.getState().refreshing).toBe(true);
  await act(() => ref.current!.endRefresh());
  expect(onRefreshEnd).toHaveBeenCalledWith(true);
  expect(ref.current!.getState().refreshing).toBe(false);
  expect(screen.queryByText('暂无数据')).toBeNull();
});
test('外层 ScrollView 转发滚动，定位到列表索引、节点及 ID', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const scrollTo = vi.fn(),
    scrollToEnd = vi.fn();
  const pageScrollRef = {
    current: { scrollTo, scrollToEnd } as unknown as React.ComponentRef<typeof ScrollView>,
  };
  const onReachBottom = vi.fn(),
    onReachTop = vi.fn();
  await render(
    <ZPaging
      {...props}
      usePageScroll
      pageScrollRef={pageScrollRef}
      ref={ref}
      localData={['a', 'b', 'c']}
      keyExtractor={(i) => i}
      onReachBottom={onReachBottom}
      onReachTop={onReachTop}
    />,
  );
  await fireEvent.layout(list(), { y: 60, height: 250 });
  await fireEvent.layout(screen.getByText('b').parent!, { y: 85, height: 64 });
  await act(() =>
    ref.current!.onPageScroll(scrollData(800) as Parameters<ZPagingRef<string>['onPageScroll']>[0]),
  );
  expect(screen.getByText('c')).toBeTruthy();
  expect(onReachBottom).toHaveBeenCalledOnce();
  expect(ref.current!.scrollIntoViewById('b', 10)).toBe(true);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 135, animated: false });
  expect(ref.current!.scrollIntoViewById('none')).toBe(false);
  ref.current!.scrollIntoViewByNodeTop(130, 10);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 920, animated: false });
  await act(() => ref.current!.updatePageScrollTop(0));
  expect(onReachTop).toHaveBeenCalledOnce();
  ref.current!.scrollToBottom(false);
  expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
});
test('中英文和繁体随 Provider 更新，切换主题保留数据，空态可重载与拦截', async () => {
  const query = vi.fn(() => []);
  const click = vi.fn(),
    retry = vi.fn(() => false);
  const content = (locale: 'en' | 'zh-Hant') => (
    <ZPagingProvider value={{ locale, theme: locale === 'en' ? 'dark' : 'light' }}>
      <ZPaging
        {...props}
        query={query}
        showEmptyReload
        onEmptyPress={click}
        onEmptyReload={retry}
      />
    </ZPagingProvider>
  );
  const { rerender } = await render(content('en'));
  await fireEvent.press(screen.getByText('No results'));
  await fireEvent.press(screen.getByText('Reload'));
  expect(click).toHaveBeenCalledOnce();
  expect(retry).toHaveBeenCalledOnce();
  await rerender(content('zh-Hant'));
  expect(screen.getByText('暫無資料')).toBeTruthy();
  expect(query).toHaveBeenCalledTimes(1);
});
test('滚动方向、触摸、返回顶部点击拦截和行点击', async () => {
  const dir = vi.fn(),
    touchDir = vi.fn(),
    press = vi.fn(),
    top = vi.fn(() => false);
  const scrollToOffset = vi
    .spyOn(FlatList.prototype, 'scrollToOffset')
    .mockImplementation(() => {});
  await render(
    <ZPaging
      {...props}
      localData={['a']}
      onScrollDirectionChange={dir}
      onTouchDirectionChange={touchDir}
      onItemPress={press}
      onBackToTopPress={top}
      showBackToTop
      renderBackToTop={({ scrollToTop }) => (
        <Pressable onPress={scrollToTop}>
          <Text>回到开头</Text>
        </Pressable>
      )}
    />,
  );
  await fireEvent.press(screen.getByText('a'));
  expect(press).toHaveBeenCalledWith('a', 0);
  await fireEvent(list(), 'touchStart', touch(10, 300));
  await fireEvent(list(), 'touchMove', touch(10, 210));
  expect(touchDir).toHaveBeenCalledWith('up');
  for (const y of [440, 550, 505]) await fireEvent.scroll(list(), scrollData(y));
  expect(dir.mock.calls).toEqual([['down'], ['up']]);
  await fireEvent.press(screen.getByText('回到开头'));
  expect(top).toHaveBeenCalledOnce();
  expect(scrollToOffset).not.toHaveBeenCalled();
});
test('动态瀑布流自动测高后调整最短列，支持重新测量和虚拟列表编辑', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const changed = vi.fn();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      localData={['a', 'b', 'c', 'd']}
      pageSize={4}
      masonry
      estimatedItemHeight={100}
      onVirtualListChange={changed}
    />,
  );
  await fireEvent.layout(screen.getByText('a').parent!, { height: 250 });
  ref.current!.scrollToIndex({ index: 3 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 200 }));
  expect(changed).toHaveBeenCalled();
  await act(() => {
    ref.current!.didUpdateVirtualListCell(0);
  });
  ref.current!.scrollToIndex({ index: 3 });
  expect(offset).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 }));
  await act(() => {
    ref.current!.doInsertVirtualListItem('新增', 1);
    ref.current!.didDeleteVirtualListCell(0);
    ref.current!.updateVirtualListRender();
  });
  expect(ref.current!.getState().totalList).toEqual(['新增', 'b', 'c', 'd']);
});
test('聊天批量插入保留历史偏移，键盘弹起自动定位，卸载清理监听', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const show = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
  const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
  const handlers = new Map<string, (event: KeyboardEvent) => void>();
  const remove = vi.fn();
  vi.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    handlers.set(name, callback);
    return { remove };
  });
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const onKeyboardHeightChange = vi.fn();
  const { unmount } = await render(
    <ZPaging
      {...props}
      ref={ref}
      chatMode
      localData={['a', 'b', 'c']}
      autoToBottomWhenChat
      onKeyboardHeightChange={onKeyboardHeightChange}
      renderChatNoMore={() => <Text>最早</Text>}
    />,
  );
  await act(() => ref.current!.addChatRecordData(['e', 'd'], false));
  expect(offset).not.toHaveBeenCalled();
  await act(async () => {
    await ref.current!.doChatRecordLoadMore();
  });
  expect(screen.getByText('最早')).toBeTruthy();
  expect(ref.current!.getState().totalList).toEqual(['e', 'd', 'a', 'b', 'c']);
  const event = { endCoordinates: { height: 300, screenY: 400 } } as KeyboardEvent;
  await act(() => handlers.get(show)!(event));
  expect(offset).toHaveBeenCalledWith({ offset: 0, animated: false });
  await act(() => handlers.get(hide)!(event));
  expect(onKeyboardHeightChange.mock.calls).toEqual([[300], [0]]);
  await unmount();
  expect(remove).toHaveBeenCalled();
});
test('自定义下拉阈值、振动、成功停留和手动关闭二楼', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const vibration = vi.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  const status = vi.fn(),
    floor = vi.fn(),
    dragged = vi.fn();
  const query = vi.fn(() => ['记录']);
  await render(
    <ZPaging
      {...props}
      ref={ref}
      query={query}
      refreshThreshold={40}
      secondFloorThreshold={100}
      refreshPullRate={0.5}
      refreshVibrate
      refreshCompleteDelay={500}
      refreshDuration={0}
      secondFloorDuration={0}
      onRefreshStatusChange={status}
      onSecondFloorChange={floor}
      onRefreshTouchMove={dragged}
      renderRefreshComplete={() => <Text>已完成</Text>}
      renderSecondFloor={() => (
        <View>
          <Text>二楼</Text>
        </View>
      )}
    />,
  );
  async function drag(distance: number) {
    if (Platform.OS === 'android') {
      await fireEvent(list(), 'scrollBeginDrag', scrollData(240));
      await fireEvent.scroll(list(), scrollData(240 - distance));
      await fireEvent(list(), 'scrollEndDrag', {
        nativeEvent: { ...scrollData(240 - distance).nativeEvent, velocity: { x: 0, y: 0 } },
      });
    } else {
      await fireEvent(screen.root!, 'startShouldSetResponderCapture', touch(0, 0));
      await fireEvent(screen.root!, 'responderGrant', touch(0, 10));
      await fireEvent(screen.root!, 'responderMove', touch(0, distance));
      await fireEvent(screen.root!, 'responderRelease');
    }
  }
  vi.useFakeTimers();
  await drag(100);
  expect(query).toHaveBeenCalledTimes(2);
  expect(vibration).toHaveBeenCalledTimes(1);
  expect(screen.getByText('已完成')).toBeTruthy();
  expect(dragged).toHaveBeenCalledWith(50);
  expect(status).toHaveBeenCalledWith('complete');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(510);
  });
  expect(screen.queryByText('已完成')).toBeNull();
  await drag(230);
  expect(screen.getByText('二楼')).toBeTruthy();
  await act(() => ref.current!.closeF2());
  expect(floor.mock.calls).toEqual([[true], [false]]);
  expect(screen.queryByText('二楼')).toBeNull();
});

test('关闭回弹动画时，同步完成的本地刷新复位，不把刷新头留在屏幕上', async () => {
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const end = vi.fn(),
    restore = vi.fn();
  await render(
    <ZPaging
      {...props}
      localData={['甲', '乙']}
      refreshThreshold={64}
      refreshDuration={0}
      onRefreshEnd={end}
      onRestore={restore}
    />,
  );
  if (Platform.OS === 'android') {
    await fireEvent(list(), 'scrollBeginDrag', scrollData(180));
    await fireEvent.scroll(list(), scrollData(40));
    await fireEvent(list(), 'scrollEndDrag', {
      nativeEvent: { ...scrollData(40).nativeEvent, velocity: { x: 0, y: 0 } },
    });
    expect(offset).toHaveBeenLastCalledWith({ offset: 180, animated: false });
  } else {
    await fireEvent(screen.root!, 'startShouldSetResponderCapture', touch(0, 0));
    await fireEvent(screen.root!, 'responderGrant', touch(0, 10));
    await fireEvent(screen.root!, 'responderMove', touch(0, 140));
    await fireEvent(screen.root!, 'responderRelease');
  }
  expect(end).toHaveBeenCalledWith(true);
  expect(restore).toHaveBeenCalledOnce();
});
