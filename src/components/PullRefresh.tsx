import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Animated,
  Dimensions,
  type FlatList,
  type FlatListProps,
  type GestureResponderEvent,
  Modal,
  Platform,
  StyleSheet,
  Vibration,
  View,
  type ViewProps,
} from 'react-native';
import type { PagingText, RefreshState, ZPagingProps } from '../types.js';
import { Status } from './Status.js';

type PullOptions<T> = {
  list: RefObject<FlatList<T> | null>;
  offset: RefObject<number>;
  enabled: boolean;
  refreshing: boolean;
  completed?: { success: boolean };
  pull: () => void;
  options: ZPagingProps<T> & PagingText;
  onSize: (width: number, height: number) => void;
};

export function usePullRefresh<T>({
  list,
  offset,
  enabled,
  refreshing,
  completed,
  pull,
  options: p,
  onSize,
}: PullOptions<T>) {
  const [height] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(0));
  const [distance, setDistance] = useState(0);
  const [lastHidden, hideComplete] = useState<typeof completed>();
  const [open, setOpen] = useState(false);
  const [customHeight, setHeight] = useState<number>();
  const [viewport, setViewport] = useState(() => Dimensions.get('window').height);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const allowed = useRef(true);
  const value = useRef(0);
  const threshold = Math.max(1, customHeight ?? p.refreshThreshold ?? 64);
  const second = Math.max(threshold + 1, p.secondFloorThreshold ?? 140);
  const rate = Math.max(0.01, p.refreshPullRate ?? 0.5);
  const out = Math.min(1, Math.max(0.01, 1 - (p.refreshOutRate ?? 0)));
  const duration = p.refreshDuration ?? 180;
  const delay = p.refreshCompleteDelay ?? (p.renderRefreshComplete ? 400 : 0);
  const floor = !!((p.renderSecondFloor && p.showSecondFloor !== false) || p.onSecondFloorChange);
  const max = floor ? second + 20 : threshold + 26;
  const inset =
    enabled && Platform.OS === 'android'
      ? Math.ceil((threshold + (max - threshold) / out) / rate)
      : 0;
  const complete =
    enabled && !!completed?.success && completed !== lastHidden && delay > 0 && !refreshing;
  const pulled = refreshing || complete ? threshold : distance;
  const status: RefreshState['status'] = refreshing
    ? 'refreshing'
    : complete
      ? 'complete'
      : floor && distance >= second
        ? 'secondFloor'
        : distance >= threshold
          ? 'ready'
          : 'pulling';
  const previous = useRef({ status, completed });
  const callbacks = useRef(p);
  useEffect(() => {
    callbacks.current = p;
  });
  useEffect(() => {
    if (!completed?.success || !delay) return;
    const id = setTimeout(() => hideComplete(completed), delay);
    return () => clearTimeout(id);
  }, [completed, delay]);
  useEffect(() => {
    const before = previous.current;
    previous.current = { status, completed };
    const restored =
      status === 'pulling' &&
      (before.status === 'complete' ||
        before.status === 'refreshing' ||
        (completed && before.completed !== completed));
    // 同步本地切片也会在请求发起时通知 refreshing，避免批量渲染时漏掉该状态。
    if (status !== 'refreshing' && (before.status !== status || restored))
      callbacks.current.onRefreshStatusChange?.(status);
    if (restored) callbacks.current.onRestore?.();
  }, [status, completed]);

  function damp(pixels: number) {
    const delta = Math.max(0, pixels) * rate;
    return Math.min(max, delta <= threshold ? delta : threshold + (delta - threshold) * out);
  }
  function move(delta: number) {
    if (!allowed.current) return;
    const d = damp(delta);
    if (p.refreshVibrate && value.current < threshold && d >= threshold && Platform.OS !== 'web')
      Vibration.vibrate(12);
    value.current = d;
    setDistance(d);
    p.onRefreshTouchMove?.(d);
  }
  function close() {
    if (!open) return;
    setOpen(false);
    p.onSecondFloorChange?.(false);
  }
  function release(d: number) {
    value.current = 0;
    setDistance(0);
    origin.current = null;
    p.onRefreshTouchEnd?.(d);
    if (refreshing || complete) return;
    if (floor && d >= second) {
      p.onSecondFloorChange?.(true);
      setOpen(true);
      if (p.renderSecondFloor && p.showSecondFloor !== false) {
        slide.setValue(0);
        Animated.timing(slide, {
          toValue: 1,
          duration: p.secondFloorDuration ?? 220,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }
    } else if (d >= threshold) pull();
  }

  useEffect(() => {
    if (!enabled || inset) return;
    if (distance) {
      height.setValue(distance);
      return;
    }
    const animation = Animated.timing(height, {
      toValue: refreshing || complete ? threshold : 0,
      duration: refreshing || complete ? duration : (p.refreshCompleteDuration ?? duration),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [
    enabled,
    inset,
    distance,
    height,
    refreshing,
    complete,
    threshold,
    duration,
    p.refreshCompleteDuration,
  ]);

  const bounceDuration =
    refreshing || complete ? duration : (p.refreshCompleteDuration ?? duration);
  useEffect(() => {
    // 同步切片可能在同一次渲染中开始并结束，需要根据完成标记复位。
    if (inset && (refreshing || complete || offset.current < 0)) {
      list.current?.scrollToOffset({
        offset: inset - (refreshing || complete ? threshold : 0),
        animated: bounceDuration > 0,
      });
    }
  }, [inset, refreshing, complete, completed, list, offset, threshold, bounceDuration]);

  const state = { distance: pulled, progress: Math.min(1, pulled / threshold), status };
  const label = {
    pulling: p.pullText,
    ready: p.releaseText,
    refreshing: p.refreshingText,
    complete: p.refreshCompleteText,
    secondFloor: p.secondFloorText,
  };
  const indicator = !enabled ? null : status === 'complete' && p.renderRefreshComplete ? (
    p.renderRefreshComplete()
  ) : status === 'secondFloor' && p.renderSecondFloorHint ? (
    p.renderSecondFloorHint()
  ) : p.renderRefresh ? (
    p.renderRefresh(state)
  ) : (
    <Status loading={refreshing} text={label[status]} />
  );
  const modal = open && p.showSecondFloor !== false && p.renderSecondFloor && (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <Animated.View
        style={{
          flex: 1,
          transform: [
            {
              translateY: slide.interpolate({
                inputRange: [0, 1],
                outputRange: [Dimensions.get('window').height, 0],
              }),
            },
          ],
        }}
      >
        {p.renderSecondFloor({ close })}
      </Animated.View>
    </Modal>
  );
  const hidden = {
    accessibilityElementsHidden: !pulled,
    importantForAccessibility: !pulled ? 'no-hide-descendants' : 'auto',
  } as const;

  // Android 预留顶部区域，利用原生 ScrollView 的拖动距离，避免和子列表抢手势。
  const native: Partial<FlatListProps<T>> = {
    contentOffset: { x: 0, y: inset },
    overScrollMode: 'never',
    onContentSizeChange(width, height) {
      if (!dragging.current && !refreshing && !complete && offset.current <= 0) {
        list.current?.scrollToOffset({ offset: inset, animated: false });
      }
      onSize(width, height);
    },
    onScrollBeginDrag(event) {
      dragging.current = !refreshing && !complete && event.nativeEvent.contentOffset.y <= inset + 1;
      if (dragging.current) p.onRefreshTouchStart?.(origin.current?.y ?? 0);
      p.onScrollBeginDrag?.(event);
    },
    onScrollEndDrag(event) {
      const y = event.nativeEvent.contentOffset.y;
      const d = dragging.current && allowed.current ? damp(inset - y) : 0;
      if (dragging.current) release(d);
      dragging.current = false;
      if (y < inset) {
        const ready = d >= threshold && (!floor || d < second);
        list.current?.scrollToOffset({
          offset: inset - (ready ? threshold : 0),
          animated: duration > 0,
        });
      }
      p.onScrollEndDrag?.(event);
    },
    onMomentumScrollEnd(event) {
      if (!refreshing && !complete && event.nativeEvent.contentOffset.y < inset - 1) {
        list.current?.scrollToOffset({ offset: inset, animated: duration > 0 });
      }
      p.onMomentumScrollEnd?.(event);
    },
  };

  function singleTouch({ nativeEvent }: GestureResponderEvent) {
    if (nativeEvent.touches.length === 1) return true;
    allowed.current = false;
    origin.current = null;
    value.current = 0;
    setDistance(0);
    return false;
  }
  function start(event: GestureResponderEvent) {
    if (!singleTouch(event)) return false;
    const { pageX: x, pageY: y } = event.nativeEvent;
    allowed.current = true;
    origin.current = !refreshing && !complete && offset.current <= 1 ? { x, y } : null;
    return false;
  }
  function checkAngle({ nativeEvent: e }: GestureResponderEvent) {
    if (!origin.current || offset.current > 1 || e.touches.length !== 1) return false;
    const dy = e.pageY - origin.current.y;
    const angle = (Math.atan2(Math.abs(e.pageX - origin.current.x), dy) * 180) / Math.PI;
    return dy > 6 && angle <= (p.refreshMaxAngle ?? 45);
  }
  function drag(event: GestureResponderEvent) {
    if (singleTouch(event) && origin.current) move(event.nativeEvent.pageY - origin.current.y);
  }
  const handlers: ViewProps = inset
    ? {
        onLayout: (e) => setViewport(e.nativeEvent.layout.height),
        onStartShouldSetResponderCapture: start,
        onMoveShouldSetResponderCapture(e) {
          if (singleTouch(e) && origin.current && e.nativeEvent.pageY - origin.current.y > 6)
            allowed.current = checkAngle(e);
          return false;
        },
      }
    : {
        onStartShouldSetResponderCapture: start,
        onMoveShouldSetResponderCapture: checkAngle,
        onResponderGrant(event) {
          if (origin.current) p.onRefreshTouchStart?.(origin.current.y);
          drag(event);
        },
        onResponderStart: singleTouch,
        onResponderMove: drag,
        onResponderTerminationRequest: () => false,
        onResponderTerminate: () => release(0),
        onResponderRelease: () => release(value.current),
      };
  return {
    close,
    setHeight,
    inset,
    modal,
    handlers,
    complete,
    minHeight: viewport + inset,
    onScroll(y: number) {
      if (inset && dragging.current) move(-y);
    },
    listProps: inset ? native : { bounces: false },
    header: inset ? (
      <View style={{ height: inset, justifyContent: 'flex-end' }} {...hidden}>
        <View style={{ height: Math.max(threshold, distance / rate), justifyContent: 'center' }}>
          {indicator}
        </View>
      </View>
    ) : null,
    overlay: !inset && (
      <Animated.View style={[styles.indicator, { height }]} {...hidden}>
        {indicator}
      </Animated.View>
    ),
  };
}

const styles = StyleSheet.create({ indicator: { overflow: 'hidden', justifyContent: 'center' } });
