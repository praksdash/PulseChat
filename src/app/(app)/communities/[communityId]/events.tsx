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
  EmptyState,
  SurfaceCard,
} from '@/components/ui';
import { subscribeToCommunityEventCreatedEvents } from '@/services/community-event-events';
import {
  createCommunityEvent,
  getMyCommunityProfile,
  listCommunityEvents,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { useAppTheme } from '@/theme';
import type { CommunityEvent, CommunityProfile } from '@/types/community';

const PAGE_SIZE = 20;
const eventDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

type ScheduleDraft = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
};

function twoDigits(value: number) {
  return String(value).padStart(2, '0');
}

function localDateInput(date: Date) {
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

function localTimeInput(date: Date) {
  return `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

function defaultSchedule(): ScheduleDraft {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(18, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return {
    startDate: localDateInput(start),
    startTime: localTimeInput(start),
    endDate: localDateInput(end),
    endTime: localTimeInput(end),
  };
}

function parseLocalDateTime(dateText: string, timeText: string) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeText.trim());
  if (!dateMatch || !timeMatch) return null;
  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
  ) return null;
  return date;
}

function formatEventDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Scheduled time unavailable' : eventDateFormatter.format(date);
}

export default function CommunityEventsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [location, setLocation] = useState('');
  const [schedule, setSchedule] = useState<ScheduleDraft>(defaultSchedule);
  const [validationNow, setValidationNow] = useState(() => Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdministrator = community?.my_role === 'owner' || community?.my_role === 'admin';
  const startDate = parseLocalDateTime(schedule.startDate, schedule.startTime);
  const endDate = parseLocalDateTime(schedule.endDate, schedule.endTime);
  const maxStart = validationNow + 366 * 24 * 60 * 60 * 1000;
  const validSchedule = Boolean(
    startDate
    && endDate
    && startDate.getTime() > validationNow
    && startDate.getTime() <= maxStart
    && endDate.getTime() > startDate.getTime()
    && endDate.getTime() <= startDate.getTime() + 7 * 24 * 60 * 60 * 1000,
  );
  const validDraft = title.trim().length >= 2
    && title.trim().length <= 120
    && details.trim().length >= 1
    && details.trim().length <= 2000
    && location.trim().length <= 160
    && validSchedule;

  const loadEvents = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, nextEvents] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityEvents(communityId, undefined, PAGE_SIZE),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setEvents(nextEvents);
      setHasMore(nextEvents.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load community events right now.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    setValidationNow(Date.now());
    void loadEvents();
  }, [loadEvents]));

  useEffect(() => subscribeToCommunityEventCreatedEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadEvents(true);
  }), [communityId, loadEvents]);

  const updateSchedule = (key: keyof ScheduleDraft, value: string) => {
    setValidationNow(Date.now());
    setSchedule((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    if (!communityId || !isAdministrator || !validDraft || !startDate || !endDate || isCreating) return;
    setIsCreating(true);
    setCreateError(null);
    setNotice(null);
    try {
      await createCommunityEvent({
        communityId,
        title,
        details,
        locationLabel: location,
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
      });
      setTitle('');
      setDetails('');
      setLocation('');
      setSchedule(defaultSchedule());
      setNotice('Event added to the community schedule.');
      await loadEvents(true);
    } catch (createFailure) {
      setCreateError(createFailure instanceof Error
        ? createFailure.message
        : 'PulseChat could not create this event. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const loadMore = async () => {
    if (!communityId || isLoadingMore || !hasMore || events.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const older = await listCommunityEvents(communityId, events[events.length - 1], PAGE_SIZE);
      setEvents((current) => {
        const existing = new Set(current.map((event) => event.event_id));
        return [...current, ...older.filter((event) => !existing.has(event.event_id))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load more events.'));
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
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
          <AppText accessibilityRole="header" variant="heading">Community events</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && events.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading community events"
              accessibilityRole="progressbar"
              color={theme.colors.primary}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading events…</AppText>
          </View>
        ) : error && events.length === 0 && !community ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Events unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadEvents()} />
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
                onRefresh={() => void loadEvents(true)}
                tintColor={theme.colors.primary}
              />
            )}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            {isAdministrator ? (
              <SurfaceCard style={styles.composerCard}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'calendar.badge.plus', android: 'event', web: 'event' }}
                      size={23}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong">Add an event</AppText>
                    <AppText variant="caption" tone="secondary">
                      Publish one scheduled activity for approved members.
                    </AppText>
                  </View>
                </View>
                <AppTextField
                  label="Event title"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={120}
                  helperText={`${title.length}/120 characters`}
                  placeholder="Annual residents meeting"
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
                  placeholder="Add the purpose and any preparation needed…"
                />
                <AppTextField
                  label="Location (optional)"
                  value={location}
                  onChangeText={setLocation}
                  maxLength={160}
                  helperText={`${location.length}/160 characters`}
                  placeholder="Community hall"
                />
                <AppText variant="captionStrong">Start</AppText>
                <View style={styles.scheduleRow}>
                  <View style={styles.scheduleField}>
                    <AppTextField
                      label="Date"
                      value={schedule.startDate}
                      onChangeText={(value) => updateSchedule('startDate', value)}
                      maxLength={10}
                      placeholder="YYYY-MM-DD"
                    />
                  </View>
                  <View style={styles.scheduleField}>
                    <AppTextField
                      label="Time"
                      value={schedule.startTime}
                      onChangeText={(value) => updateSchedule('startTime', value)}
                      maxLength={5}
                      placeholder="HH:MM"
                    />
                  </View>
                </View>
                <AppText variant="captionStrong">End</AppText>
                <View style={styles.scheduleRow}>
                  <View style={styles.scheduleField}>
                    <AppTextField
                      label="Date"
                      value={schedule.endDate}
                      onChangeText={(value) => updateSchedule('endDate', value)}
                      maxLength={10}
                      placeholder="YYYY-MM-DD"
                    />
                  </View>
                  <View style={styles.scheduleField}>
                    <AppTextField
                      label="Time"
                      value={schedule.endTime}
                      onChangeText={(value) => updateSchedule('endTime', value)}
                      maxLength={5}
                      placeholder="HH:MM"
                    />
                  </View>
                </View>
                <AppText variant="micro" tone={validSchedule ? 'tertiary' : 'danger'}>
                  Use this phone&apos;s local time in YYYY-MM-DD and 24-hour HH:MM format. End must be within seven days.
                </AppText>
                {createError ? (
                  <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                    {createError}
                  </AppText>
                ) : null}
                {notice ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">{notice}</AppText>
                ) : null}
                <AppButton
                  label="Publish event"
                  loading={isCreating}
                  disabled={!validDraft}
                  onPress={() => void submit()}
                />
              </SurfaceCard>
            ) : null}

            <View style={styles.feedHeading}>
              <AppText variant="subheading">Upcoming schedule</AppText>
              <AppText variant="caption" tone="secondary">Soonest first · approved members only</AppText>
            </View>
            {error ? (
              <View accessibilityRole="alert" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}
            {events.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'calendar', android: 'event', web: 'event' }}
                  title="No upcoming events"
                  description="Administrator-created activities will appear here."
                />
              </SurfaceCard>
            ) : events.map((communityEvent) => (
              <SurfaceCard key={communityEvent.event_id} style={styles.eventCard}>
                <View style={styles.eventHeading}>
                  <View style={[styles.dateIcon, { backgroundColor: theme.colors.primarySoft }]}>
                    <AppIcon
                      name={{ ios: 'calendar', android: 'event', web: 'event' }}
                      size={22}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="subheading" selectable>{communityEvent.title}</AppText>
                    <AppText variant="caption" tone="primary">
                      {formatEventDate(communityEvent.starts_at)}
                    </AppText>
                  </View>
                </View>
                <AppText variant="body" selectable>{communityEvent.details}</AppText>
                <View style={styles.metadata}>
                  <AppIcon
                    name={{ ios: 'clock.fill', android: 'schedule', web: 'schedule' }}
                    size={17}
                    color={theme.colors.textSecondary}
                  />
                  <AppText variant="caption" tone="secondary">
                    Ends {formatEventDate(communityEvent.ends_at)}
                  </AppText>
                </View>
                {communityEvent.location_label ? (
                  <View style={styles.metadata}>
                    <AppIcon
                      name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }}
                      size={17}
                      color={theme.colors.textSecondary}
                    />
                    <AppText variant="caption" tone="secondary" selectable>
                      {communityEvent.location_label}
                    </AppText>
                  </View>
                ) : null}
                <AppText variant="micro" tone="tertiary">
                  Published by {communityEvent.creator_display_name}
                </AppText>
              </SurfaceCard>
            ))}
            {hasMore ? (
              <AppButton
                label="Load later events"
                variant="secondary"
                loading={isLoadingMore}
                onPress={() => void loadMore()}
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
  detailsInput: { minHeight: 112, paddingTop: 14, paddingBottom: 14 },
  scheduleRow: { flexDirection: 'row', gap: 10 },
  scheduleField: { flex: 1 },
  feedHeading: { gap: 2 },
  messageBox: { borderRadius: 14, padding: 14 },
  emptyCard: { padding: 18 },
  eventCard: { padding: 16, gap: 12 },
  eventHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  dateIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metadata: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});
