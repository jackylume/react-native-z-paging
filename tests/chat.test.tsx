import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import {
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  Text,
  type KeyboardEvent,
  type KeyboardMetrics,
  type View,
} from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, type PageParams, type ZPagingRef } from '../src';
import { useChatKeyboard } from '../src/useChatKeyboard';
import { advance, list, pending, row, scroll } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('历史请求期间逐帧更新同一条回复，新消息插入后继续更新原消息，不抢阅读位置', async () => {
  vi.useFakeTimers();
  type Message = { id: string; body: string };
  const ref = createRef<ZPagingRef<Message>>();
  const more = pending<Message[]>();
  const latest = [
    { id: 'a', body: '问题' },
    { id: 'b', body: '上文' },
  ];
  const query = vi.fn(({ pageNo }: PageParams<Message>) => (pageNo === 1 ? latest : more.promise));
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const end = vi.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
  await render(
    <ZPaging
      chatMode
      testID="list"
      ref={ref}
      pageSize={2}
      query={query}
      keyExtractor={(m) => m.id}
      renderItem={({ item }) => <Text testID={item.id}>{item.body}</Text>}
    />,
  );
  await scroll(260);
  await act(() => {
    void ref.current!.doChatRecordLoadMore();
    ref.current!.addChatRecordData({ id: 'answer', body: '…' }, false);
  });
  const bubble = list('answer');
  const frames = ['早', '早上好', '早上好\n今天有雨。'];
  frames.forEach((body, i) =>
    setTimeout(
      () => {
        const index = ref.current!.getState().totalList.findIndex((m) => m.id === 'answer');
        ref.current!.updateItem(index, { id: 'answer', body });
      },
      (i + 1) * 60,
    ),
  );
  await advance(60);
  expect(list('answer').props.children).toBe('早');
  await act(() => ref.current!.addChatRecordData({ id: 'push', body: '实时消息' }, false));
  await advance(60);
  expect(list('answer').props.children).toBe('早上好');
  await act(() => more.resolve([{ id: 'c', body: '更早' }]));
  await advance(60);
  expect(list('answer')).toBe(bubble);
  expect(screen.getByText(frames[2])).toBeTruthy();
  expect(list('push').props.children).toBe('实时消息');
  expect(ref.current!.getState().totalList.map((m) => m.id)).toEqual([
    'push',
    'answer',
    'a',
    'b',
    'c',
  ]);
  expect(query.mock.calls[1][0].lastItem).toEqual(latest[1]);
  expect(offset).not.toHaveBeenCalled();
  expect(end).not.toHaveBeenCalled();
});

test('千条反向聊天跨窗口定位，历史和新消息并发后仍按稳定键找到同一条，再返回最新', async () => {
  vi.useFakeTimers();
  const ref = createRef<ZPagingRef<string>>();
  const initial = Array.from({ length: 1000 }, (_, i) => '消息' + i);
  const more = pending<string[]>();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const at = vi.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
  const visible = vi.fn();
  await render(
    <ZPaging
      chatMode
      testID="list"
      ref={ref}
      pageSize={1000}
      keyExtractor={(s) => s}
      query={({ pageNo }) => (pageNo === 1 ? initial : more.promise)}
      renderItem={row}
      getItemLayout={(_, index) => ({ index, offset: index * 50, length: 50 })}
      initialNumToRender={8}
      maxToRenderPerBatch={20}
      windowSize={3}
      updateCellsBatchingPeriod={10}
      onVirtualListChange={visible}
    />,
  );
  expect(list().props.maintainVisibleContentPosition).toMatchObject({
    minIndexForVisible: 0,
    autoscrollToTopThreshold: 20,
  });
  expect(screen.queryByText('消息500')).toBeNull();
  await fireEvent.layout(list(), { width: 360, height: 400 });
  await fireEvent(list(), 'contentSizeChange', 360, 50000);
  await scroll(25000, 50000);
  await advance(200);
  await scroll(25001, 50000);
  expect(screen.getByText('消息500')).toBeTruthy();
  expect(visible.mock.calls.at(-1)![0][0]).toBe('消息500');
  expect(screen.getAllByText(/^消息/).length).toBeLessThan(50);
  await act(() => {
    void ref.current!.doChatRecordLoadMore();
    ref.current!.addChatRecordData(['直播2', '直播1'], false);
  });
  await act(() => more.resolve(['消息1000']));
  expect(offset).not.toHaveBeenCalled();
  expect(at).not.toHaveBeenCalled();
  expect(ref.current!.scrollIntoViewById('消息500', 12)).toBe(true);
  expect(at).toHaveBeenCalledWith({ index: 502, viewOffset: 12, animated: false });
  expect(ref.current!.getState().totalList.at(-1)).toBe('消息1000');
  ref.current!.scrollToBottom(false);
  expect(offset).toHaveBeenLastCalledWith({ offset: 0, animated: false });
  await scroll(0, 50150);
  await advance(200);
  expect(screen.getByText('直播2')).toBeTruthy();
  expect(screen.queryByText('消息500')).toBeNull();
});

test('聊天顶部加载插槽能从默认、加载、失败切至重试和历史结束，重载可显示加载态', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const more = pending<string[]>();
  const refresh = pending<string[]>();
  const query = vi
    .fn()
    .mockResolvedValueOnce(['新'])
    .mockReturnValueOnce(more.promise)
    .mockResolvedValueOnce({ list: ['旧'], noMore: true })
    .mockReturnValueOnce(refresh.promise);
  await render(
    <ZPaging<string>
      chatMode
      ref={ref}
      testID="list"
      pageSize={1}
      query={query}
      showChatLoadingWhenReload
      renderItem={row}
      renderChatNoMore={() => <Text>历史结束</Text>}
      renderChatLoading={({ status, loadMore, retry }) => (
        <Pressable onPress={status === 'fail' ? retry : loadMore}>
          <Text>历史-{status}</Text>
        </Pressable>
      )}
    />,
  );
  await fireEvent.press(screen.getByText('历史-default'));
  expect(screen.getByText('历史-loading')).toBeTruthy();
  await act(() => more.reject(new Error('断开')));
  await fireEvent.press(screen.getByText('历史-fail'));
  expect(screen.getByText('历史结束')).toBeTruthy();
  expect(screen.getByText('旧')).toBeTruthy();
  await act(() => {
    void ref.current!.reload();
  });
  expect(screen.getByText('历史-loading')).toBeTruthy();
  await act(() => refresh.resolve(['更新']));
  expect(screen.getByText('历史-default')).toBeTruthy();
  expect(query.mock.calls.map(([p]) => p.pageNo)).toEqual([1, 2, 2, 1]);
});

test('自动翻历史可显示加载文案，关闭自动触底后改显示手动入口，支持覆盖原生锚点', async () => {
  const data = ['a', 'b'];
  const page = (auto: boolean) => (
    <ZPaging
      chatMode
      testID="list"
      pageSize={1}
      localData={data}
      renderItem={row}
      chatLoadingMoreDefaultAsLoading
      autoLoadMore={auto}
      loadingMoreText="正在翻历史"
      loadMoreText="查看历史"
      maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
    />
  );
  const { rerender } = await render(page(true));
  expect(list().props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
  expect(screen.getByText('正在翻历史')).toBeTruthy();
  await rerender(page(false));
  await fireEvent.press(screen.getByText('查看历史'));
  expect(screen.getByText('b')).toBeTruthy();
});

function keyboardEvents() {
  const show = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
  const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
  let current: KeyboardMetrics | undefined;
  const active = new Set<{ name: string; callback: (event: KeyboardEvent) => void }>();
  vi.spyOn(Keyboard, 'metrics').mockImplementation(() => current);
  vi.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    const listener = { name, callback };
    active.add(listener);
    return { remove: () => active.delete(listener) };
  });
  return {
    active,
    emit: (height: number) =>
      act(() => {
        current = height ? { screenX: 0, screenY: 800 - height, width: 360, height } : undefined;
        for (const { name, callback } of active)
          if (name === (height ? show : hide))
            callback({ endCoordinates: current } as KeyboardEvent);
      }),
  };
}

test('主动重绑键盘不叠加监听，触摸收起可关闭，卸载后不再派发', async () => {
  const { active, emit } = keyboardEvents();
  const dismiss = vi.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  const ref = createRef<ZPagingRef<string>>();
  const change = vi.fn(),
    hide = vi.fn();
  const data = ['消息'];
  const page = (auto: boolean) => (
    <ZPaging
      chatMode
      testID="list"
      ref={ref}
      localData={data}
      renderItem={row}
      autoHideKeyboardWhenChat={auto}
      onHideKeyboard={hide}
      onKeyboardHeightChange={change}
      autoAdjustPositionWhenChat={false}
    />
  );
  const { rerender, unmount } = await render(page(true));
  const touch = () => fireEvent(list(), 'touchStart', { nativeEvent: { pageY: 35 } });
  await touch();
  expect(hide).not.toHaveBeenCalled();
  // ScrollView 也会订阅键盘事件，比较重绑前后的活跃数量。
  const count = active.size;
  await emit(300);
  for (let i = 0; i < 2; i++) await act(() => ref.current!.addKeyboardHeightChangeListener());
  expect(active.size).toBe(count);
  await touch();
  expect(hide).toHaveBeenCalledOnce();
  expect(dismiss).toHaveBeenCalledOnce();
  await emit(0);
  await rerender(page(false));
  await emit(210);
  await touch();
  expect(change.mock.calls).toEqual([[300], [0], [210]]);
  expect(hide).toHaveBeenCalledOnce();
  expect(dismiss).toHaveBeenCalledOnce();
  await unmount();
  expect(active.size).toBe(0);
  await emit(0);
  expect(change).toHaveBeenCalledTimes(3);
});

test('键盘仅补实际遮挡和偏移，窗口已缩小不重复补偿，忽略晚到的测量', async () => {
  const { emit } = keyboardEvents();
  const bottom = vi.fn();
  const { result } = await renderHook(() =>
    useChatKeyboard(
      {
        chatMode: true,
        autoToBottomWhenChat: true,
        chatAdjustPositionOffset: 12,
      },
      bottom,
    ),
  );
  const measure = vi.fn();
  result.current.host.current = { measureInWindow: measure } as unknown as React.ComponentRef<
    typeof View
  >;
  await emit(300);
  await act(() => {
    measure.mock.calls[0][0](0, 40, 360, 650);
  });
  expect(result.current.padding).toBe(202);
  await emit(320);
  await emit(280);
  await act(() => {
    measure.mock.calls[2][0](0, 40, 360, 450);
  });
  expect(result.current.padding).toBe(0);
  await act(() => {
    measure.mock.calls[1][0](0, 40, 360, 650);
  });
  expect(result.current.padding).toBe(0);
  expect(bottom).toHaveBeenCalledOnce();
  await emit(260);
  await emit(0);
  await act(() => {
    measure.mock.calls[3][0](0, 40, 360, 680);
  });
  expect(result.current.padding).toBe(0);
});
