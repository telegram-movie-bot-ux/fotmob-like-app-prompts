import { Ionicons } from '@expo/vector-icons';
import { Tabs, router } from 'expo-router';
import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../src/theme';

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (name: IconName, active: IconName) => ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) =>
  <Ionicons name={focused ? active : name} color={String(color)} size={size} />;

export default function TabsLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.text, headerShadowVisible: false,
      headerTitleStyle: { fontWeight: '800' },
      tabBarStyle: { backgroundColor: colors.tabBar, borderTopColor: colors.border },
      tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textMuted,
      sceneStyle: { backgroundColor: colors.background },
      headerLeft: () => (
        <Pressable onPress={() => router.push('/profile')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('tabs.profile')} style={{ marginLeft: 16 }}>
          <Ionicons name="person-circle-outline" size={26} color={colors.text} />
        </Pressable>
      ),
      headerRight: () => (
        <Pressable onPress={() => router.push('/search')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('search.placeholder')} style={{ marginRight: 16 }}>
          <Ionicons name="search" size={22} color={colors.text} />
        </Pressable>
      ),
    }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.matches'), headerTitle: 'Pitchside', tabBarIcon: icon('football-outline', 'football') }} />
      <Tabs.Screen name="leagues" options={{ title: t('tabs.leagues'), tabBarIcon: icon('trophy-outline', 'trophy') }} />
      <Tabs.Screen name="following" options={{ title: t('tabs.following'), tabBarIcon: icon('star-outline', 'star') }} />
      <Tabs.Screen name="play" options={{ title: t('tabs.play'), tabBarIcon: icon('game-controller-outline', 'game-controller') }} />
      <Tabs.Screen name="news" options={{ title: t('tabs.news'), tabBarIcon: icon('newspaper-outline', 'newspaper') }} />
    </Tabs>
  );
}
