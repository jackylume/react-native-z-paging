import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { FlatList, Platform, Text, Vibration } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, type ZPagingRef } from '../src';
import { advance, list, pending, row, scroll, scrollData } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const android = Platform.OS === 'android';
const touch = (x: number, y: number, count = 1) => ({
  nativeEvent: { pageX: x + 10, pageY: y + 40, touches: Array(count).fill({}) },
});
const gesture = (name: string, ...args: unknown[]) => fireEvent(screen.root!, name, ...args);
const inset = () => (android ? list().props.contentOffset.y : 0);

async function start(x = 0, count = 1) {
  await scroll(inset());
  await gesture('startShouldSetResponderCapture', touch(0, 0, count));
  const captured = await gesture('moveShouldSetResponderCapture', touch(x, 12, count));
  if (android) await fireEvent(list(), 'scrollBeginDrag', scrollData(inset()));
  else if (captured) await gesture('responderGrant', touch(x, 12, count));
  return captured;
}
async function drag(y: number, x = 0, count = 1) {
  if (android) {
    await gesture('moveShouldSetResponderCapture', touch(x, y, count));
    await scroll(inset() - y);
  } else await gesture('responderMove', touch(x, y, count));
}
async function release(y: number) {
  if (android)
    await fireEvent(list(), 'scrollEndDrag', {
      nativeEvent: { ...scrollData(inset() - y).nativeEvent, velocity: { x: 0, y: 0 } },
    });
  else await gesture('responderRelease');
}

test('自定义刷新头改高度后按新阈值触发，超出部分加阻尼，越过一次只振动一次', async () => {
  vi.useFakeTimers();
  const ref = createRef<ZPagingRef<string>>();
  const query = vi.fn(() => ['内容']);
  const startY = vi.fn(),
    move = vi.fn(),
    end = vi.fn(),
    restored = vi.fn();
  const vibrate = vi.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      ref={ref}
      testID="list"
      query={query}
      renderItem={row}
      refreshThreshold={40}
      refreshPullRate={0.5}
      refreshOutRate={0.5}
      refreshVibrate
      onRefreshTouchStart={startY}
      onRefreshTouchMove={move}
      onRefreshTouchEnd={end}
      onRestore={restored}
      refreshDuration={80}
      refreshCompleteDuration={0}
      refreshCompleteDelay={200}
      refreshCompleteText="同步完毕"
      releaseText="松开同步"
      pullText="下拉同步"
    />,
  );
  await act(() => ref.current!.updateCustomRefresherHeight(60));
  await start();
  await drag(100);
  expect(screen.getByText('下拉同步')).toBeTruthy();
  await release(100);
  expect(query).toHaveBeenCalledOnce();
  expect(vibrate).not.toHaveBeenCalled();
  await start();
  await drag(120);
  expect(screen.getByText('松开同步')).toBeTruthy();
  await drag(160);
  expect(move).toHaveBeenLastCalledWith(70);
  await release(160);
  expect(startY.mock.calls).toEqual([[40], [40]]);
  expect(end.mock.calls).toEqual([[50], [70]]);
  expect(vibrate).toHaveBeenCalledExactlyOnceWith(12);
  expect(query).toHaveBeenCalledTimes(2);
  expect(screen.getByText('同步完毕')).toBeTruthy();
  await advance(201);
  expect(restored).toHaveBeenCalledOnce();
  expect(screen.queryByText('同步完毕')).toBeNull();
  if (android) expect(offset).toHaveBeenLastCalledWith({ offset: inset(), animated: false });
});

test('横向偏斜、起始多指和拖动中增加手指均取消刷新，下一次单指可正常刷新', async () => {
  const query = vi.fn(() => ['内容']);
  await render(
    <ZPaging
      testID="list"
      query={query}
      renderItem={row}
      refreshThreshold={40}
      refreshMaxAngle={20}
      refreshDuration={0}
    />,
  );
  expect(await start(26)).toBe(false);
  if (android) {
    await drag(120, 180);
    await release(120);
  }
  expect(query).toHaveBeenCalledOnce();
  expect(await start(0, 2)).toBe(false);
  if (android) {
    await drag(120, 0, 2);
    await release(120);
  }
  expect(query).toHaveBeenCalledOnce();
  await start();
  await drag(90);
  await drag(120, 0, 2);
  await drag(126);
  await release(126);
  expect(query).toHaveBeenCalledOnce();
  await start();
  await drag(100);
  await gesture('startShouldSetResponderCapture', touch(0, 100, 2));
  await release(100);
  expect(query).toHaveBeenCalledOnce();
  if (!android) {
    // 已取得响应权后，第二指可直接触发 responderStart，随后立刻松手。
    await start();
    await drag(100);
    await gesture('responderStart', touch(0, 100, 2));
    await release(100);
    expect(query).toHaveBeenCalledOnce();
  }
  await start();
  await drag(110);
  await release(110);
  expect(query).toHaveBeenCalledTimes(2);
});

test('二楼提示与普通下拉文案分别可定制，外部接管时不打开内置弹窗', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const changed = vi.fn();
  const query = vi.fn(() => ['内容']);
  const view = (custom: boolean) => (
    <ZPaging
      ref={ref}
      testID="list"
      query={query}
      renderItem={row}
      refreshThreshold={40}
      secondFloorThreshold={90}
      showSecondFloor={false}
      refreshDuration={0}
      secondFloorText="打开活动"
      onSecondFloorChange={changed}
      renderSecondFloorHint={custom ? () => <Text>松开看活动</Text> : undefined}
      renderSecondFloor={() => <Text>内置页</Text>}
    />
  );
  const { rerender } = await render(view(false));
  await start();
  await drag(190);
  expect(screen.getByText('打开活动')).toBeTruthy();
  await rerender(view(true));
  expect(screen.getByText('松开看活动')).toBeTruthy();
  await release(190);
  expect(screen.queryByText('内置页')).toBeNull();
  await act(() => ref.current!.closeF2());
  await act(() => ref.current!.closeF2());
  expect(changed.mock.calls).toEqual([[true], [false]]);
  expect(query).toHaveBeenCalledOnce();
});

test('主动重载展示刷新头，刷新中锁定滚动，结束时按开关放开并复位', async () => {
  vi.useFakeTimers();
  const ref = createRef<ZPagingRef<string>>();
  const next = pending<string[]>();
  const query = vi.fn().mockResolvedValueOnce(['原始']).mockReturnValueOnce(next.promise);
  const restored = vi.fn();
  await render(
    <ZPaging<string>
      testID="list"
      ref={ref}
      query={query}
      renderItem={row}
      showRefreshWhenReload
      autoCleanListWhenReload={false}
      refreshingScrollable={false}
      refreshCompleteScrollable
      useCustomRefresh
      refreshingText="同步中"
      refreshDuration={0}
      refreshCompleteDelay={300}
      onRestore={restored}
    />,
  );
  await act(() => {
    void ref.current!.reload();
  });
  expect(screen.getByText('同步中')).toBeTruthy();
  expect(list().props.scrollEnabled).toBe(false);
  expect(screen.getByText('原始')).toBeTruthy();
  await act(() => next.resolve(['完成']));
  expect(list().props.scrollEnabled).not.toBe(false);
  expect(screen.getByText('刷新完成')).toBeTruthy();
  await advance(300);
  expect(restored).toHaveBeenCalledOnce();
  expect(screen.queryByText('刷新完成')).toBeNull();
});

test('原生拖动和惯性结束时转发回调，取消的手势不产生查询', async () => {
  const query = vi.fn(() => ['内容']);
  const startY = vi.fn();
  const begin = vi.fn(),
    end = vi.fn(),
    momentum = vi.fn();
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      testID="list"
      query={query}
      renderItem={row}
      useCustomRefresh
      refreshDuration={0}
      onRefreshTouchStart={startY}
      onMomentumScrollEnd={momentum}
      onScrollBeginDrag={begin}
      onScrollEndDrag={end}
    />,
  );
  await start();
  await drag(32);
  if (android) {
    await release(32);
    offset.mockClear();
    await fireEvent(list(), 'momentumScrollEnd', scrollData(inset() - 12));
    expect(offset).toHaveBeenCalledWith({ offset: inset(), animated: false });
    expect(momentum).toHaveBeenCalledOnce();
    expect(begin).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
    offset.mockClear();
    await fireEvent(list(), 'momentumScrollEnd', scrollData(inset() + 10));
    await fireEvent(list(), 'scrollBeginDrag', scrollData(inset()));
    await fireEvent(list(), 'contentSizeChange', 360, 1440);
    expect(offset).not.toHaveBeenCalled();
    expect(startY.mock.calls).toEqual([[40], [0]]);
    await release(0);
  } else {
    expect(await gesture('responderTerminationRequest')).toBe(false);
    await gesture('responderTerminate');
    expect(screen.queryByText('下拉刷新')).toBeNull();
  }
  expect(query).toHaveBeenCalledOnce();
});

test('下拉中途由业务开始刷新，松手不能再发一次，默认成功提示只停留 400 毫秒', async () => {
  vi.useFakeTimers();
  const ref = createRef<ZPagingRef<string>>();
  const request = pending<string[]>();
  const query = vi.fn().mockResolvedValueOnce(['旧']).mockReturnValueOnce(request.promise);
  await render(
    <ZPaging
      ref={ref}
      testID="list"
      query={query}
      renderItem={row}
      refreshThreshold={40}
      refreshDuration={0}
      autoCleanListWhenReload={false}
      showLoadingWhenReload
      renderRefreshComplete={() => <Text>本轮完成</Text>}
      loadingText="重新查询"
    />,
  );
  await start();
  await drag(100);
  await act(() => {
    void ref.current!.reload(true);
  });
  expect(screen.getByText('旧')).toBeTruthy();
  expect(screen.getByText('重新查询')).toBeTruthy();
  await release(100);
  expect(query.mock.calls.map(([p]) => p.from)).toEqual(['initial', 'reload']);
  await act(() => request.resolve(['新']));
  await advance(399);
  expect(screen.getByText('本轮完成')).toBeTruthy();
  await advance(1);
  expect(screen.queryByText('本轮完成')).toBeNull();
  expect(screen.getByText('新')).toBeTruthy();
});
