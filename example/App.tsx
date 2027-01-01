import { useRef, useState, type ComponentRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Image,
  ImageBackground,
  Keyboard,
  ScrollView,
  RefreshControl,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context';
import { ZPaging, ZPagingProvider, ZPagingTabs, type ZPagingRef } from 'react-native-z-paging';
import { messages, products, wait, type Message, type Product } from './data';
import { Advanced } from './Advanced';

const ink = '#18372f';
const green = '#15634d';
const muted = '#63756e';
const lake = require('./assets/lake.jpg');

function Button({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [s.button, pressed && { opacity: 0.6 }]}
      onPress={onPress}
    >
      <Text style={s.action}>{title}</Text>
    </Pressable>
  );
}

function Cover({ title, note }: { title: string; note: string }) {
  return (
    <ImageBackground source={lake} imageStyle={{ width: '100%', height: '100%' }} style={s.cover}>
      <View style={s.shade}>
        <Text style={s.kicker}>山野集 / WEEKEND CAMP</Text>
        <Text style={s.title}>{title}</Text>
        <Text style={s.note}>{note}</Text>
      </View>
    </ImageBackground>
  );
}

function ProductRow({ item, index }: { item: Product; index: number }) {
  return (
    <View style={s.row}>
      <Image style={s.thumb} source={item.image} />
      <View style={s.fill}>
        <Text style={s.caption}>
          {String(index + 1).padStart(2, '0')} / {item.category}
        </Text>
        <Text style={s.name}>{item.name}</Text>
      </View>
      <Text style={s.price}>¥{item.price}</Text>
    </View>
  );
}

function Catalog() {
  const [keyword, setKeyword] = useState('');
  const ref = useRef<ZPagingRef<Product>>(null);
  const fail = useRef(false);
  const search = keyword.trim();
  return (
    <ZPaging<Product>
      ref={ref}
      pageSize={4}
      onEndReachedThreshold={0.05}
      keyboardShouldPersistTaps="handled"
      cacheKey="catalog"
      cacheMode="always"
      callNetworkReject={false}
      refreshCompleteDelay={450}
      refreshVibrate
      autoCleanListWhenReload={false}
      queryKey={[search]}
      showBackToTop
      backToTopThreshold={200}
      query={async ({ pageNo, pageSize }) => {
        const shouldFail = fail.current;
        fail.current = false;
        await wait();
        if (shouldFail) throw new Error('模拟请求失败');
        const rows = products.filter((p) => (p.name + p.category).includes(search));
        const start = (pageNo - 1) * pageSize;
        return { list: rows.slice(start, start + pageSize), total: rows.length };
      }}
      renderTop={() => (
        <View style={s.toolbar}>
          <TextInput
            accessibilityLabel="搜索装备"
            style={s.input}
            placeholder="搜索装备或分类"
            placeholderTextColor={muted}
            clearButtonMode="while-editing"
            value={keyword}
            onChangeText={setKeyword}
          />
          <Button title="刷新" onPress={() => void ref.current?.refresh()} />
          <Button
            title="模拟失败"
            onPress={() => {
              fail.current = true;
              void ref.current?.reload().then(() => {
                // 首屏请求进行中时 reload 会复用它，标记未被消费才需单独发起请求。
                if (fail.current) void ref.current?.reload();
              });
            }}
          />
        </View>
      )}
      renderRefresh={({ status, progress }) => (
        <View style={s.pull}>
          <Text style={[s.arrow, { transform: [{ rotate: `${progress * 180}deg` }] }]}>↓</Text>
          <Text style={s.action}>
            {
              {
                pulling: '下拉刷新',
                ready: '松手刷新，继续下拉进入二楼',
                refreshing: '正在更新装备…',
                complete: '装备清单已更新',
                secondFloor: '松手进入二楼',
              }[status]
            }
          </Text>
        </View>
      )}
      renderSecondFloor={({ close }) => (
        <ImageBackground
          source={lake}
          imageStyle={{ width: '100%', height: '100%' }}
          style={s.fill}
        >
          <SafeAreaView style={s.floor}>
            <Text style={s.kicker}>二楼 / WEEKEND CAMP</Text>
            <Text style={s.title}>下一站，湖畔营地</Text>
            <Button title="回到装备清单" onPress={close} />
          </SafeAreaView>
        </ImageBackground>
      )}
      renderHeader={({ total }) => {
        if (search) return total ? <Text style={s.summary}>搜索结果 · {total} 件</Text> : null;
        return <Cover title="周末装备清单" note="每页 4 件，滑到底部加载更多 · 下拉进入二楼" />;
      }}
      renderLoading={() => (
        <View style={s.skeleton}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={s.placeholder} />
          ))}
        </View>
      )}
      renderError={({ retry }) => (
        <View style={s.warning}>
          <Text style={s.action}>请求失败，已模拟离线</Text>
          <Button title="点击重试" onPress={retry} />
        </View>
      )}
      renderEmpty={() => (
        <View style={[s.toolbar, { justifyContent: 'center', flexWrap: 'wrap' }]}>
          <Text style={s.caption}>没有匹配的装备</Text>
          <Button
            title="清空搜索"
            onPress={() => {
              Keyboard.dismiss();
              setKeyword('');
            }}
          />
        </View>
      )}
      keyExtractor={(item) => item.name}
      renderItem={ProductRow}
    />
  );
}

function Waterfall() {
  return (
    <ZPaging
      localData={products}
      pageSize={6}
      masonry
      numColumns={2}
      showBackToTop
      contentContainerStyle={{ padding: 10 }}
      keyExtractor={(item) => item.name}
      estimatedItemHeight={252}
      renderItem={({ item, index }) => (
        <View style={s.tile}>
          <View style={{ width: '100%', aspectRatio: [0.88, 1.18, 1][index % 3] }}>
            <Image style={s.photo} source={item.image} />
          </View>
          <Text style={s.name}>{item.name}</Text>
          <Text style={s.caption}>
            {item.category} / ¥{item.price}
          </Text>
        </View>
      )}
    />
  );
}

function LinkedTabs() {
  return (
    <ZPagingTabs
      renderHeader={() => <Cover title="发现好物" note="上滑吸顶，左右滑动切换独立列表" />}
      tabs={['推荐', '价格从低', '价格从高'].map((title, sort) => ({
        key: title,
        title,
        render: () => (
          <ZPaging<Product>
            pageSize={4}
            onQuery={async (pageNo, size, done) => {
              await wait();
              const rows = [...products];
              if (sort) rows.sort((a, b) => (sort === 1 ? a.price - b.price : b.price - a.price));
              const start = (pageNo - 1) * size;
              await done.completeByTotal(rows.slice(start, start + size), rows.length);
            }}
            keyExtractor={(item) => item.name}
            renderItem={ProductRow}
          />
        ),
      }))}
    />
  );
}

function Chat() {
  const ref = useRef<ZPagingRef<Message>>(null);
  const [text, setText] = useState('');
  function send() {
    if (!text.trim()) return;
    ref.current?.addChatRecordData({ id: Date.now(), text: text.trim(), mine: true });
    setText('');
  }
  return (
    <ZPaging<Message>
      ref={ref}
      chatMode
      autoToBottomWhenChat
      pageSize={8}
      noMoreText="已到最早的消息"
      loadMoreText="查看更早的消息"
      localData={messages}
      keyExtractor={(item) => String(item.id)}
      style={{ backgroundColor: '#f4f6f3' }}
      renderItem={({ item }) => (
        <View style={[s.bubble, item.mine && s.mine]}>
          <Text style={{ color: item.mine ? '#fff' : ink, fontSize: 16 }}>{item.text}</Text>
        </View>
      )}
      renderBottom={() => (
        <View style={s.toolbar}>
          <TextInput
            style={s.input}
            accessibilityLabel="输入消息"
            value={text}
            onChangeText={setText}
            placeholder="聊聊周末的计划"
            placeholderTextColor={muted}
            onSubmitEditing={send}
          />
          <Button title="发送" onPress={send} />
        </View>
      )}
    />
  );
}

type Task = { id: number; label: string; done: boolean };
const tasks = products.map(({ name }, id) => ({ id, label: name, done: false }));

function Checklist() {
  const list = useRef<ZPagingRef<Task>>(null);
  const [count, setCount] = useState(0);
  const [en, setEn] = useState(false);
  const [dark, setDark] = useState(false);
  const color = dark ? '#ecf7f1' : ink;
  function add() {
    const id = Date.now();
    list.current?.addDataFromTop({ id, label: '补给清单 · ' + (count + 1), done: false });
    void list.current?.updateCache();
  }
  return (
    <ZPaging<Task>
      ref={list}
      cacheKey="checklist"
      cacheMode="restore"
      query={() => ({ list: tasks, noMore: true })}
      theme={dark ? 'dark' : 'light'}
      locale={en ? 'en' : 'zh-Hans'}
      onListChange={(list) => setCount(list.length)}
      keyExtractor={(task) => String(task.id)}
      renderTop={() => (
        <>
          <View style={s.toolbar}>
            <Button title="添加" onPress={add} />
            <Button title="重置" onPress={() => void list.current?.reload()} />
            <Button title={dark ? '浅色' : '深色'} onPress={() => setDark(!dark)} />
            <Button title={en ? '中文' : 'EN'} onPress={() => setEn(!en)} />
          </View>
          <Text style={s.help}>出发清单 · {count} 项　勾选或删除后，重启仍会保留</Text>
        </>
      )}
      renderItem={({ item, index }) => (
        <View style={s.checkRow}>
          <Pressable
            style={s.fill}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.done }}
            onPress={() => {
              list.current?.updateItem(index, { ...item, done: !item.done });
              void list.current?.updateCache();
            }}
          >
            <Text
              style={{
                color,
                fontSize: 16,
                textDecorationLine: item.done ? 'line-through' : 'none',
              }}
            >
              {item.done ? '☑' : '□'}　{item.label}
            </Text>
          </Pressable>
          <Button
            title="删除"
            onPress={() => {
              list.current?.removeItem(index);
              void list.current?.updateCache();
            }}
          />
        </View>
      )}
    />
  );
}

function PageScroll() {
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const list = useRef<ZPagingRef<Product>>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updates, setUpdates] = useState(0);
  async function refresh() {
    setRefreshing(true);
    await wait();
    await list.current?.reload();
    setUpdates((n) => n + 1);
    setRefreshing(false);
  }
  return (
    <ScrollView
      ref={page}
      scrollEventThrottle={16}
      onScroll={(e) => list.current?.onPageScroll(e)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      <Cover title="周末特选" note={'下拉刷新，滑到底部追加 · 已更新 ' + updates + ' 次'} />
      <ZPaging<Product>
        usePageScroll
        ref={list}
        pageScrollRef={page}
        localData={products}
        pageSize={4}
        renderItem={ProductRow}
        keyExtractor={(item) => item.name}
      />
    </ScrollView>
  );
}

function PullOnly() {
  const [updates, setUpdates] = useState(0);
  return (
    <ZPaging
      refresherOnly
      refreshThreshold={55}
      refreshCompleteDelay={600}
      onRefresh={async () => {
        await wait();
        setUpdates((n) => n + 1);
      }}
    >
      <Cover title="营地手记" note="试试下拉，刷新这张卡片" />
      <Text style={s.help}>已更新 {updates} 次 · 无分页数据源</Text>
    </ZPaging>
  );
}

const entries = Array.from({ length: 10000 }, (_, i) => i + 1);
function LongList() {
  const list = useRef<ZPagingRef<number>>(null);
  return (
    <ZPaging<number>
      ref={list}
      localData={entries}
      pageSize={entries.length}
      showBackToTop
      getItemLayout={(_, index) => ({ length: 64, offset: 64 * index, index })}
      keyExtractor={(n) => String(n)}
      renderTop={() => (
        <View style={s.toolbar}>
          <Button
            title="第 5000 条"
            onPress={() => list.current?.scrollToIndex({ index: 4999, animated: false })}
          />
          <Button title="到末尾" onPress={() => list.current?.scrollToBottom(false)} />
        </View>
      )}
      renderItem={({ item }) => (
        <View style={s.checkRow}>
          <Text style={s.name}>营地记录　#{item}</Text>
        </View>
      )}
    />
  );
}

const modes = {
  清单: Checklist,
  整页滚动: PageScroll,
  纯刷新: PullOnly,
  万条数据: LongList,
  进阶: Advanced,
};
function More() {
  const [mode, setMode] = useState<keyof typeof modes>('清单');
  const Demo = modes[mode];
  return (
    <ZPaging
      layoutOnly
      renderTop={() => (
        <View style={s.toolbar}>
          {(Object.keys(modes) as Array<keyof typeof modes>).map((name) => (
            <Pressable
              key={name}
              style={[s.option, mode === name && s.tinted]}
              onPress={() => setMode(name)}
            >
              <Text style={s.action}>{name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    >
      <Demo />
    </ZPaging>
  );
}

const scenes = { 分页: Catalog, 瀑布流: Waterfall, 联动吸顶: LinkedTabs, 聊天: Chat, 更多: More };

export default function App() {
  const [scene, setScene] = useState<keyof typeof scenes>('分页');
  const Scene = scenes[scene];
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <SafeAreaView style={s.app}>
        <StatusBar barStyle="dark-content" />
        <View style={s.frame}>
          <View style={s.brand}>
            <Text style={s.logo}>ZPaging</Text>
            <Text style={s.caption}>React Native / 2.0.1</Text>
          </View>
          <View style={s.nav} accessibilityRole="tablist">
            {(Object.keys(scenes) as Array<keyof typeof scenes>).map((name) => (
              <Pressable
                key={name}
                style={[s.option, name === scene && s.selected]}
                accessibilityRole="tab"
                accessibilityState={{ selected: name === scene }}
                onPress={() => setScene(name)}
              >
                <Text style={[s.action, name === scene && { color: '#fff' }]}>{name}</Text>
              </Pressable>
            ))}
          </View>
          <ZPagingProvider
            value={
              scene === '更多'
                ? { storage: AsyncStorage }
                : { storage: AsyncStorage, noMoreText: '已看完全部装备' }
            }
          >
            <Scene />
          </ZPagingProvider>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  tinted: { backgroundColor: '#e5f1e9' },
  checkRow: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#d3ded7',
  },
  help: { marginHorizontal: 18, marginVertical: 12, color: muted, fontSize: 13, lineHeight: 19 },
  app: { flex: 1, backgroundColor: '#edf1ed', alignItems: 'center' },
  frame: { width: '100%', maxWidth: 640, flex: 1, backgroundColor: '#fff' },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  logo: { fontSize: 26, letterSpacing: -1, color: ink, fontWeight: '900' },
  nav: {
    flexDirection: 'row',
    backgroundColor: '#edf3ef',
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 14,
    padding: 4,
  },
  option: {
    flex: 1,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  selected: { backgroundColor: green },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 4,
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#f3f5f3',
    color: ink,
    fontSize: 15,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 10,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#e5f1e9',
    justifyContent: 'center',
  },
  action: { color: green, fontWeight: '600', fontSize: 14 },
  cover: {
    height: 178,
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: ink,
  },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0a211c5c', padding: 18, gap: 8 },
  title: { fontWeight: '800', fontSize: 26, color: '#fff' },
  kicker: { fontWeight: '700', color: '#fff', letterSpacing: 1.4, fontSize: 11 },
  note: { color: 'white', fontSize: 13, lineHeight: 19 },
  summary: { paddingLeft: 20, color: ink, fontSize: 17, paddingVertical: 8, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
    marginHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e9e4',
  },
  thumb: { width: 94, height: 94, borderRadius: 14, backgroundColor: '#f2f2ee' },
  caption: { fontSize: 13, color: muted, fontWeight: '500' },
  name: { fontSize: 16, color: ink, fontWeight: '700', marginVertical: 6 },
  price: { fontSize: 17, color: green, fontWeight: '700' },
  skeleton: { padding: 18, gap: 16 },
  placeholder: { height: 104, borderRadius: 14, backgroundColor: '#f0f4f0' },
  warning: { padding: 20, gap: 16, alignItems: 'center' },
  pull: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  arrow: { fontSize: 20, color: green },
  floor: {
    flex: 1,
    backgroundColor: '#0d201777',
    gap: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: { margin: 6, paddingBottom: 8 },
  photo: { width: '100%', height: '100%', borderRadius: 14 },
  bubble: {
    backgroundColor: '#fff',
    borderRadius: 16,
    alignSelf: 'flex-start',
    maxWidth: '82%',
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 7,
  },
  mine: { backgroundColor: green, alignSelf: 'flex-end' },
});
