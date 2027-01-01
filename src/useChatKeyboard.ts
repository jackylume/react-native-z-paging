import { useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, Platform, type View, type KeyboardMetrics } from 'react-native';
import type { PagingConfig, PagingEvents } from './types.js';

export function useChatKeyboard<T>(
  options: PagingConfig & PagingEvents<T> & { chatMode?: boolean },
  toBottom: () => void,
): {
  host: React.RefObject<React.ComponentRef<typeof View> | null>;
  padding: number;
  listen: () => void;
  dismiss: () => void;
} {
  const host = useRef<React.ComponentRef<typeof View>>(null);
  const [padding, setPadding] = useState(0);
  const [revision, setRevision] = useState(0);
  const callbacks = useRef({ options, toBottom });
  const height = useRef(0);
  useLayoutEffect(() => {
    callbacks.current = { options, toBottom };
  });
  const { chatMode, autoAdjustPositionWhenChat = true, chatAdjustPositionOffset = 0 } = options;
  useLayoutEffect(() => {
    if (!chatMode) return;
    let sequence = 0;
    function change(metrics?: KeyboardMetrics | null) {
      const id = ++sequence;
      const before = height.current;
      height.current = metrics?.height ?? 0;
      const { options, toBottom } = callbacks.current;
      if (before !== height.current) options.onKeyboardHeightChange?.(height.current);
      if (!metrics?.height || !autoAdjustPositionWhenChat) setPadding(0);
      else {
        // 只补键盘遮住的部分，避免 Android 已缩小窗口后再次垫高。
        host.current?.measureInWindow((_x, y, _w, h) => {
          if (sequence === id)
            setPadding(Math.max(0, y + h - metrics.screenY + chatAdjustPositionOffset));
        });
      }
      if (!before && height.current > 0 && options.autoToBottomWhenChat) toBottom();
    }
    change(Keyboard.metrics?.());
    const shown = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow',
      (e) => change(e.endCoordinates),
    );
    const hidden = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => change(),
    );
    return () => {
      sequence++;
      shown.remove();
      hidden.remove();
    };
  }, [chatMode, autoAdjustPositionWhenChat, chatAdjustPositionOffset, revision]);
  return {
    host,
    padding,
    listen: () => setRevision((n) => n + 1),
    dismiss: () => {
      if (
        chatMode &&
        options.autoHideKeyboardWhenChat !== false &&
        (height.current || Keyboard.isVisible?.())
      ) {
        Keyboard.dismiss();
        options.onHideKeyboard?.();
      }
    },
  };
}
