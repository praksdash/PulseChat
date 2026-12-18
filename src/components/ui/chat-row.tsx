import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from './app-icon';
import { AppText } from './app-text';
import { Avatar } from './avatar';
import { useAppTheme } from '@/theme';

export type ChatRowModel = {
  id: string;
  group?: boolean;
  name: string;
  preview: string;
  time: string;
  unread?: number;
  online?: boolean;
  muted?: boolean;
  sentByMe?: boolean;
  avatarUri?: string | null;
};

type ChatRowProps = {
  chat: ChatRowModel;
  onPress: () => void;
  onLongPress?: () => void;
};

function ChatRowComponent({ chat, onPress, onLongPress }: ChatRowProps) {
  const theme = useAppTheme();
  const unreadLabel = chat.unread ? `${chat.unread > 99 ? 'more than 99' : chat.unread} unread` : 'No unread messages';
  const presenceLabel = chat.online === undefined ? '' : chat.online ? 'Online' : 'Offline';
  const muteLabel = chat.muted ? 'Muted' : '';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[chat.name, chat.group ? 'Group conversation' : '', chat.sentByMe ? `You said ${chat.preview}` : chat.preview, chat.time, unreadLabel, presenceLabel, muteLabel]
        .filter(Boolean)
        .join('. ')}
      accessibilityHint="Opens conversation"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface },
      ]}>
      <View>
        <Avatar name={chat.name} uri={chat.avatarUri} online={chat.online} size={46} />
        {chat.group ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.groupBadge, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
          <AppIcon name={{ ios: 'person.2.fill', android: 'group', web: 'group' }} size={12} color={theme.colors.primary} />
        </View> : null}
      </View>
      <View style={[styles.body, { borderBottomColor: theme.colors.divider }]}>
        <View style={styles.topLine}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.name}>
            {chat.name}
          </AppText>
          <AppText variant="caption" numberOfLines={1} style={styles.time} tone={chat.unread ? 'primary' : 'tertiary'}>
            {chat.time}
          </AppText>
        </View>
        <View style={styles.bottomLine}>
          <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.preview}>
            {chat.sentByMe ? 'You: ' : ''}{chat.preview}
          </AppText>
          {chat.unread ? (
            <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
              <AppText variant="micro" tone="inverse" style={styles.badgeText}>
                {chat.unread > 99 ? '99+' : chat.unread}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

function areChatRowPropsEqual(previous: ChatRowProps, next: ChatRowProps) {
  if (previous.onPress !== next.onPress || previous.onLongPress !== next.onLongPress) return false;
  return previous.chat === next.chat
    || (
      previous.chat.id === next.chat.id
      && previous.chat.group === next.chat.group
      && previous.chat.name === next.chat.name
      && previous.chat.preview === next.chat.preview
      && previous.chat.time === next.chat.time
      && previous.chat.unread === next.chat.unread
      && previous.chat.online === next.chat.online
      && previous.chat.muted === next.chat.muted
      && previous.chat.sentByMe === next.chat.sentByMe
      && previous.chat.avatarUri === next.chat.avatarUri
    );
}

export const ChatRow = memo(ChatRowComponent, areChatRowPropsEqual);

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    gap: 12,
  },
  body: {
    flex: 1,
    minHeight: 72,
    justifyContent: 'center',
    paddingRight: 4,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 3,
  },
  groupBadge: { position: 'absolute', right: -3, bottom: -2, width: 21, height: 21, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  time: { maxWidth: 96, flexShrink: 1 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bottomLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1 },
  preview: { flex: 1 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontWeight: '800' },
});
