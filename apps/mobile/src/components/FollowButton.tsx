import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FollowKind } from '@pitchside/core';
import { toggleFollow, useFollows } from '../follows';
import { useTheme } from '../theme';

/** Star for teams, leagues and players; bell for a single match. */
export function FollowButton({ kind, id, name, size = 22 }: { kind: FollowKind; id: string; name: string; size?: number }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const on = useFollows().has(kind, id);
  const bell = kind === 'fixture';
  const icon = bell ? (on ? 'notifications' : 'notifications-outline') : on ? 'star' : 'star-outline';
  return (
    <Pressable onPress={() => void toggleFollow(kind, id).catch(() => {})} hitSlop={10} accessibilityRole="switch" accessibilityState={{ checked: on }}
      accessibilityLabel={bell ? (on ? t('follow.bellOn') : t('follow.bellOff')) : `${on ? t('follow.following') : t('follow.follow')}: ${name}`}>
      <Ionicons name={icon} size={size} color={on ? colors.accent : colors.textMuted} />
    </Pressable>
  );
}
