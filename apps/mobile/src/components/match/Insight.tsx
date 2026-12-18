import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, isLive, type Fixture } from '@pitchside/core';
import { api } from '../../api';
import { useTheme } from '../../theme';
import { Skeleton } from '../Skeleton';
import { Card } from './Card';

/** AI preview / live summary / report, written only from our match data. Refreshes with the match state. */
export function InsightCard({ fixture }: { fixture: Fixture }) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('es') ? 'es' : 'en';
  const q = useQuery({
    queryKey: ['insight', fixture.id, lang, fixture.status, fixture.score.home, fixture.score.away],
    queryFn: () => api.insight(fixture.id, lang),
    staleTime: isLive(fixture.status) ? 60_000 : 600_000,
    refetchInterval: (query) => (query.state.data?.source === 'template' ? 20_000 : false),
  });
  const title = q.data ? t(`insight.${q.data.kind}`) : t('insight.title');
  return (
    <Card title={`✨ ${title}`}>
      {q.isPending ? <View style={{ gap: 6 }}><Skeleton style={{ height: 14 }} /><Skeleton style={{ height: 14, width: '80%' }} /></View>
        : q.data ? (
          <>
            <Text style={{ color: colors.text, fontSize: font.md, lineHeight: 22 }}>{q.data.text}</Text>
            <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{q.data.source === 'ai' ? t('insight.byAi') : t('insight.byTemplate')}</Text>
          </>
        ) : <Text style={{ color: colors.textMuted }}>{t('insight.unavailable')}</Text>}
    </Card>
  );
}
