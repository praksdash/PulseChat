import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppButton,
  AppIcon,
  AppText,
  AppTextField,
  Avatar,
  EmptyState,
  SurfaceCard,
} from '@/components/ui';
import { subscribeToCommunityAnnouncementEvents } from '@/services/community-announcement-events';
import {
  getMyCommunityProfile,
  listCommunityAnnouncements,
  listPinnedCommunityAnnouncements,
  publishCommunityAnnouncement,
  setCommunityAnnouncementPinned,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type {
  CommunityAnnouncement,
  CommunityProfile,
  PinnedCommunityAnnouncement,
} from '@/types/community';

const PAGE_SIZE = 30;
const announcementDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatAnnouncementDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Published recently' : announcementDateFormatter.format(date);
}

export default function CommunityAnnouncementsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>([]);
  const [pinnedAnnouncements, setPinnedAnnouncements] = useState<PinnedCommunityAnnouncement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [busyPinId, setBusyPinId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canPublish = community?.my_role === 'owner' || community?.my_role === 'admin';
  const normalizedTitle = title.trim();
  const normalizedBody = body.trim();
  const validDraft = normalizedTitle.length >= 2
    && normalizedTitle.length <= 120
    && normalizedBody.length >= 1
    && normalizedBody.length <= 2000;

  const loadAnnouncements = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, items, pinnedItems] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityAnnouncements(communityId, undefined, PAGE_SIZE),
        listPinnedCommunityAnnouncements(communityId),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setAnnouncements(items);
      setPinnedAnnouncements(pinnedItems);
      setHasMore(items.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load community announcements right now.',
      ));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]));

  useEffect(() => subscribeToCommunityAnnouncementEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadAnnouncements(true);
  }), [communityId, loadAnnouncements]);

  const loadOlder = async () => {
    if (!communityId || isLoadingMore || !hasMore || announcements.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const cursor = announcements[announcements.length - 1];
      const older = await listCommunityAnnouncements(communityId, cursor, PAGE_SIZE);
      setAnnouncements((current) => {
        const existing = new Set(current.map((item) => item.announcement_id));
        return [...current, ...older.filter((item) => !existing.has(item.announcement_id))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load older announcements.'));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const publish = async () => {
    if (!communityId || !validDraft || isPublishing || !canPublish) return;
    setIsPublishing(true);
    setPublishError(null);
    setNotice(null);
    try {
      await publishCommunityAnnouncement({
        communityId,
        title: normalizedTitle,
        body: normalizedBody,
      });
      setTitle('');
      setBody('');
      setNotice('Announcement published for approved community members.');
      await loadAnnouncements(true);
    } catch (publishFailure) {
      setPublishError(publishFailure instanceof Error
        ? publishFailure.message
        : 'PulseChat could not publish this announcement. Please try again.');
    } finally {
      setIsPublishing(false);
    }
  };

  const changePin = async (announcementId: string, pinned: boolean) => {
    if (!communityId || !canPublish || busyPinId) return;
    setBusyPinId(announcementId);
    setPinError(null);
    setNotice(null);
    try {
      await setCommunityAnnouncementPinned({ communityId, announcementId, pinned });
      setNotice(pinned
        ? 'Important notice pinned for approved members.'
        : 'Notice removed from the pinned section.');
      await loadAnnouncements(true);
    } catch (pinFailure) {
      setPinError(pinFailure instanceof Error
        ? pinFailure.message
        : 'PulseChat could not update this pinned notice. Please try again.');
    } finally {
      setBusyPinId(null);
    }
  };

  const pinnedIds = new Set(pinnedAnnouncements.map((item) => item.announcement_id));
  const regularAnnouncements = announcements.filter((item) => !pinnedIds.has(item.announcement_id));

  const renderAnnouncement = (
    announcement: CommunityAnnouncement | PinnedCommunityAnnouncement,
    isPinned: boolean,
  ) => (
    <SurfaceCard
      key={`${isPinned ? 'pinned' : 'feed'}-${announcement.announcement_id}`}
      style={[
        styles.announcementCard,
        isPinned ? { borderColor: theme.colors.primary } : null,
      ]}>
      <View style={styles.authorRow}>
        <Avatar
          name={announcement.author_display_name}
          uri={getAvatarPublicUrl(announcement.author_avatar_path)}
          size={42}
        />
        <View style={styles.authorCopy}>
          <AppText variant="captionStrong" numberOfLines={1}>
            {announcement.author_display_name}
          </AppText>
          <AppText variant="micro" tone="tertiary">
            {formatAnnouncementDate(announcement.published_at)}
          </AppText>
        </View>
        <AppIcon
          name={isPinned
            ? { ios: 'pin.fill', android: 'push_pin', web: 'push_pin' }
            : { ios: 'megaphone.fill', android: 'campaign', web: 'campaign' }}
          size={20}
          color={theme.colors.primary}
        />
      </View>
      {isPinned ? (
        <View style={[styles.pinnedBadge, { backgroundColor: theme.colors.primarySoft }]}>
          <AppText variant="micro" tone="primary">Pinned important notice</AppText>
        </View>
      ) : null}
      <AppText variant="subheading" selectable>{announcement.title}</AppText>
      <AppText variant="body" selectable>{announcement.body}</AppText>
      {canPublish ? (
        <AppButton
          label={isPinned ? 'Unpin notice' : 'Pin as important'}
          variant="secondary"
          icon={isPinned
            ? { ios: 'pin.slash', android: 'keep_off', web: 'keep_off' }
            : { ios: 'pin', android: 'push_pin', web: 'push_pin' }}
          loading={busyPinId === announcement.announcement_id}
          disabled={busyPinId !== null && busyPinId !== announcement.announcement_id}
          onPress={() => void changePin(announcement.announcement_id, !isPinned)}
        />
      ) : null}
    </SurfaceCard>
  );

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to community profile"
          onPress={() => router.canGoBack()
            ? router.back()
            : router.replace({ pathname: '/communities/[communityId]', params: { communityId: communityId ?? '' } })}
          style={styles.roundButton}>
          <AppIcon
            name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
            size={24}
            color={theme.colors.text}
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText accessibilityRole="header" variant="heading">Announcements</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && announcements.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading community announcements"
              accessibilityRole="progressbar"
              color={theme.colors.primary}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading announcements…</AppText>
          </View>
        ) : error && announcements.length === 0 ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Announcements unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadAnnouncements()} />
            </View>
          </View>
        ) : (
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={(
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void loadAnnouncements(true)}
                tintColor={theme.colors.primary}
              />
            )}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            {canPublish ? (
              <SurfaceCard style={styles.composerCard}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'megaphone.fill', android: 'campaign', web: 'campaign' }}
                      size={23}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong">Publish an official announcement</AppText>
                    <AppText variant="caption" tone="secondary">
                      Visible to approved members of this community.
                    </AppText>
                  </View>
                </View>
                <AppTextField
                  label="Title"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={120}
                  autoCapitalize="sentences"
                  helperText={`${title.length}/120 characters`}
                  placeholder="Water supply update"
                />
                <AppTextField
                  label="Announcement"
                  value={body}
                  onChangeText={setBody}
                  maxLength={2000}
                  multiline
                  textAlignVertical="top"
                  style={styles.bodyInput}
                  helperText={`${body.length}/2,000 characters`}
                  placeholder="Write the official notice…"
                />
                {publishError ? (
                  <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                    {publishError}
                  </AppText>
                ) : null}
                {notice ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">
                    {notice}
                  </AppText>
                ) : null}
                <AppButton
                  label="Publish announcement"
                  loading={isPublishing}
                  disabled={!validDraft}
                  onPress={() => void publish()}
                />
              </SurfaceCard>
            ) : null}

            <View style={styles.feedHeading}>
              <AppText variant="subheading">Official updates</AppText>
              <AppText variant="caption" tone="secondary">
                Newest first · pull down to refresh
              </AppText>
            </View>

            {error ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}

            {pinError ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{pinError}</AppText>
              </View>
            ) : null}

            {pinnedAnnouncements.length ? (
              <View style={styles.pinnedSection}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'pin.fill', android: 'push_pin', web: 'push_pin' }}
                      size={22}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="subheading">Pinned important notices</AppText>
                    <AppText variant="caption" tone="secondary">
                      {pinnedAnnouncements.length}/3 notices kept at the top
                    </AppText>
                  </View>
                </View>
                {pinnedAnnouncements.map((announcement) => renderAnnouncement(announcement, true))}
              </View>
            ) : null}

            {announcements.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }}
                  title="No announcements yet"
                  description={canPublish
                    ? 'Publish the first official update for this community.'
                    : 'Community administrators have not published an update yet.'}
                />
              </SurfaceCard>
            ) : regularAnnouncements.map((announcement) => renderAnnouncement(announcement, false))}

            {hasMore ? (
              <AppButton
                label="Load older announcements"
                variant="secondary"
                loading={isLoadingMore}
                onPress={() => void loadOlder()}
              />
            ) : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, gap: 1 },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingBottom: 70,
    gap: 18,
  },
  actionWidth: { width: '100%', maxWidth: 300 },
  content: { padding: 18, paddingBottom: 40, gap: 16 },
  composerCard: { padding: 16, gap: 14 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyInput: { minHeight: 120, paddingTop: 14, paddingBottom: 14 },
  feedHeading: { gap: 2, marginTop: 2 },
  messageBox: { borderRadius: 14, padding: 13 },
  emptyCard: { padding: 20, minHeight: 230, justifyContent: 'center' },
  announcementCard: { padding: 16, gap: 12 },
  pinnedSection: { gap: 12 },
  pinnedBadge: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorCopy: { flex: 1, gap: 1 },
});
