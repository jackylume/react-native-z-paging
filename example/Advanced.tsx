import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ZPaging, type ZPagingRef } from 'react-native-z-paging';
import { products, wait } from './data';

const entries = Array.from({ length: 240 }, (_, i) => i + 1);
const history = Array.from({ length: 1000 }, (_, i) => ({
  id: 1000 - i,
  text: '营地消息 ' + (1000 - i),
}));
type Message = (typeof history)[number];

function messageHeight(item: Message) {
  return item.text.includes('\n') ? 96 : 64;
}

function Action({ title, press }: { title: string; press: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={press} style={styles.action}>
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
}

function Archive({ back }: { back: () => void }) {
  const ref = useRef<ZPagingRef<Message>>(null);
  const layouts = useRef<{ index: number; length: number; offset: number }[]>([]);
  const [selected, select] = useState<number>();
  const [busy, setBusy] = useState(false);
  async function reply() {
    const list = ref.current!;
    const id = list.getState().totalList[0].id + 1;
    setBusy(true);
    list.addChatRecordData({ id, text: '正在输入…' }, false);
    for (const text of [
      '到达营地',
      '到达营地，正在搭帐篷。',
      '到达营地，正在搭帐篷。\n晚餐七点开始。',
    ]) {
      await wait();
      if (!ref.current) return;
      ref.current.updateItem(0, { id, text });
    }
    setBusy(false);
  }
  return (
    <ZPaging
      ref={ref}
      chatMode
      localData={history}
      pageSize={600}
      keyExtractor={(item) => String(item.id)}
      onListChange={(messages) => {
        let offset = 0;
        layouts.current = messages.map((message, index) => {
          const length = messageHeight(message);
          const layout = { index, length, offset };
          offset += length;
          return layout;
        });
      }}
      getItemLayout={(_, index) => layouts.current[index]}
      onItemPress={(item) => select(item.id)}
      renderTop={() => (
        <>
          <View style={styles.bar}>
            <Action title="返回记录" press={back} />
            <Action title="定位历史" press={() => ref.current?.scrollIntoViewById('750')} />
            <Action
              title={busy ? '回复中…' : '模拟回复'}
              press={() => {
                if (!busy) void reply();
              }}
            />
            <Action title="到最新" press={() => ref.current?.scrollToBottom(false)} />
          </View>
          <Text style={styles.note} testID="reading-position">
            {selected ? '已选消息 ' + selected : '点选一条消息，试试在阅读时接收回复'}
          </Text>
        </>
      )}
      renderItem={({ item }) => (
        <View style={[styles.message, { height: messageHeight(item) }]}>
          <Text style={styles.title}>{item.text}</Text>
        </View>
      )}
    />
  );
}

export function Advanced() {
  const [popup, setPopup] = useState(false);
  const [chat, setChat] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const requests = useRef(0);
  if (chat) return <Archive back={() => setChat(false)} />;
  return (
    <>
      <ZPaging
        localData={entries}
        pageSize={entries.length}
        keyExtractor={String}
        showBackToTop
        windowSize={5}
        stickyHeaderIndices={[0]}
        ListHeaderComponent={
          <View style={styles.bar}>
            <Action title="装备弹窗" press={() => setPopup(true)} />
            <Action
              title={expanded ? '收起详情' : '展开详情'}
              press={() => setExpanded(!expanded)}
            />
            <Action title="长聊天" press={() => setChat(true)} />
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.record}>
            <Text style={styles.title}>路线记录 {item}</Text>
            {expanded && (
              <Text style={styles.detail}>
                {item % 2 ? '沿着湖边小径，到达营地。' : '林间步道向北延伸。\n经过木桥，继续向前。'}
              </Text>
            )}
          </View>
        )}
      />
      {popup && (
        <Modal transparent onRequestClose={() => setPopup(false)}>
          <View style={styles.shade}>
            <View style={styles.sheet}>
              <View style={styles.bar}>
                <Text style={styles.title}>随行装备</Text>
                <Action title="关闭弹窗" press={() => setPopup(false)} />
              </View>
              <ZPaging<string>
                query={async () => {
                  const count = ++requests.current;
                  await wait();
                  return products.map((product) => product.name + ' · 第 ' + count + ' 次加载');
                }}
                keyExtractor={(item) => item}
                renderItem={({ item }) => <Text style={styles.record}>{item}</Text>}
              />
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#edf3ef',
    paddingHorizontal: 8,
  },
  action: { justifyContent: 'center', minHeight: 46, paddingHorizontal: 6 },
  link: { color: '#15634d', fontSize: 14, fontWeight: '600' },
  note: { padding: 12, textAlign: 'center', color: '#63756e' },
  title: { fontSize: 16, fontWeight: '600', color: '#18372f' },
  message: {
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#d3ded7',
  },
  detail: { marginTop: 8, lineHeight: 23, color: '#63756e' },
  record: {
    marginHorizontal: 18,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#d3ded7',
  },
  shade: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0d201777' },
  sheet: {
    height: 360,
    maxHeight: '80%',
    backgroundColor: 'white',
    borderRadius: 16,
    overflow: 'hidden',
  },
});
