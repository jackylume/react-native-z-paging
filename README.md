# react-native-z-paging 2.0.1

给 React Native 列表传入查询函数和行组件，ZPaging 负责首屏、刷新、追加、重试、空态和页码。支持聊天记录、动态瀑布流、多 Tab 吸顶、下拉二楼和持久缓存。组件库基于 TypeScript、React Hooks 和 FlatList，运行时只需要 React 和 React Native。

[API 手册](docs/api.md) · [从 1.x 升级与 z-paging 功能对照](docs/migration-v2.md) · [测试场景对照](docs/tests.md) · [验证与压测记录](docs/verification.md)

从 1.x 升级时先检查 `reload()` 的清空行为、Promise 失败处理和缓存策略。想保留旧数据并直接恢复上次分页，可设置 `autoCleanListWhenReload={false}` 和 `cacheMode="restore"`。

## 安装与运行

要求 React 19 及以上、React Native 0.78 及以上。本次验证使用 React 19.3.0 和 React Native 0.88.2。在应用目录安装已发布的版本。

```sh
npm install react-native-z-paging
# 或
pnpm add react-native-z-paging
```

本地试用可在组件库目录执行 `pnpm pack`，再到应用目录执行 `pnpm add /path/to/react-native-z-paging-2.0.1.tgz`。

要运行仓库中的 Expo 示例，按下面的顺序构建本地依赖。示例使用 AsyncStorage 演示跨重启恢复，应用只用内存缓存时无需安装它。

```sh
pnpm install
pnpm build
pnpm --dir example install
pnpm --dir example start
```

也可以用 `pnpm --dir example web` 在浏览器中运行。示例源码位于仓库的 `example/App.tsx` 和 `example/Advanced.tsx`。

| 页面        | 可验证的行为                                                          |
| ----------- | --------------------------------------------------------------------- |
| 分页        | 9 件商品每页 4 件、搜索“露营”、模拟失败重试、下拉刷新、深拉进入二楼   |
| 瀑布流      | 本地分页、按实际卡片高度分列、返回顶部                                |
| 联动吸顶    | 收起共享封面，横滑切换排序，保留每页进度                              |
| 聊天        | 向上翻历史、弹出键盘、发送消息、回到最新位置                          |
| 更多        | 持久化清单、深色与英文、整页滚动、纯刷新、跳到第 5,000 和第 10,000 条 |
| 更多 → 进阶 | 打开限高弹窗、滚动后展开变高行、定位长聊天并接收流式回复              |

## 用法一 · 返回数据

```tsx
import { Text } from 'react-native';
import { ZPaging } from 'react-native-z-paging';

const books = ['远山', '山海', '夏日', '松风', '星河'];

export default function Books() {
  return (
    <ZPaging
      pageSize={2}
      query={({ pageNo, pageSize }) => {
        const start = (pageNo - 1) * pageSize;
        return { list: books.slice(start, start + pageSize), total: books.length };
      }}
      keyExtractor={(title) => title}
      renderItem={({ item }) => <Text>{item}</Text>}
    />
  );
}
```

父容器需要有界高度，例如 `<View style={{ flex: 1 }}>`。`query` 可以同步返回，也可返回 Promise。请求失败时抛出异常，列表会显示重试入口。纯本地分页可以直接用 `localData={books}` 替换 `query`。

| 返回值             | 分页何时结束             |
| ------------------ | ------------------------ |
| `T[]`              | 返回长度小于本次请求条数 |
| `{ list, total }`  | 累计收到的数据达到总数   |
| `{ list, noMore }` | `noMore` 为真            |

显式 `noMore` 优先，其次看非负 `total`。空页仍标记有更多时，自动追加暂停，用户可点击加载按钮继续。

## 用法二 · 手动完成请求

```tsx
import { useRef } from 'react';
import { Button, Text } from 'react-native';
import { ZPaging, type ZPagingRef } from 'react-native-z-paging';

type Order = { id: string; title: string };
type LoadOrders = (page: number, size: number) => Promise<{ list: Order[]; total: number }>;

export function Orders({ load }: { load: LoadOrders }) {
  const paging = useRef<ZPagingRef<Order>>(null);
  return (
    <ZPaging<Order>
      ref={paging}
      onQuery={async (page, size, done) => {
        const result = await load(page, size);
        await done.completeByTotal(result.list, result.total);
      }}
      renderTop={() => <Button title="重新加载" onPress={() => void paging.current?.reload()} />}
      renderItem={({ item }) => <Text>{item.title}</Text>}
    />
  );
}
```

`done` 只对本次请求生效，搜索条件变化后会丢弃迟到结果。旧式两参数回调仍可用 `paging.current?.complete(list)`，请返回完整的异步任务。

`reload()`、`refresh()` 和 `doLoadMore()` 等请求方法成功时返回 `{ totalList, noMore }`，失败时默认拒绝 Promise。需要读取结果时请用 `try/catch`。只由列表显示重试入口时可像上面一样用 `void` 触发。

## 用法三 · 自定义界面

```tsx
import { useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { ZPaging } from 'react-native-z-paging';

const names = ['松林', '山谷', '海岸', '草地'];

export function Search() {
  const [keyword, setKeyword] = useState('');
  return (
    <ZPaging
      queryKey={[keyword]}
      query={() => names.filter((name) => name.includes(keyword))}
      numColumns={2}
      renderTop={() => <TextInput placeholder="搜索" value={keyword} onChangeText={setKeyword} />}
      renderBottom={() => <Button title="清空搜索" onPress={() => setKeyword('')} />}
      ListHeaderComponent={<Text>目的地</Text>}
      renderLoading={() => <View style={{ height: 60, backgroundColor: '#eee' }} />}
      renderEmpty={() => <Text>没有匹配项</Text>}
      renderError={({ retry }) => <Button title="再试一次" onPress={retry} />}
      renderNoMore={() => <Text>已经到底啦</Text>}
      renderItem={({ item }) => <Text style={{ flex: 1 }}>{item}</Text>}
    />
  );
}
```

## 开发检查

```sh
pnpm check
pnpm bench
pnpm --dir example typecheck
pnpm --dir example export
pnpm pack
```

`pnpm check` 检查格式、Lint 和类型，分别运行 iOS 与 Android 组件测试，检查覆盖率，再生成 JavaScript 和类型声明。单独运行 `pnpm coverage` 后可打开 `coverage/combined/index.html`。`pnpm bench` 检查 1 万与 10 万条瀑布流数据的布局和窗口定位。新增源码文件后，请再次构建并在示例目录执行 `pnpm install`，使 `file:..` 依赖包含新文件。

原生端到端测试统一通过 `pnpm test:e2e` 运行。TypeScript 入口 `e2e/run.ts` 使用 [agent-device](https://github.com/callstack/agent-device) 0.22.23 的公开 SDK，需要 Node.js 22.18+。请先按[测试指南](docs/tests.md#原生端到端测试)把示例安装到本地专用模拟器，明确指定 `E2E_PLATFORM` 和 `E2E_DEVICE`。可用 `E2E_CASES` 复测指定场景。

接口设计参考 [z-paging 方法](https://z-paging.zxlee.cn/api/methods/main.html)、[插槽](https://z-paging.zxlee.cn/api/slot/main.html) 和 [React Native FlatList](https://reactnative.dev/docs/flatlist)。

[MIT](LICENSE)
