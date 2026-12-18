import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { chatRoom, CHAT_MAX_LENGTH, font, radius, spacing, type ChatMessageView, type ChatPage } from '@pitchside/core';
import { api, ApiError } from '../../api';
import { getSocket } from '../../live';
import { useSession } from '../../session';
import { useTheme } from '../../theme';
import { Card, Empty } from './Card';

/** Per-match fan chat. Open from a day before kick-off to a day after; posts are filtered and can be reported. */
export function ChatPanel({ fixtureId }: { fixtureId: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = ['chat', fixtureId];
  const q = useQuery({ queryKey: key, queryFn: () => api.chat(fixtureId) });

  useEffect(() => {
    const s = getSocket() as any;
    const join = () => s.emit('subscribe', chatRoom(fixtureId));
    join(); s.on('connect', join);
    const onMsg = (m: ChatMessageView) => {
      if (m.fixtureId !== fixtureId) return;
      qc.setQueryData<ChatPage>(key, (p) => (p && !p.messages.some((x) => x.id === m.id) ? { ...p, messages: [...p.messages, m].slice(-200) } : p));
    };
    const onHidden = (h: { fixtureId: string; messageId: string }) => {
      if (h.fixtureId === fixtureId) qc.setQueryData<ChatPage>(key, (p) => (p ? { ...p, messages: p.messages.filter((x) => x.id !== h.messageId) } : p));
    };
    s.on('chat:message', onMsg); s.on('chat:hidden', onHidden);
    return () => { s.emit('unsubscribe', chatRoom(fixtureId)); s.off('connect', join); s.off('chat:message', onMsg); s.off('chat:hidden', onHidden); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixtureId, qc]);

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true); setErr(null);
    try {
      const m = await api.postChat(fixtureId, text.trim());
      setText('');
      qc.setQueryData<ChatPage>(key, (p) => (p && !p.messages.some((x) => x.id === m.id) ? { ...p, messages: [...p.messages, m] } : p));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t('chat.failed'));
    } finally { setBusy(false); }
  };

  const report = (m: ChatMessageView) => Platform.OS === 'web'
    ? (globalThis.confirm?.(`${t('chat.reportTitle')}\n\n${m.text}`) && void api.reportChat(m.id).catch(() => {}))
    : Alert.alert(t('chat.reportTitle'), m.text, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('chat.report'), style: 'destructive', onPress: () => { void api.reportChat(m.id).catch(() => {}); } },
  ]);

  const messages = q.data?.messages ?? [];
  const guest = !user || user.anonymous;
  return (
    <Card title={t('chat.title')}>
      {messages.length === 0 ? <Empty text={q.data?.open === false ? t('chat.closed') : t('chat.empty')} /> : messages.slice(-80).map((m) => (
        <Pressable key={m.id} onLongPress={() => m.userId !== user?.id && report(m)} accessibilityHint={t('chat.longPress')}
          style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text style={{ color: m.userId === user?.id ? colors.accent : colors.textMuted, fontSize: font.xs, fontWeight: '700' }}>
            {m.name}{m.pro ? ' · PRO' : ''} · {new Date(m.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </Text>
          <Text style={{ color: colors.text, fontSize: font.md }}>{m.text}</Text>
        </Pressable>
      ))}
      {q.data?.open && (guest ? (
        <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ padding: spacing.sm }}>
          <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>{t('chat.signIn')}</Text>
        </Pressable>
      ) : (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <TextInput value={text} onChangeText={setText} maxLength={CHAT_MAX_LENGTH} placeholder={t('chat.placeholder')} placeholderTextColor={colors.textMuted}
              onSubmitEditing={send} returnKeyType="send" accessibilityLabel={t('chat.placeholder')}
              style={{ flex: 1, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 }} />
            <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel={t('chat.send')}
              style={{ backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9, opacity: busy || !text.trim() ? 0.5 : 1 }}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('chat.send')}</Text>
            </Pressable>
          </View>
          {err && <Text style={{ color: colors.live, fontSize: font.xs }} accessibilityLiveRegion="polite">{err}</Text>}
        </View>
      ))}
    </Card>
  );
}
