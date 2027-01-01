import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { vi } from 'vite-plus/test';

export const row = ({ item }: { item: string }) => <Text>{item}</Text>;
export const list = (id = 'list') => screen.getByTestId(id);
export const scrollData = (y: number, height = 1200, viewport = 400) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 360, height },
    layoutMeasurement: { width: 360, height: viewport },
  },
});
export const scroll = (y: number, height?: number, id = 'list') =>
  fireEvent.scroll(list(id), scrollData(y, height));

export function pending<T>() {
  let resolve!: (data: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

export const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
