import { cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { FlatList, Platform, Pressable, Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, ZPagingTabs, type ZPagingRef } from '../src';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
});

const props = {
  testID: 'list',
  renderItem: ({ item }: { item: string }) => <Text>{item}</Text>,
};
const touch = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY, touches: [{}] } });
const scroll = (y: number, id = 'list') =>
  fireEvent.scroll(screen.getByTestId(id), {
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 360, height: 10000 },
      layoutMeasurement: { width: 360, height: 400 },
    },
  });

test('下拉短距离、取消和非顶部拖动均不刷新，足够深才进入二楼，关闭后保留列表', async () => {
  const query = vi.fn(async () => ['记录']);
  await render(
    <ZPaging
      {...props}
      query={query}
      renderRefresh={({ status }) => <Text>{status}</Text>}
      renderSecondFloor={({ close }) => (
        <Pressable onPress={close}>
          <Text>退出二楼</Text>
        </Pressable>
      )}
    />,
  );
  const android = Platform.OS === 'android';
  const dragEvent = (y: number) => ({
    nativeEvent: { contentOffset: { x: 0, y }, velocity: { x: 0, y: 0 } },
  });
  let end = 320;
  const drag = async (distance: number, start = 320) => {
    if (android) {
      await fireEvent(screen.getByTestId('list'), 'scrollBeginDrag', dragEvent(start));
      end = Math.max(0, start - distance);
      await scroll(end);
      return;
    }
    await fireEvent(screen.root!, 'startShouldSetResponderCapture', touch(0, 0));
    await fireEvent(screen.root!, 'responderGrant', touch(0, 10));
    await fireEvent(screen.root!, 'responderMove', touch(0, distance));
  };
  const release = () =>
    android
      ? fireEvent(screen.getByTestId('list'), 'scrollEndDrag', dragEvent(end))
      : fireEvent(screen.root!, 'responderRelease');
  await drag(70);
  await release();
  await drag(160);
  expect(screen.getByText('ready')).toBeTruthy();
  if (android) {
    end = 320;
    await release();
  } else {
    await fireEvent(screen.root!, 'responderTerminate');
  }
  await scroll(android ? 360 : 40);
  await drag(350, 360);
  await release();
  expect(query).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('退出二楼')).toBeNull();
  await scroll(android ? 320 : 0);
  await drag(160);
  await release();
  expect(query).toHaveBeenCalledTimes(2);
  await drag(340);
  expect(screen.getByText('secondFloor')).toBeTruthy();
  await release();
  await fireEvent.press(screen.getByText('退出二楼'));
  expect(screen.queryByText('退出二楼')).toBeNull();
  expect(screen.getByText('记录')).toBeTruthy();
  expect(query).toHaveBeenCalledTimes(2);
});

test('保留外部 onScroll，滚动超过阈值显示返回顶部，ref 支持偏移和多列数据索引', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const toOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const toIndex = vi.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
  const toEnd = vi.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
  const onScroll = vi.fn();
  await render(
    <ZPaging
      {...props}
      ref={ref}
      localData={['a', 'b', 'c', 'd']}
      numColumns={2}
      showBackToTop
      backToTopThreshold={80}
      onScroll={onScroll}
    />,
  );
  await scroll(40);
  expect(screen.queryByText('返回顶部')).toBeNull();
  await scroll(110);
  expect(onScroll).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByText('返回顶部'));
  expect(toOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
  ref.current!.scrollToOffset({ offset: 20 });
  expect(toOffset).toHaveBeenLastCalledWith({ offset: 20 });
  ref.current!.scrollToIndex({ index: 3, viewOffset: 8 });
  expect(toIndex).toHaveBeenCalledWith({ index: 1, viewOffset: 8 });
  ref.current!.scrollToBottom(false);
  expect(toEnd).toHaveBeenCalledWith({ animated: false });
});

test('聊天顶部与底部方向反转', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const toOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const toEnd = vi.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
  await render(<ZPaging {...props} ref={ref} chatMode localData={['新', '旧']} />);
  ref.current!.scrollToBottom(false);
  expect(toOffset).toHaveBeenCalledWith({ offset: 0, animated: false });
  ref.current!.scrollToTop();
  expect(toEnd).toHaveBeenCalledWith({ animated: true });
});

test('瀑布流按最短列排布，滚动到指定卡片时计算偏移，只渲染附近数据', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => `卡片${i}`);
  const ref = createRef<ZPagingRef<string>>();
  const toOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      {...props}
      localData={rows}
      ref={ref}
      masonry
      numColumns={2}
      pageSize={100}
      getItemHeight={(_, index) => (index === 0 ? 250 : 100)}
    />,
  );
  ref.current!.scrollToIndex({ index: 3, animated: false });
  expect(toOffset).toHaveBeenLastCalledWith({ offset: 200, animated: false });
  ref.current!.scrollToIndex({ index: 4, animated: false, viewOffset: 10 });
  expect(toOffset).toHaveBeenLastCalledWith({ offset: 240, animated: false });
  expect(screen.queryByText('卡片80')).toBeNull();
  await scroll(4000);
  expect(screen.getByText('卡片80')).toBeTruthy();
  expect(screen.queryByText('卡片0')).toBeNull();
});

test('多 Tab 懒加载、独立追加和切换联动，横滑返回保留页码', async () => {
  const toOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const query = vi.fn((id: string, page: number) => [id + page]);
  const tabs = ['热门', '附近'].map((key) => ({
    key,
    title: key,
    render: () => (
      <ZPaging {...props} testID={key} query={({ pageNo }) => query(key, pageNo)} pageSize={1} />
    ),
  }));
  await render(<ZPagingTabs tabs={tabs} renderHeader={() => <Text>共享头部</Text>} />);
  await fireEvent.layout(screen.getByText('共享头部').parent!, { height: 120 });
  await fireEvent(screen.getByTestId('热门'), 'endReached');
  expect(query.mock.calls).toEqual([
    ['热门', 1],
    ['热门', 2],
  ]);
  await scroll(220, '热门');
  await fireEvent.press(screen.getByText('附近'));
  expect(toOffset).toHaveBeenCalledWith({ offset: 120, animated: false });
  expect(screen.getByText('附近1')).toBeTruthy();
  expect(screen.queryByText('热门2')).toBeNull();
  await scroll(40, '附近');
  await fireEvent(screen.root!, 'startShouldSetResponderCapture', touch(0, 0));
  await fireEvent(screen.root!, 'responderRelease', touch(140, 0));
  expect(toOffset).toHaveBeenLastCalledWith({ offset: 40, animated: false });
  expect(screen.getByText('热门2')).toBeTruthy();
  await fireEvent(screen.getByTestId('热门'), 'endReached');
  expect(query).toHaveBeenLastCalledWith('热门', 3);
  expect(query).toHaveBeenCalledTimes(4);
});

test('自定义刷新时定位方法以内容为原点，空态尺寸变化不留出下拉区', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const toOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const sizeChange = vi.fn();
  const inset = Platform.OS === 'android' ? 180 : 0;
  await render(
    <ZPaging
      {...props}
      ref={ref}
      query={() => []}
      onContentSizeChange={sizeChange}
      renderRefresh={({ status }) => <Text>{status}</Text>}
    />,
  );
  await fireEvent.layout(screen.root!, { height: 600 });
  await fireEvent(screen.getByTestId('list'), 'contentSizeChange', 360, 600 + inset);
  expect(sizeChange).toHaveBeenCalledTimes(1);
  if (inset) expect(toOffset).toHaveBeenCalledWith({ offset: inset, animated: false });
  expect(screen.getByText('暂无数据')).toBeTruthy();
  expect(screen.queryByText('pulling')).toBeNull();
  ref.current!.scrollToTop(false);
  expect(toOffset).toHaveBeenLastCalledWith({ offset: inset, animated: false });
  ref.current!.scrollToOffset({ offset: 50 });
  expect(toOffset).toHaveBeenLastCalledWith({ offset: inset + 50 });
});
