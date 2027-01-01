import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { Appearance, FlatList, StyleSheet, Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging, ZPagingProvider, ZPagingTabs, type ZPagingRef } from '../src';
import { list, pending, row, scroll } from './scenarios';

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
});

test.each([
  ['zh-CN', '暂无数据'],
  ['zh-Hant-TW', '暫無資料'],
  ['zh-HK', '暫無資料'],
  ['zh-MO', '暫無資料'],
  ['fr-FR', 'No results'],
])('系统语言 %s 显示 %s，局部设置优先并保留查询结果', async (locale, text) => {
  const options = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    locale,
  });
  const query = vi.fn(() => []);
  const view = (local: boolean) => (
    <ZPagingProvider value={{ locale: 'system' }}>
      <ZPaging query={query} renderItem={row} {...(local ? { emptyText: '没有订单' } : {})} />
    </ZPagingProvider>
  );
  const { rerender } = await render(view(false));
  expect(screen.getByText(text)).toBeTruthy();
  await rerender(view(true));
  expect(screen.getByText('没有订单')).toBeTruthy();
  expect(query).toHaveBeenCalledOnce();
});

test('跟随系统深浅色切换，联动页头、空态和回顶文案使用同一主题', async () => {
  const scheme = vi.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
  const tabs = ['甲', '乙'].map((key) => ({
    key,
    title: key,
    render: () => (
      <ZPaging
        query={() => []}
        testID={key}
        renderItem={row}
        showBackToTop
        backToTopText="到开头"
      />
    ),
  }));
  const view = () => (
    <ZPagingProvider value={{ theme: 'system' }}>
      <ZPagingTabs tabs={tabs} />
    </ZPagingProvider>
  );
  const { rerender } = await render(view());
  const color = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;
  expect(color('暂无数据')).toBe('#e3e9e5');
  expect(color('甲')).toBe('#81dfbf');
  await scroll(500, 1200, '甲');
  expect(color('到开头')).toBe('#18372f');
  scheme.mockReturnValue('light');
  await rerender(view());
  expect(color('暂无数据')).toBe('#636968');
  expect(color('甲')).toBe('#15634d');
  expect(color('到开头')).toBe('white');
});

test('错误和空态可分别设置图片和文案，点击重试后可从空态重载到正文', async () => {
  const first = pending<string[]>();
  const query = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(['完成']);
  const retry = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  await render(
    <ZPaging<string>
      testID="list"
      query={query}
      renderItem={row}
      theme="dark"
      loadingText="请求中"
      fullScreenLoading
      emptyText="没有商品"
      errorText="暂时不可用"
      reloadText="再查一次"
      showEmptyReload
      onEmptyReload={retry}
      emptyStyle={{ padding: 31 }}
      errorImage={{ uri: 'offline.png' }}
      emptyImage={{ uri: 'empty.png' }}
    />,
  );
  expect(screen.getByText('请求中')).toBeTruthy();
  await act(() => first.reject(new Error('断网')));
  const image = (text: string) =>
    screen.getByText(text).parent!.queryAll((n) => n.props.resizeMode === 'contain')[0];
  expect(JSON.stringify(image('暂时不可用').props.source)).toContain('offline.png');
  await fireEvent.press(screen.getByText('暂时不可用'));
  expect(query).toHaveBeenCalledOnce();
  await fireEvent.press(screen.getByText('暂时不可用'));
  expect(JSON.stringify(image('没有商品').props.source)).toContain('empty.png');
  expect(StyleSheet.flatten(screen.getByText('没有商品').parent!.props.style).padding).toBe(31);
  await fireEvent.press(screen.getByText('再查一次'));
  expect(screen.getByText('完成')).toBeTruthy();
  expect(query.mock.calls.map(([p]) => p.from)).toEqual(['initial', 'initial', 'reload']);
});

test('自定义空态可隐藏，隐藏加载按钮不阻止自动翻页，末页文案可切换', async () => {
  const ref = createRef<ZPagingRef<string>>();
  const query = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(['甲', '乙'])
    .mockResolvedValueOnce(['丙']);
  const view = (hide: boolean) => (
    <ZPaging<string>
      ref={ref}
      testID="list"
      renderItem={row}
      query={query}
      renderEmpty={() => <Text>这里空空的</Text>}
      hideEmpty={hide}
      showLoadMoreButton={false}
      showNoMore={!hide}
      noMoreText="到底"
      pageSize={2}
    />
  );
  const { rerender } = await render(view(false));
  expect(screen.getByText('这里空空的')).toBeTruthy();
  await rerender(view(true));
  expect(screen.queryByText('这里空空的')).toBeNull();
  await act(async () => {
    await ref.current!.reload();
  });
  expect(screen.queryByText('点击加载更多')).toBeNull();
  await fireEvent(list(), 'endReached');
  expect(screen.getByText('丙')).toBeTruthy();
  expect(screen.queryByText('到底')).toBeNull();
  await rerender(view(false));
  expect(screen.getByText('到底')).toBeTruthy();
});

test('追加过程中替换入口文案，失败点击重试成功后显示结束文案', async () => {
  const more = pending<string[]>();
  const query = vi
    .fn()
    .mockResolvedValueOnce(['甲'])
    .mockReturnValueOnce(more.promise)
    .mockResolvedValueOnce({ list: ['乙'], noMore: true });
  await render(
    <ZPaging<string>
      renderItem={row}
      pageSize={1}
      query={query}
      loadMoreText="看下一页"
      loadingMoreText="正在翻页"
      loadMoreErrorText="重新翻页"
      noMoreText="读完了"
    />,
  );
  await fireEvent.press(screen.getByText('看下一页'));
  expect(screen.getByText('正在翻页')).toBeTruthy();
  await act(() => more.reject(new Error('中断')));
  await fireEvent.press(screen.getByText('重新翻页'));
  expect(screen.getByText('乙')).toBeTruthy();
  expect(screen.getByText('读完了')).toBeTruthy();
});

test('图标回顶遵守按钮样式、底部距离、无障碍标签和关闭动画设置', async () => {
  const offset = vi.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  await render(
    <ZPaging
      testID="list"
      localData={['a']}
      renderItem={row}
      showBackToTop
      backToTopBottom={45}
      backToTopAnimated={false}
      backToTopText="回到起点"
      backToTopStyle={{ padding: 23 }}
      backToTopImage={{ uri: 'top.png' }}
    />,
  );
  await scroll(600);
  const button = screen.getByRole('button', { name: '回到起点' });
  expect(StyleSheet.flatten(button.props.style).padding).toBe(23);
  expect(StyleSheet.flatten(button.parent!.props.style).bottom).toBe(45);
  expect(JSON.stringify(button.toJSON())).toContain('top.png');
  await fireEvent.press(button);
  expect(offset).toHaveBeenCalledExactlyOnceWith({ offset: 0, animated: false });
});
