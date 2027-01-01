import { createContext, useContext } from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export const DarkMode = createContext(false);

function Illustration({ error, dark }: { error: boolean; dark: boolean }) {
  const outline = dark ? '#8eaaa4' : '#9eb2ac';
  const paper = dark ? '#23322e' : '#eef4f1';
  return (
    <View
      style={styles.art}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.sheet, { backgroundColor: paper, borderColor: outline }]}>
        <View style={[styles.line, { backgroundColor: outline }]} />
        <View style={[styles.line, { width: 18, backgroundColor: outline }]} />
      </View>
      <View style={[styles.badge, { backgroundColor: error ? '#b44d39' : '#407765' }]}>
        {error ? <Text style={styles.mark}>!</Text> : <View style={styles.minus} />}
      </View>
    </View>
  );
}

export function Status({
  text,
  loading,
  onPress,
  image,
  style,
  illustration,
}: {
  text: string;
  loading?: boolean;
  onPress?: () => void;
  image?: ImageSourcePropType;
  illustration?: 'empty' | 'error';
  style?: StyleProp<ViewStyle>;
}) {
  const dark = useContext(DarkMode);
  const color = dark ? '#e3e9e5' : '#636968';
  const label = (
    <>
      {image ? (
        <Image style={styles.image} resizeMode="contain" source={image} />
      ) : (
        illustration && <Illustration error={illustration === 'error'} dark={dark} />
      )}
      {loading && <ActivityIndicator color={color} />}
      <Text style={[styles.text, { color }]}>{text}</Text>
    </>
  );
  const box = [styles.status, !!(image || illustration) && styles.stack, style];
  if (onPress)
    return (
      <Pressable accessibilityRole="button" style={box} onPress={onPress}>
        {label}
      </Pressable>
    );
  return <View style={box}>{label}</View>;
}
const styles = StyleSheet.create({
  status: {
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  stack: { flexDirection: 'column' },
  image: { width: 112, height: 100 },
  art: { width: 62, height: 62, alignItems: 'center' },
  sheet: {
    width: 44,
    height: 52,
    borderRadius: 8,
    borderWidth: 2,
    gap: 6,
    paddingTop: 12,
    paddingHorizontal: 7,
    transform: [{ rotate: '-8deg' }],
  },
  line: { height: 3, borderRadius: 2 },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 6,
    borderRadius: 11,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { color: 'white', fontSize: 14, fontWeight: '700' },
  minus: { backgroundColor: 'white', width: 10, height: 2, borderRadius: 1 },
  text: { fontSize: 14, textAlign: 'center' },
});
