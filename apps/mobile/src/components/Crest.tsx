import { Image, Text, View } from 'react-native';
import { useTheme } from '../theme';

/** Team/competition logo, or initials in a brand-colored badge when there's no logo. */
export function Crest({ uri, name, size = 20 }: { uri: string | null; name: string; size?: number }) {
  const { colors } = useTheme();
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors />;
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.primary, fontSize: size * 0.4, fontWeight: '800' }}>{initials}</Text>
    </View>
  );
}
