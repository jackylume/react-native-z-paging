import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { StrictMode } from 'react';
import { Text } from 'react-native';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ZPaging } from '../src';

afterEach(cleanup);

const props = {
  testID: 'list',
  pageSize: 2,
  renderItem: ({ item }: { item: string }) => <Text>{item}</Text>,
};
const reachEnd = () => fireEvent(screen.getByTestId('list'), 'endReached', { distanceFromEnd: 0 });
const refresh = () => fireEvent(screen.getByTestId('list'), 'refresh');
const retry = () => fireEvent.press(screen.getByText('加载失败，点击重试'));

type Query = (params: { pageNo: number; pageSize: number }) => Promise<string[]>;

function pendingPage() {
  let resolve!: (rows: string[]) => void;
  const promise = new Promise<string[]>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('首屏自动查询，连续触底只请求一次，短页追加后停止加载', async () => {
  const next = pendingPage();
  const query = vi.fn<Query>().mockResolvedValueOnce(['甲', '乙']).mockReturnValue(next.promise);
  await render(<ZPaging<string> {...props} query={query} />);
  expect(query).toHaveBeenCalledWith(expect.objectContaining({ pageNo: 1, pageSize: 2 }));
  expect(screen.getByText('乙')).toBeTruthy();

  await reachEnd();
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ pageNo: 2, pageSize: 2 }));
  await act(() => next.resolve(['丙']));
  expect(screen.getByText('甲')).toBeTruthy();
  expect(screen.getByText('丙')).toBeTruthy();
  expect(screen.getByText('没有更多了')).toBeTruthy();
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(2);
});

test('总数刚好为整页时，不再多查一页', async () => {
  const query = vi.fn(async () => ({ list: ['甲', '乙'], total: 2 }));
  await render(<ZPaging<string> {...props} query={query} />);
  expect(screen.getByText('没有更多了')).toBeTruthy();
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(1);
});

test('显式 noMore 优先于当前页长度', async () => {
  const query = vi.fn(async ({ pageNo }: { pageNo: number }) =>
    pageNo === 1 ? { list: ['甲'], noMore: false } : { list: ['乙', '丙'], noMore: true },
  );
  await render(<ZPaging<string> {...props} query={query} />);
  await reachEnd();
  expect(screen.getByText('丙')).toBeTruthy();
  expect(screen.getByText('没有更多了')).toBeTruthy();
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(2);
});

test('首屏请求失败可重试，空列表只显示空状态', async () => {
  const query = vi.fn<Query>().mockRejectedValueOnce(new Error('离线')).mockResolvedValue([]);
  await render(<ZPaging<string> {...props} query={query} />);
  expect(screen.queryByText('暂无数据')).toBeNull();
  await retry();
  expect(query.mock.calls.map(([params]) => params.pageNo)).toEqual([1, 1]);
  expect(screen.getByText('暂无数据')).toBeTruthy();
  expect(screen.queryByText('加载失败，点击重试')).toBeNull();
  expect(screen.queryByText('没有更多了')).toBeNull();
});

test('加载更多失败保留已有列表，点击重试仍查询失败的页码', async () => {
  const query = vi
    .fn<Query>()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockRejectedValueOnce(new Error('超时'))
    .mockResolvedValueOnce(['丙']);
  await render(<ZPaging<string> {...props} query={query} />);
  await reachEnd();
  expect(screen.getByText('甲')).toBeTruthy();
  await retry();
  expect(query.mock.calls.map(([params]) => params.pageNo)).toEqual([1, 2, 2]);
  expect(screen.getAllByText('甲')).toHaveLength(1);
  expect(screen.getByText('丙')).toBeTruthy();
  expect(screen.queryByText('加载失败，点击重试')).toBeNull();
});

test('下拉刷新查询第一页，失败保留多页内容，成功后替换旧列表', async () => {
  const query = vi
    .fn<Query>()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockResolvedValueOnce(['丙'])
    .mockRejectedValueOnce(new Error('超时'))
    .mockResolvedValueOnce(['丁']);
  await render(<ZPaging<string> {...props} query={query} />);
  await reachEnd();
  await refresh();
  expect(screen.getByText('甲')).toBeTruthy();
  expect(screen.getByText('丙')).toBeTruthy();
  await refresh();
  expect(query.mock.calls.map(([params]) => params.pageNo)).toEqual([1, 2, 1, 1]);
  expect(screen.queryByText('甲')).toBeNull();
  expect(screen.queryByText('丙')).toBeNull();
  expect(screen.getByText('丁')).toBeTruthy();
});

test('切换 queryKey 后忽略迟到的旧响应', async () => {
  const old = pendingPage();
  const query = vi.fn<Query>().mockReturnValueOnce(old.promise).mockResolvedValue(['新结果']);
  const { rerender } = await render(<ZPaging<string> {...props} query={query} queryKey={['a']} />);
  await rerender(<ZPaging<string> {...props} query={query} queryKey={['b']} />);
  expect(screen.getByText('新结果')).toBeTruthy();
  await act(() => old.resolve(['旧结果']));
  expect(screen.queryByText('旧结果')).toBeNull();
  expect(screen.getByText('新结果')).toBeTruthy();
  expect(query.mock.calls.map(([params]) => params.pageNo)).toEqual([1, 1]);
});

test('起始页支持 0，等值查询条件和内联函数不重置进度，分页参数变化从头查', async () => {
  const query = vi.fn<Query>().mockResolvedValueOnce(['甲', '乙']).mockResolvedValue(['丙']);
  const list = (start: number, size: number) => (
    <StrictMode>
      <ZPaging
        {...props}
        defaultPageNo={start}
        pageSize={size}
        queryKey={['搜索', { category: '露营' }]}
        query={(params) => query(params)}
      />
    </StrictMode>
  );
  const { rerender } = await render(list(0, 2));
  await rerender(list(0, 2));
  await reachEnd();
  await rerender(list(3, 2));
  await rerender(list(3, 4));
  expect(query.mock.calls.map(([{ pageNo, pageSize }]) => ({ pageNo, pageSize }))).toEqual([
    { pageNo: 0, pageSize: 2 },
    { pageNo: 1, pageSize: 2 },
    { pageNo: 3, pageSize: 2 },
    { pageNo: 3, pageSize: 4 },
  ]);
  expect(screen.queryByText('甲')).toBeNull();
});

test('关闭 auto 时触底不发首个请求，仍可下拉，修改条件后仍等待手动触发', async () => {
  const query = vi.fn<Query>().mockResolvedValue(['甲']);
  const list = (key: string) => <ZPaging {...props} query={query} auto={false} queryKey={[key]} />;
  const { rerender } = await render(list('甲'));
  await reachEnd();
  expect(query).not.toHaveBeenCalled();
  expect(screen.queryByText('暂无数据')).toBeNull();
  await refresh();
  expect(screen.getByText('甲')).toBeTruthy();
  await rerender(list('乙'));
  expect(screen.queryByText('甲')).toBeNull();
  expect(query).toHaveBeenCalledTimes(1);
});

test('关闭刷新和加载更多时忽略手势，隐藏分页操作，重新开启不重查首屏', async () => {
  const query = vi.fn<Query>().mockResolvedValueOnce(['甲', '乙']).mockResolvedValue(['丙']);
  const { rerender } = await render(
    <ZPaging {...props} query={query} refreshEnabled={false} loadMoreEnabled={false} />,
  );
  await refresh();
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('点击加载更多')).toBeNull();
  await rerender(<ZPaging {...props} query={query} />);
  await reachEnd();
  expect(query).toHaveBeenCalledTimes(2);
  expect(screen.getByText('丙')).toBeTruthy();
});

test('刷新可替换尚未完成的下一页，迟到结果不能覆盖刷新结果', async () => {
  const old = pendingPage();
  const query = vi
    .fn<Query>()
    .mockResolvedValueOnce(['甲', '乙'])
    .mockReturnValueOnce(old.promise)
    .mockResolvedValue(['新']);
  await render(<ZPaging {...props} query={query} />);
  await reachEnd();
  await refresh();
  await act(() => old.resolve(['旧']));
  expect(screen.getByText('新')).toBeTruthy();
  expect(screen.queryByText('旧')).toBeNull();
  expect(screen.queryByText('甲')).toBeNull();
});

test('本地 9 条记录按 4、4、1 加载，起始页不影响切片，换数据重置进度', async () => {
  const rows = Array.from({ length: 9 }, (_, i) => `商品${i + 1}`);
  const list = (data: string[]) => (
    <ZPaging {...props} localData={data} pageSize={4} defaultPageNo={0} />
  );
  const { rerender } = await render(list(rows));
  expect(screen.getAllByText(/^商品/)).toHaveLength(4);
  await reachEnd();
  expect(screen.getAllByText(/^商品/)).toHaveLength(8);
  await fireEvent.press(screen.getByText('点击加载更多'));
  expect(screen.getAllByText(/^商品/)).toHaveLength(9);
  expect(screen.getByText('没有更多了')).toBeTruthy();
  await rerender(list(['新商品']));
  expect(screen.queryByText('商品1')).toBeNull();
  expect(screen.getByText('新商品')).toBeTruthy();
  await rerender(list([]));
  expect(screen.getByText('暂无数据')).toBeTruthy();
});
