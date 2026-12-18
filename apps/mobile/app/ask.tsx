import { useQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing, type AskSource, type AskTurn } from '@pitchside/core';
import { api, ApiError } from '../src/api';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

interface Turn extends AskTurn { sources?: AskSource[]; error?: boolean }
const href = (s: AskSource) => (s.kind === 'fixture' ? `/match/${s.id}` : s.kind === 'competition' ? `/league/${s.id}` : `/${s.kind}/${s.id}`);

/** "Ask Pitchside": stats questions answered from our own database (the assistant looks things up with tools). */
export default function AskScreen() {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const cfg = useQuery({ queryKey: ['config'], queryFn: api.config, staleTime: 3_600_000 });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const signedIn = !!user && !user.anonymous;
  const lang = i18n.language?.startsWith('es') ? 'es' : 'en';

  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    if (!signedIn) { router.push('/auth'); return; }
    const history = turns.filter((x) => !x.error).map(({ role, text: tx }) => ({ role, text: tx }));
    setTurns((x) => [...x, { role: 'user', text: q }]); setText(''); setBusy(true);
    try {
      const r = await api.ask(q, history, lang);
      setLeft(r.remaining);
      setTurns((x) => [...x, { role: 'assistant', text: r.answer ?? (r.disabled ? (r.sources.length ? t('ask.offWithLinks') : t('ask.off')) : t('ask.noAnswer')), sources: r.sources }]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) setUpgrade(true);
      setTurns((x) => [...x, { role: 'assistant', text: e instanceof ApiError ? e.message : t('common.error'), error: true }]);
    } finally {
      setBusy(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  const examples = [t('ask.ex1'), t('ask.ex2'), t('ask.ex3')];
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: t('ask.title') }} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        {turns.length === 0 && (
          <View style={{ gap: spacing.sm }}>
            <Text style={{ color: colors.text, fontSize: font.lg, fontWeight: '800' }}>{t('ask.intro')}</Text>
            <Text style={{ color: colors.textMuted }}>{cfg.data?.flags.ask ? t('ask.introText') : t('ask.off')}</Text>
            {examples.map((ex) => (
              <Pressable key={ex} onPress={() => ask(ex)} accessibilityRole="button"
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md }}>
                <Text style={{ color: colors.text }}>{ex}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {turns.map((m, i) => (
          <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%', gap: 6 }}>
            <View style={{ backgroundColor: m.role === 'user' ? colors.primary : colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: m.role === 'user' ? 0 : 1, borderColor: colors.border }}>
              <Text style={{ color: m.role === 'user' ? colors.onPrimary : m.error ? colors.live : colors.text, fontSize: font.md, lineHeight: 21 }} selectable>{m.text}</Text>
            </View>
            {!!m.sources?.length && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {m.sources.map((s) => (
                  <Pressable key={`${s.kind}:${s.id}`} onPress={() => router.push(href(s) as never)} accessibilityRole="link"
                    style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                    <Text style={{ color: colors.primary, fontSize: font.sm }}>{s.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ))}
        {busy && <Text style={{ color: colors.textMuted }} accessibilityLiveRegion="polite">{t('ask.thinking')}</Text>}
        {upgrade && (
          <Pressable onPress={() => router.push('/pro')} accessibilityRole="button" style={{ backgroundColor: colors.accent, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>{t('pro.cta')}</Text>
          </Pressable>
        )}
      </ScrollView>
      <View style={{ padding: spacing.md, gap: 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <TextInput value={text} onChangeText={setText} placeholder={t('ask.placeholder')} placeholderTextColor={colors.textMuted} maxLength={500}
            onSubmitEditing={() => ask(text)} returnKeyType="send" accessibilityLabel={t('ask.placeholder')}
            style={{ flex: 1, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9 }} />
          <Pressable onPress={() => ask(text)} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel={t('ask.send')}
            style={{ backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 16, justifyContent: 'center', opacity: busy || !text.trim() ? 0.5 : 1 }}>
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('ask.send')}</Text>
          </Pressable>
        </View>
        {left != null && <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('ask.left', { count: left })}</Text>}
      </View>
    </KeyboardAvoidingView>
  );
}
