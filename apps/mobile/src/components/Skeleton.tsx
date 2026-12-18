import { useEffect, useRef } from 'react';
import { Animated, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export function Skeleton({ style }: { style?: ViewStyle }) {
  const { colors } = useTheme();
  const o = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [o]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ backgroundColor: colors.skeleton, borderRadius: 6, opacity: o }, style]} />;
}

export function FixtureListSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 12, gap: 12 }}>
      {[0, 1, 2].map((g) => (
        <View key={g} style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 12, gap: 14 }}>
          <Skeleton style={{ width: 160, height: 14 }} />
          {[0, 1, 2].map((r) => (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Skeleton style={{ width: 34, height: 14 }} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton style={{ width: '70%', height: 12 }} />
                <Skeleton style={{ width: '55%', height: 12 }} />
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
