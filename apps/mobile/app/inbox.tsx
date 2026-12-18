import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing } from '@pitchside/core';
import { api, qk } from '../src/api';
import { ago } from '../src/components/NewsRows';
import { openNotificationTarget } from '../src/push';
import { useTheme } from '../src/theme';

/** Every alert sent to this account, newest first; opening it marks all as read. */
export default function Inbox() {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.inbox, queryFn: api.inbox });
  useEffect(() => {
    if (q.data?.unread) void api.markRead().then(() => qc.invalidateQueries({ queryKey: qk.inbox }));
  }, [q.data?.unread, qc]);
  return (
    <>
    <Stack.Screen options={{ title: t('profile.inbox') }} />
    <FlatList data={q.data?.items ?? []} keyExtractor={(n) => n.id} contentContainerStyle={{ padding: spacing.md }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={colors.primary} />}
      ListEmptyComponent={q.isPending ? undefined : <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl }}>{t('alerts.inboxEmpty')}</Text>}
      renderItem={({ item: n }) => (
        <Pressable onPress={() => openNotificationTarget(n.data)} accessibilityRole="link"
          style={({ pressed }) => ({ paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', gap: spacing.md, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: n.read ? 'transparent' : colors.accent }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{n.title}</Text>
            {n.body ? <Text style={{ color: colors.text }}>{n.body}</Text> : null}
            <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t(`alerts.types_.${n.type}`)} · {ago(n.createdAt, i18n.language)}</Text>
          </View>
        </Pressable>
      )} />
    </>
  );
}
