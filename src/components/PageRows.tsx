import { Fragment, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { View, type FlatListProps } from 'react-native';
import { slot } from './slots.js';

export type PageRowsHandle = { top: (index: number) => number; start: () => number };
const separators = { highlight: () => {}, unhighlight: () => {}, updateProps: () => {} };

// 父级页面负责滚动。这里只渲染普通行，避免在同方向 ScrollView 中嵌套虚拟列表。
export function PageRows<T>({
  ref,
  items,
  renderItem,
  keyExtractor,
  numColumns = 1,
  columnWrapperStyle,
  style,
  contentContainerStyle,
  testID,
  header,
  footer,
  empty,
  onLayout,
  onContentSizeChange,
  ItemSeparatorComponent: Separator,
}: Partial<FlatListProps<T>> & {
  ref: Ref<PageRowsHandle>;
  items: T[];
  header: ReactNode;
  footer: ReactNode;
  empty: ReactNode;
}) {
  const origin = useRef(0);
  const tops = useRef<number[]>([]);
  useImperativeHandle(ref, () => ({
    top: (index) => origin.current + (tops.current[Math.floor(index / numColumns)] ?? 0),
    start: () => origin.current,
  }));
  return (
    <View
      testID={testID}
      style={[style, contentContainerStyle]}
      onLayout={(e) => {
        const { width, height, y } = e.nativeEvent.layout;
        origin.current = y;
        onLayout?.(e);
        onContentSizeChange?.(width, height);
      }}
    >
      {header}
      {empty}
      {Array.from({ length: Math.ceil(items.length / numColumns) }, (_, row) => {
        const start = row * numColumns;
        return (
          <Fragment key={keyExtractor?.(items[start], start) ?? start}>
            {Separator && row > 0 && slot(Separator)}
            <View
              style={numColumns > 1 ? [{ flexDirection: 'row' }, columnWrapperStyle] : null}
              onLayout={(e) => {
                tops.current[row] = e.nativeEvent.layout.y;
              }}
            >
              {items.slice(start, start + numColumns).map((item, i) => (
                <Fragment key={keyExtractor?.(item, start + i) ?? start + i}>
                  {renderItem?.({ item, index: start + i, separators })}
                </Fragment>
              ))}
            </View>
          </Fragment>
        );
      })}
      {footer}
    </View>
  );
}
