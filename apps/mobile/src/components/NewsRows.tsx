import { router } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing, type NewsArticle, type Reliability, type TransferItem } from '@pitchside/core';
import { useTheme } from '../theme';
import { Crest } from './Crest';

export function ago(iso: string, lang: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86_400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86_400), 'day');
}

const RELIABILITY_COLOR: Record<Reliability, string> = { official: '#2FB36B', high: '#2FB36B', medium: '#E0A21B', low: '#FF4D4F' };

export function Badge({ text, color, filled }: { text: string; color: string; filled?: boolean }) {
  return (
    <View style={{ borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: color, backgroundColor: filled ? color : 'transparent' }}>
      <Text style={{ color: filled ? '#04140D' : color, fontSize: 11, fontWeight: '800' }}>{text}</Text>
    </View>
  );
}

export function StatusBadges({ status, reliability }: { status: 'rumour' | 'confirmed' | null; reliability: Reliability }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {status && <Badge text={status === 'confirmed' ? `✓ ${t('news.confirmed')}` : t('news.rumour')} color={status === 'confirmed' ? '#C6FF3D' : '#4DABF7'} filled={status === 'confirmed'} />}
      <Badge text={t(`news.reliability.${reliability}`)} color={RELIABILITY_COLOR[reliability]} />
    </View>
  );
}

export function NewsRow({ a }: { a: NewsArticle }) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  return (
    <Pressable onPress={() => router.push(`/article/${a.id}`)} accessibilityRole="link" accessibilityLabel={`${a.title}. ${a.source}, ${ago(a.publishedAt, i18n.language)}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.md }} numberOfLines={3}>{a.title}</Text>
        <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{a.source} · {ago(a.publishedAt, i18n.language)}</Text>
        {a.kind === 'transfer' && <StatusBadges status={a.transferStatus} reliability={a.reliability} />}
      </View>
      {a.imageUrl ? <Image source={{ uri: a.imageUrl }} style={{ width: 84, height: 64, borderRadius: radius.sm }} accessibilityIgnoresInvertColors /> : null}
    </Pressable>
  );
}

export function TransferRow({ item }: { item: TransferItem }) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const open = () => (item.article ? router.push(`/article/${item.article.id}`) : item.player ? router.push(`/player/${item.player.id}`) : undefined);
  const headline = item.article ? item.article.title : `${item.player?.name ?? '?'}: ${item.from?.name ?? '?'} → ${item.to?.name ?? '?'}`;
  return (
    <Pressable onPress={open} accessibilityRole="link" style={({ pressed }) => ({ paddingVertical: spacing.md, gap: 6, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      {!item.article && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {item.from && <Crest uri={item.from.logoUrl} name={item.from.name} size={22} />}
          <Text style={{ color: colors.textMuted }}>→</Text>
          {item.to && <Crest uri={item.to.logoUrl} name={item.to.name} size={22} />}
        </View>
      )}
      <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={3}>{headline}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <StatusBadges status={item.status} reliability={item.reliability} />
        <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{item.article ? `${item.article.source} · ` : item.fee ? `${t('news.fee')}: ${item.fee} · ` : ''}{ago(item.date, i18n.language)}</Text>
      </View>
    </Pressable>
  );
}
