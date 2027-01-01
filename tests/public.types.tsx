import { createRef } from 'react';
import { Text } from 'react-native';
import { ZPaging, type ZPagingProps, type PageParams, type ZPagingRef, type Query } from '../src';

type Book = { id: number; title: string };
const books: Book[] = [{ id: 1, title: '山谷' }];
const ref = createRef<ZPagingRef<Book>>();
const load: Query<Book> = ({ lastItem, pageSize }) => ({
  list: lastItem ? [] : books.slice(0, pageSize),
  total: books.length,
});
const oldQuery = ({ pageNo }: PageParams) => (pageNo === 1 ? books : []);
const query = async ({ pageNo }: { pageNo: number }) => ({ list: books, noMore: pageNo === 1 });
const renderItem = ({ item }: { item: Book }) => <Text>{item.title}</Text>;

export const typedLists = [
  <ZPaging key="a" query={load} ref={ref} renderItem={({ item }) => <Text>{item.title}</Text>} />,
  <ZPaging key="b" query={oldQuery} renderItem={({ item }) => <Text>{item.title}</Text>} />,
  <ZPaging key="c" query={query} renderItem={({ item }) => <Text>{item.title}</Text>} />,
  <ZPaging
    key="d"
    query={({ pageNo }) => (pageNo > 0 ? books : [])}
    renderItem={({ item }) => <Text>{item.title}</Text>}
  />,
  <ZPaging
    key="remote"
    query={async ({ pageNo, pageSize }) => ({
      list: books.slice(pageNo - 1, pageSize),
      total: books.length,
    })}
    keyExtractor={(item) => String(item.id)}
    renderItem={({ item }) => <Text>{item.title}</Text>}
  />,
  <ZPaging<Book>
    key="cursor"
    query={({ lastItem }) => (lastItem?.title ? [] : books)}
    renderItem={renderItem}
  />,
  <ZPaging key="e" localData={books} renderItem={({ item }) => <Text>{item.title}</Text>} />,
  <ZPaging
    key="f"
    ref={ref}
    onQuery={(_n, _s, done) => done.complete(books)}
    renderItem={renderItem}
  />,
  <ZPaging<Book> key="g" auto={false} renderItem={renderItem} />,
  <ZPaging key="h" layoutOnly>
    <Text>正文</Text>
  </ZPaging>,
  <ZPaging key="i" refresherOnly onRefresh={async () => {}}>
    <Text>内容</Text>
  </ZPaging>,
];

// @ts-expect-error 一个实例只能由一个数据源提供分页
export const conflictingSources: ZPagingProps<Book> = { query, localData: books, renderItem };
// @ts-expect-error 启用自动加载时应提供数据源
export const missingSource: ZPagingProps<Book> = { renderItem };
// @ts-expect-error 手动完成参数应与 ref 的数据类型一致
void ref.current?.complete(['wrong']);
