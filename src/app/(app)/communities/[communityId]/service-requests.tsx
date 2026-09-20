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
import { subscribeToCommunityServiceRequestEvents } from '@/services/community-service-request-events';
import {
  getMyCommunityProfile,
  listCommunityServiceRequests,
  setCommunityServiceRequestStatus,
  submitCommunityServiceRequest,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type {
  CommunityProfile,
  CommunityServiceRequest,
  CommunityServiceRequestCategory,
  CommunityServiceRequestKind,
  CommunityServiceRequestNextStatus,
  CommunityServiceRequestStatus,
} from '@/types/community';

const PAGE_SIZE = 30;
const kinds: Array<{ value: CommunityServiceRequestKind; label: string }> = [
  { value: 'complaint', label: 'Complaint' },
  { value: 'service_request', label: 'Service request' },
];
const categories: Array<{ value: CommunityServiceRequestCategory; label: string }> = [
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'security', label: 'Security' },
  { value: 'cleanliness', label: 'Cleanliness' },
  { value: 'noise', label: 'Noise' },
  { value: 'facilities', label: 'Facilities' },
  { value: 'other', label: 'Other' },
];
const requestDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatRequestDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Submitted recently' : requestDateFormatter.format(date);
}

function labelForKind(kind: CommunityServiceRequestKind) {
  return kinds.find((item) => item.value === kind)?.label ?? 'Request';
}

function labelForCategory(category: CommunityServiceRequestCategory) {
  return categories.find((item) => item.value === category)?.label ?? 'Other';
}

function labelForStatus(status: CommunityServiceRequestStatus) {
  if (status === 'acknowledged') return 'Acknowledged';
  if (status === 'in_progress') return 'In progress';
  if (status === 'resolved') return 'Resolved';
  return 'Submitted';
}

function nextStatusOptions(status: CommunityServiceRequestStatus): Array<{
  value: CommunityServiceRequestNextStatus;
  label: string;
}> {
  if (status === 'submitted') return [
    { value: 'acknowledged', label: 'Acknowledge' },
    { value: 'in_progress', label: 'Start progress' },
    { value: 'resolved', label: 'Mark resolved' },
  ];
  if (status === 'acknowledged') return [
    { value: 'in_progress', label: 'Start progress' },
    { value: 'resolved', label: 'Mark resolved' },
  ];
  if (status === 'in_progress') return [{ value: 'resolved', label: 'Mark resolved' }];
  return [];
}

export default function CommunityServiceRequestsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [items, setItems] = useState<CommunityServiceRequest[]>([]);
  const [kind, setKind] = useState<CommunityServiceRequestKind>('service_request');
  const [category, setCategory] = useState<CommunityServiceRequestCategory>('maintenance');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyStatusId, setBusyStatusId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdministrator = community?.my_role === 'owner' || community?.my_role === 'admin';
  const normalizedTitle = title.trim();
  const normalizedDetails = details.trim();
  const validDraft = normalizedTitle.length >= 2
    && normalizedTitle.length <= 120
    && normalizedDetails.length >= 1
    && normalizedDetails.length <= 2000;

  const loadRequests = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, requests] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityServiceRequests(communityId, undefined, PAGE_SIZE),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setItems(requests);
      setHasMore(requests.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(
        loadError,
        'Unable to load requests and complaints right now.',
      ));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadRequests();
  }, [loadRequests]));

  useEffect(() => subscribeToCommunityServiceRequestEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadRequests(true);
  }), [communityId, loadRequests]);

  const loadOlder = async () => {
    if (!communityId || isLoadingMore || !hasMore || items.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const cursor = items[items.length - 1];
      const older = await listCommunityServiceRequests(communityId, cursor, PAGE_SIZE);
      setItems((current) => {
        const existing = new Set(current.map((item) => item.request_id));
        return [...current, ...older.filter((item) => !existing.has(item.request_id))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load older submissions.'));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const submit = async () => {
    if (!communityId || !validDraft || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setNotice(null);
    try {
      await submitCommunityServiceRequest({
        communityId,
        kind,
        category,
        title: normalizedTitle,
        details: normalizedDetails,
      });
      setTitle('');
      setDetails('');
      setNotice('Submitted privately to the community administrators.');
      await loadRequests(true);
    } catch (submitFailure) {
      setSubmitError(submitFailure instanceof Error
        ? submitFailure.message
        : 'PulseChat could not submit this item. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeStatus = async (
    item: CommunityServiceRequest,
    status: CommunityServiceRequestNextStatus,
  ) => {
    if (!communityId || !isAdministrator || busyStatusId) return;
    setBusyStatusId(`${item.request_id}:${status}`);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const result = await setCommunityServiceRequestStatus({
        communityId,
        requestId: item.request_id,
        expectedVersion: item.status_version,
        status,
      });
      setStatusNotice(`Request marked ${labelForStatus(result.status ?? status).toLowerCase()}.`);
      await loadRequests(true);
    } catch (statusFailure) {
      setStatusError(statusFailure instanceof Error
        ? statusFailure.message
        : 'PulseChat could not update this status. Please try again.');
    } finally {
      setBusyStatusId(null);
    }
  };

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
          <AppText accessibilityRole="header" variant="heading">Requests & complaints</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && items.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading community requests"
              accessibilityRole="progressbar"
              color={theme.colors.primary}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading submissions…</AppText>
          </View>
        ) : error && items.length === 0 && !community ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Requests unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadRequests()} />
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
                onRefresh={() => void loadRequests(true)}
                tintColor={theme.colors.primary}
              />
            )}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <SurfaceCard style={styles.composerCard}>
              <View style={styles.sectionHeading}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppIcon
                    name={{ ios: 'wrench.and.screwdriver.fill', android: 'construction', web: 'construction' }}
                    size={23}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.headerCopy}>
                  <AppText variant="bodyStrong">Send a private submission</AppText>
                  <AppText variant="caption" tone="secondary">
                    Only you and approved community administrators can read it.
                  </AppText>
                </View>
              </View>

              <AppText variant="captionStrong">Type</AppText>
              <View style={styles.choiceRow}>
                {kinds.map((option) => {
                  const selected = kind === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={option.label}
                      onPress={() => setKind(option.value)}
                      style={[
                        styles.choice,
                        {
                          backgroundColor: selected ? theme.colors.primary : theme.colors.surfaceMuted,
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                        },
                      ]}>
                      <AppText variant="captionStrong" style={{ color: selected ? theme.colors.onPrimary : theme.colors.text }}>
                        {option.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              <AppText variant="captionStrong">Category</AppText>
              <View style={styles.choiceRow}>
                {categories.map((option) => {
                  const selected = category === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={option.label}
                      onPress={() => setCategory(option.value)}
                      style={[
                        styles.choice,
                        {
                          backgroundColor: selected ? theme.colors.primary : theme.colors.surfaceMuted,
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                        },
                      ]}>
                      <AppText variant="captionStrong" style={{ color: selected ? theme.colors.onPrimary : theme.colors.text }}>
                        {option.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              <AppTextField
                label="Title"
                value={title}
                onChangeText={setTitle}
                maxLength={120}
                autoCapitalize="sentences"
                helperText={`${title.length}/120 characters`}
                placeholder="Lift not working"
              />
              <AppTextField
                label="Details"
                value={details}
                onChangeText={setDetails}
                maxLength={2000}
                multiline
                textAlignVertical="top"
                style={styles.detailsInput}
                helperText={`${details.length}/2,000 characters`}
                placeholder="Describe what happened and where…"
              />
              {submitError ? (
                <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                  {submitError}
                </AppText>
              ) : null}
              {notice ? (
                <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">
                  {notice}
                </AppText>
              ) : null}
              <AppButton
                label="Submit privately"
                loading={isSubmitting}
                disabled={!validDraft}
                onPress={() => void submit()}
              />
            </SurfaceCard>

            <View style={styles.feedHeading}>
              <AppText variant="subheading">
                {isAdministrator ? 'Community inbox' : 'Your submissions'}
              </AppText>
              <AppText variant="caption" tone="secondary">
                Newest first · pull down to refresh status
              </AppText>
            </View>

            {statusError ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{statusError}</AppText>
              </View>
            ) : null}

            {statusNotice ? (
              <View
                accessibilityLiveRegion="polite"
                style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="success">{statusNotice}</AppText>
              </View>
            ) : null}

            {error ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}

            {items.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }}
                  title={isAdministrator ? 'Community inbox is empty' : 'No submissions yet'}
                  description="New complaints and service requests will appear here."
                />
              </SurfaceCard>
            ) : items.map((item) => (
              <SurfaceCard key={item.request_id} style={styles.requestCard}>
                <View style={styles.authorRow}>
                  <Avatar
                    name={item.submitter_display_name}
                    uri={getAvatarPublicUrl(item.submitter_avatar_path)}
                    size={42}
                  />
                  <View style={styles.authorCopy}>
                    <AppText variant="captionStrong" numberOfLines={1}>
                      {item.is_mine ? 'You' : item.submitter_display_name}
                    </AppText>
                    <AppText variant="micro" tone="tertiary">
                      {formatRequestDate(item.created_at)}
                    </AppText>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppText variant="micro" tone="primary">{labelForStatus(item.status)}</AppText>
                  </View>
                </View>
                <View style={styles.metadataRow}>
                  <AppText variant="micro" tone="primary">{labelForKind(item.request_kind)}</AppText>
                  <AppText variant="micro" tone="tertiary">·</AppText>
                  <AppText variant="micro" tone="secondary">{labelForCategory(item.category)}</AppText>
                </View>
                <AppText variant="subheading" selectable>{item.title}</AppText>
                <AppText variant="body" selectable>{item.details}</AppText>
                <AppText variant="micro" tone="tertiary">
                  Status updated {formatRequestDate(item.status_changed_at)}
                </AppText>
                {isAdministrator && nextStatusOptions(item.status).length ? (
                  <View style={styles.statusActions}>
                    <AppText variant="captionStrong">Update status</AppText>
                    {nextStatusOptions(item.status).map((option) => (
                      <AppButton
                        key={option.value}
                        label={option.label}
                        variant="secondary"
                        loading={busyStatusId === `${item.request_id}:${option.value}`}
                        disabled={busyStatusId !== null}
                        onPress={() => void changeStatus(item, option.value)}
                      />
                    ))}
                  </View>
                ) : null}
              </SurfaceCard>
            ))}

            {hasMore ? (
              <AppButton
                label="Load older submissions"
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
  composerCard: { padding: 16, gap: 13 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsInput: { minHeight: 120, paddingTop: 14, paddingBottom: 14 },
  feedHeading: { gap: 2 },
  messageBox: { borderRadius: 14, padding: 14 },
  emptyCard: { padding: 18 },
  requestCard: { padding: 16, gap: 12 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorCopy: { flex: 1, gap: 1 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  metadataRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusActions: { gap: 8, paddingTop: 4 },
});
