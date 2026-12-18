import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useTheme } from '../theme';

export function LiveDot({ size = 6 }: { size?: number }) {
  const { colors } = useTheme();
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(s, { toValue: 0.35, duration: 650, useNativeDriver: true }),
      Animated.timing(s, { toValue: 1, duration: 650, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [s]);
  return <Animated.View style={{ width: size, height: size, borderRadius: size, backgroundColor: colors.live, opacity: s }} />;
}
