import { conversationDisplayName } from '@/utils/chat-presentation';
import { isAfterHistoryCutoff, subscribeToPersonalChatHistory } from '@/services/personal-chat-history-events';
import { PersonalChatActionsModal } from '@/components/ui/personal-chat-actions-modal';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { ActivityIndicator, AppState, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, ChatRow, type ChatRowModel, EmptyState, SearchBar } from '@/components/ui';
import {
  CHAT_LIST_INITIAL_RENDER,
  CHAT_LIST_MAX_TO_RENDER_PER_BATCH,
  CHAT_LIST_UPDATE_BATCH_MS,
  CHAT_LIST_WINDOW_SIZE,
} from '@/config/performance-config';
import { useAuth } from '@/hooks/use-auth';
import { useConnectivity } from '@/hooks/use-connectivity';
import { getGroupAvatarPublicUrl } from '@/services/group-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { cacheConversationList, filterCurrentConversationList, loadCachedConversationList } from '@/services/offline-cache-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { loadAuthorizedChatList, chatListFailureDetails } from '@/services/chat-list-loader';
import { createTrailingRequestCoalescer } from '@/utils/trailing-request-coalescer';
import { subscribeToConversationActivity } from '@/services/conversation-events';
import { useAppTheme } from '@/theme';
import type { ConversationListItem } from '@/types/conversation';

const conversationClockFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const conversationWeekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const conversationDateFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

function formatConversationTime(iso: string | null) {
  if (!iso) return '';

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();

  if (sameDay) {
    return conversationClockFormatter.format(date);
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear()
    && date.getMonth() === yesterday.getMonth()
    && date.getDate() === yesterday.getDate();

  if (isYesterday) return 'Yesterday';

  const sameYear = date.getFullYear() === now.getFullYear();
  return (sameYear ? conversationWeekdayFormatter : conversationDateFormatter).format(date);
}

function toChatRow(item: ConversationListItem, currentUserId: string | undefined): ChatRowModel {
  const hasLastMessage = Boolean(item.last_message_created_at);

  return {
    id: item.conversation_id,
    name: conversationDisplayName(item),
    group: item.kind === 'group',
    avatarUri: item.kind === 'group'
      ? getGroupAvatarPublicUrl(item.avatar_path)
      : getAvatarPublicUrl(item.avatar_path),
    preview: item.kind === 'group' && item.last_message_sender_id !== currentUserId && item.last_message_sender_name
      ? `${item.last_message_sender_name}: ${item.last_message_preview ?? 'Message'}`
      : (item.last_message_preview ?? 'No messages yet — say hello.'),
    time: formatConversationTime(item.last_message_created_at ?? item.last_activity_at),
    sentByMe: hasLastMessage && item.last_message_sender_id === currentUserId,
    unread: item.unread_count ?? 0,
  };
}

export default function ChatsScreen() {
  const theme = useAppTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const { isOnline } = useConnectivity();
  const [actionChat, setActionChat] = useState<ConversationListItem | null>(null);
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isShowingCached, setIsShowingCached] = useState(false);
  const wasOnlineRef = useRef(isOnline);
  const mountedRef = useRef(true);
  const loadSequenceRef = useRef(0);
  const activeUserId = useRef(userId);
  const loadCoordinator = useRef(createTrailingRequestCoalescer());
  const lastSnapshot = useRef<{ userId: string; rows: ConversationListItem[] } | null>(null);

  useEffect(() => subscribeToPersonalChatHistory((event) => {
    if (event.userId !== userId) return;
    loadSequenceRef.current += 1;
    setConversations((current) => current.flatMap((row) => {
      if (row.conversation_id !== event.conversation_id) return [row];
      if (row.last_message_created_at && isAfterHistoryCutoff(row.last_message_created_at, event.cleared_at)) return [row];
      if (event.hidden) return [];
      return [{ ...row, last_message_preview: null, last_message_created_at: null,
        last_message_sender_id: null, last_message_sender_name: null, unread_count: 0 }];
    }));
  }), [userId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSequenceRef.current += 1;
    };
  }, []);

  useLayoutEffect(() => {
    activeUserId.current = userId;
    loadSequenceRef.current += 1;
    lastSnapshot.current = null;
    setConversations([]);
    setError(null); setSyncWarning(null); setIsLoading(true);
  }, [userId]);

  const loadConversations = useCallback((mode: 'load' | 'refresh' | 'background' = 'load') => loadCoordinator.current.run(`${userId ?? 'signed-out'}:${isOnline}`, async () => {
    if (!mountedRef.current || activeUserId.current !== userId) return;
    const requestSequence = ++loadSequenceRef.current;
    const isLatestRequest = () => (
      mountedRef.current && activeUserId.current === userId && loadSequenceRef.current === requestSequence
    );

    if (mode === 'load') setIsLoading(true);
    if (mode === 'refresh') setIsRefreshing(true);
    setError(null);
    setSyncWarning(null);
    if (!userId) { setIsLoading(false); setIsRefreshing(false); return; }

    const fallbackRows = async () => {
      const saved = await loadCachedConversationList(userId);
      const previous = lastSnapshot.current?.userId === userId ? lastSnapshot.current.rows : saved?.data ?? [];
      return filterCurrentConversationList(userId, previous);
    };
    if (!isOnline) {
      const saved = await fallbackRows();
      if (!isLatestRequest()) return;
      setConversations(saved);
      setIsShowingCached(saved.length > 0);
      setError(saved.length > 0 ? 'Offline — showing conversations saved on this device.'
        : 'You are offline and no saved conversations are available yet.');
      setIsLoading(false); setIsRefreshing(false);
      return;
    }

    try {
      if (mode === 'load' && lastSnapshot.current?.userId !== userId) {
        const saved = await loadCachedConversationList(userId);
        if (!isLatestRequest()) return;
        if (saved?.data.length) {
          setConversations(saved.data); setIsShowingCached(true);
          setError('Refreshing saved conversations…');
        }
      }
      const snapshot = await loadAuthorizedChatList(userId, isLatestRequest);
      if (!snapshot || !isLatestRequest()) return;
      lastSnapshot.current = { userId, rows: snapshot.conversations };
      setConversations(snapshot.conversations);
      setIsShowingCached(false);
      setError(null);
      if (snapshot.cacheReady) {
        await cacheConversationList(userId, snapshot.conversations);
      } else {
        console.warn('Chat settings sync delayed:', snapshot.warnings);
        setSyncWarning('Some chat settings are still syncing.');
      }
    } catch (loadError) {
      console.warn('Unable to load conversations:', chatListFailureDetails(loadError));
      const saved = await fallbackRows();
      if (!isLatestRequest()) return;
      setConversations(saved);
      setIsShowingCached(saved.length > 0);
      setError(saved.length > 0 ? 'Unable to refresh — showing saved conversations.' : getAuthenticatedRequestError(
        loadError, 'Unable to load your conversations right now.',
      ));
    } finally {
      if (isLatestRequest()) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }), [isOnline, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadConversations('load');
    }, [loadConversations]),
  );

  useEffect(() => subscribeToConversationActivity(() => {
    void loadConversations('background');
  }), [loadConversations]);

  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!wasOnline && isOnline) void loadConversations('background');
  }, [isOnline, loadConversations]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && isOnline) void loadConversations('background');
    });
    return () => subscription.remove();
  }, [isOnline, loadConversations]);

  const chatRows = useMemo(() => {
    const rows = new Map<string, ChatRowModel>();
    conversations.forEach((conversation) => {
      rows.set(conversation.conversation_id, toChatRow(conversation, userId));
    });
    return rows;
  }, [conversations, userId]);

  const unreadCount = useMemo(
    () => conversations.reduce((sum, item) => sum + (item.unread_count ?? 0), 0),
    [conversations],
  );

  const visibleConversations = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return conversations;

    return conversations.filter((conversation) => {
      const name = conversation.display_name.toLowerCase();
      const username = conversation.username?.toLowerCase() ?? '';
      return name.includes(normalized) || username.includes(normalized);
    });
  }, [conversations, query]);

  const openChat = useCallback((conversation: ConversationListItem) => {
    router.push({
      pathname: '/chat/[conversationId]',
      params: {
        conversationId: conversation.conversation_id,
        name: conversationDisplayName(conversation),
      },
    });
  }, []);

  const openDiscovery = useCallback(() => {
    router.push('/search');
  }, []);

  const openGroupCreator = useCallback(() => {
    router.push('/groups/new');
  }, []);

  const renderChatItem = useCallback(({ item }: { item: ConversationListItem }) => {
    const row = chatRows.get(item.conversation_id);
    if (!row) return null;
    return <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1 }}><ChatRow chat={row} onPress={() => openChat(item)} onLongPress={() => setActionChat(item)} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Chat options for ${conversationDisplayName(item)}`}
        onPress={() => setActionChat(item)} style={{ padding: 12, minWidth: 44, minHeight: 44, justifyContent: 'center' }}>
        <AppIcon name={{ ios: 'ellipsis', android: 'more_vert', web: 'more_vert' }} size={22} color={theme.colors.textSecondary} />
      </Pressable>
    </View>;
  }, [chatRows, openChat, theme.colors.textSecondary]);

  const renderContent = () => {
    if (isLoading && conversations.length === 0) {
      return (
        <View style={styles.centerState}>
          <ActivityIndicator accessibilityLabel="Loading conversations" accessibilityRole="progressbar" size="large" color={theme.colors.primary} />
          <AppText variant="caption" tone="secondary">Loading conversations…</AppText>
        </View>
      );
    }

    if (error && conversations.length === 0) {
      return (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'exclamationmark.bubble', android: 'error_outline', web: 'error_outline' }}
            title="Chats unavailable"
            description={error}
          />
          <View style={styles.actionWidth}>
            <AppButton label="Try again" variant="secondary" onPress={() => void loadConversations('load')} />
          </View>
        </View>
      );
    }

    if (conversations.length === 0) {
      return (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'message.badge', android: 'chat_bubble', web: 'chat_bubble' }}
            title="No conversations yet"
            description="Find someone on PulseChat and say hello."
          />
          <View style={styles.actionWidth}>
            <AppButton
              label="Find people"
              icon={{ ios: 'person.badge.plus', android: 'person_search', web: 'person_search' }}
              onPress={openDiscovery}
            />
          </View>
        </View>
      );
    }

    if (visibleConversations.length === 0) {
      return (
        <View style={styles.centerState}>
          <EmptyState
            icon={{ ios: 'magnifyingglass', android: 'search_off', web: 'search_off' }}
            title="No matching chats"
            description="Try another name or username."
          />
        </View>
      );
    }

    return (
      <FlatList
        data={visibleConversations}
        keyExtractor={(item) => item.conversation_id}
        renderItem={renderChatItem}
        initialNumToRender={CHAT_LIST_INITIAL_RENDER}
        maxToRenderPerBatch={CHAT_LIST_MAX_TO_RENDER_PER_BATCH}
        updateCellsBatchingPeriod={CHAT_LIST_UPDATE_BATCH_MS}
        windowSize={CHAT_LIST_WINDOW_SIZE}
        removeClippedSubviews={Platform.OS !== 'web'}
        refreshControl={(
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadConversations('refresh')}
            tintColor={theme.colors.primary}
          />
        )}
        contentContainerStyle={styles.listContent}
        style={[styles.list, { backgroundColor: theme.colors.surface }]}
        showsVerticalScrollIndicator={false}
      />
    );
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <AppText variant="title" style={styles.screenTitle}>PulseChat</AppText>
          <AppText variant="caption" tone="secondary">
            {isLoading && conversations.length === 0 ? 'Loading conversations…' : error && conversations.length === 0 ? 'Your conversations' : unreadCount > 0
              ? `${unreadCount} unread`
              : (conversations.length === 1 ? '1 conversation' : `${conversations.length} conversations`)}
          </AppText>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Create group"
            onPress={openGroupCreator}
            style={({ pressed }) => [
              styles.headerButton,
              { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.primarySoft },
            ]}>
            <AppIcon
              name={{ ios: 'person.3.fill', android: 'group_add', web: 'group_add' }}
              size={22}
              color={theme.colors.primary}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start a new direct conversation"
            onPress={openDiscovery}
            style={({ pressed }) => [
              styles.headerButton,
              { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.primarySoft },
            ]}>
            <AppIcon
              name={{ ios: 'square.and.pencil', android: 'edit_square', web: 'edit_square' }}
              size={22}
              color={theme.colors.primary}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search conversations"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {error && conversations.length > 0 ? (
        <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.inlineError, { backgroundColor: theme.colors.surfaceMuted }]}> 
          <AppText variant="caption" tone={isShowingCached ? 'secondary' : 'danger'}>{error}</AppText>
        </View>
      ) : null}

      {syncWarning ? <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.inlineError, { backgroundColor: theme.colors.surfaceMuted }]}>
        <AppText variant="caption" tone="secondary">{syncWarning}</AppText>
        <AppButton label="Retry sync" variant="ghost" size="compact" onPress={() => void loadConversations('background')} />
      </View> : null}
      <View style={styles.content}>{renderContent()}</View>
      {actionChat && userId ? <PersonalChatActionsModal visible userId={userId}
        conversationId={actionChat.conversation_id} name={conversationDisplayName(actionChat)} isOnline={isOnline}
        onClose={() => setActionChat(null)}
        onDone={() => {
          void loadConversations('background');
        }} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  headerCopy: { flex: 1, minWidth: 140 },
  screenTitle: { fontSize: 24, lineHeight: 30 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerButton: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  searchWrap: { paddingHorizontal: 16, paddingBottom: 10 },
  inlineError: { marginHorizontal: 16, marginBottom: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  content: { flex: 1 },
  list: { flex: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  listContent: { paddingTop: 4, paddingBottom: 10 },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, paddingBottom: 24, gap: 18 },
  actionWidth: { width: '100%', maxWidth: 280 },
});
