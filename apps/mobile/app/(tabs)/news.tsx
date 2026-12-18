import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { spacing } from '@pitchside/core';
import { api } from '../../src/api';
import { NewsRow, TransferRow } from '../../src/components/NewsRows';
import { Pills } from '../../src/components/Pills';
import { Skeleton } from '../../src/components/Skeleton';
import { useFollows } from '../../src/follows';
import { useSession } from '../../src/session';
import { useTheme } from '../../src/theme';

type Tab = 'news' | 'transfers';
type Scope = 'following' | 'all';
type Status = 'any' | 'rumour' | 'confirmed';

/** News and the transfer centre, for everything or only what's followed, in the app's language. */
export default function NewsScreen() {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const session = useSession();
  const follows = useFollows();
  const [tab, setTab] = useState<Tab>('news');
  const [scope, setScope] = useState<Scope>(follows.count ? 'following' : 'all');
  const [status, setStatus] = useState<Status>('any');
  const lang = i18n.language.startsWith('es') ? 'es' : 'en';

  const news = useInfiniteQuery({
    queryKey: ['news', scope, lang, follows.count], enabled: session.ready && tab === 'news', initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.news({ scope, lang, before: pageParam, limit: 20 }),
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const transfers = useQuery({
    queryKey: ['transfers', scope, status, follows.count], enabled: session.ready && tab === 'transfers',
    queryFn: () => api.transfers({ scope, status: status === 'any' ? undefined : status, limit: 40 }),
  });

  const header = (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      <Pills items={[['news', t('news.news')], ['transfers', t('news.transfers')]]} value={tab} onChange={setTab} />
      <Pills small items={[['following', `★ ${t('news.following')}`], ['all', t('news.all')]]} value={scope} onChange={setScope} />
      {tab === 'transfers' && <Pills small items={[['any', t('news.all')], ['rumour', t('news.rumour')], ['confirmed', t('news.confirmed')]]} value={status} onChange={setStatus} />}
    </View>
  );
  const empty = (loading: boolean) => loading
    ? <View style={{ padding: spacing.md, gap: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} style={{ height: 64 }} />)}</View>
    : <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl }}>{scope === 'following' ? t('news.emptyFollowing') : t('news.empty')}</Text>;

  if (tab === 'news') {
    const items = news.data?.pages.flatMap((p) => p.articles) ?? [];
    return (
      <FlatList data={items} keyExtractor={(a) => a.id} ListHeaderComponent={header} renderItem={({ item }) => <View style={{ paddingHorizontal: spacing.md }}><NewsRow a={item} /></View>}
        ListEmptyComponent={empty(news.isPending)} onEndReached={() => { if (news.hasNextPage && !news.isFetchingNextPage) void news.fetchNextPage(); }} onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={news.isRefetching && !news.isFetchingNextPage} onRefresh={() => { void news.refetch(); }} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 40 }} />
    );
  }
  return (
    <FlatList data={transfers.data?.items ?? []} keyExtractor={(i) => i.id} ListHeaderComponent={header} renderItem={({ item }) => <View style={{ paddingHorizontal: spacing.md }}><TransferRow item={item} /></View>}
      ListEmptyComponent={empty(transfers.isPending)} contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={transfers.isRefetching} onRefresh={() => { void transfers.refetch(); }} tintColor={colors.primary} />} />
  );
}
