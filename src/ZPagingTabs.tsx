import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { usePagingConfig } from './config.js';
import { Animated, type FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

export type ZPagingTab = {
  key: string;
  title: string;
  render: () => ReactElement;
};

export type ZPagingTabsProps = {
  tabs: readonly ZPagingTab[];
  renderHeader?: () => ReactElement;
};

type TabState = {
  active: boolean;
  headerHeight: number;
  viewportHeight: number;
  collapsed: RefObject<number>;
  scroll: (y: number) => void;
};

const TabContext = createContext<TabState | null>(null);
const barHeight = 48;

export function useTabScroll<T>(
  list: RefObject<FlatList<T> | null>,
  offsetRef: RefObject<number>,
  inset: number,
) {
  const tab = useContext(TabContext);
  const { active, headerHeight = 0, collapsed } = tab ?? {};

  useLayoutEffect(() => {
    if (!active || !collapsed) return;
    // 共享头部未完全收起时各页对齐，收起后保留各页自己的深层滚动位置。
    const y =
      collapsed.current < headerHeight
        ? collapsed.current
        : Math.max(headerHeight, offsetRef.current);
    if (y !== offsetRef.current) {
      offsetRef.current = y;
      list.current?.scrollToOffset({ offset: y + inset, animated: false });
    }
  }, [active, headerHeight, collapsed, list, offsetRef, inset]);

  if (!tab) return null;
  return {
    active: tab.active,
    inset: headerHeight + barHeight,
    minHeight: tab.viewportHeight + headerHeight,
    scroll: tab.scroll,
  };
}

export function ZPagingTabs({ tabs, renderHeader }: ZPagingTabsProps) {
  const { dark } = usePagingConfig({});
  const [history, setHistory] = useState<string[]>([]);
  const selected = tabs.findIndex((tab) => tab.key === history[0]);
  const index = Math.max(0, selected);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const collapsed = useRef(0);
  const [translateY] = useState(() => new Animated.Value(0));
  const start = useRef({ x: 0, y: 0 });
  const scroll = (y: number, height = headerHeight) => {
    const next = Math.min(height, Math.max(0, y));
    if (collapsed.current === next) return;
    collapsed.current = next;
    translateY.setValue(-next);
  };
  const select = (key: string) => {
    setHistory((previous) => [key, ...previous.filter((id) => id !== key)]);
  };

  return (
    <View
      style={styles.container}
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      onStartShouldSetResponderCapture={({ nativeEvent }) => {
        start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
        return false;
      }}
      onMoveShouldSetResponderCapture={({ nativeEvent }) =>
        nativeEvent.touches.length === 1 &&
        Math.abs(nativeEvent.pageX - start.current.x) >
          Math.max(12, Math.abs(nativeEvent.pageY - start.current.y) * 2)
      }
      onResponderRelease={({ nativeEvent }) => {
        const distance = nativeEvent.pageX - start.current.x;
        const next = tabs[index - Math.sign(distance)];
        if (next && Math.abs(distance) >= 48) select(next.key);
      }}
    >
      {tabs.map((tab, i) => {
        const active = index === i;
        if (i !== 0 && !active && !history.includes(tab.key)) return null;
        return (
          <View
            key={tab.key}
            style={[StyleSheet.absoluteFill, !active && styles.hidden]}
            pointerEvents={active ? 'auto' : 'none'}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
          >
            <TabContext value={{ active, headerHeight, viewportHeight, collapsed, scroll }}>
              {tab.render()}
            </TabContext>
          </View>
        );
      })}
      <Animated.View style={[styles.header, dark && styles.dark, { transform: [{ translateY }] }]}>
        <View
          onLayout={(event) => {
            const height = event.nativeEvent.layout.height;
            const pinned = headerHeight > 0 && collapsed.current === headerHeight;
            scroll(pinned ? height : collapsed.current, height);
            setHeaderHeight(height);
          }}
        >
          {renderHeader?.()}
        </View>
        <View style={styles.bar} accessibilityRole="tablist">
          {tabs.map((tab, i) => (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === index }}
              style={[styles.tab, i === index && styles.selected]}
              onPress={() => select(tab.key)}
            >
              <Text
                style={[
                  styles.label,
                  dark && styles.darkLabel,
                  i === index && (dark ? styles.darkActive : styles.active),
                ]}
              >
                {tab.title}
              </Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  hidden: { opacity: 0 },
  header: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'white' },
  dark: { backgroundColor: '#121817' },
  darkLabel: { color: '#d5dfdb' },
  darkActive: { color: '#81dfbf', fontWeight: '700' },
  bar: { flexDirection: 'row', height: barHeight },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: '#eceeed',
  },
  selected: { borderBottomColor: '#15634d' },
  label: { fontSize: 15, color: '#656c69' },
  active: { color: '#15634d', fontWeight: '700' },
});
