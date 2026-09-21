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
  ConfirmActionModal,
  EmptyState,
  SurfaceCard,
} from '@/components/ui';
import { subscribeToCommunityEmergencyAlertCreatedEvents } from '@/services/community-emergency-alert-events';
import {
  getMyCommunityProfile,
  listCommunityEmergencyAlerts,
  publishCommunityEmergencyAlert,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { useAppTheme } from '@/theme';
import type { CommunityEmergencyAlert, CommunityProfile } from '@/types/community';

const PAGE_SIZE = 20;
const alertDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatAlertDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : alertDateFormatter.format(date);
}

export default function CommunityEmergencyAlertsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [alerts, setAlerts] = useState<CommunityEmergencyAlert[]>([]);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdministrator = community?.my_role === 'owner' || community?.my_role === 'admin';
  const validDraft = title.trim().length >= 2
    && title.trim().length <= 100
    && instructions.trim().length >= 1
    && instructions.trim().length <= 1000;

  const loadAlerts = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, nextAlerts] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityEmergencyAlerts(communityId, undefined, PAGE_SIZE),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setAlerts(nextAlerts);
      setHasMore(nextAlerts.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load emergency alerts right now.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadAlerts();
  }, [loadAlerts]));

  useEffect(() => subscribeToCommunityEmergencyAlertCreatedEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadAlerts(true);
  }), [communityId, loadAlerts]);

  const publishAlert = async () => {
    if (!communityId || !isAdministrator || !validDraft || isPublishing) return;
    setShowConfirmation(false);
    setIsPublishing(true);
    setPublishError(null);
    setNotice(null);
    try {
      await publishCommunityEmergencyAlert({ communityId, title, instructions });
      setTitle('');
      setInstructions('');
      setNotice('Emergency alert published for 24 hours.');
      await loadAlerts(true);
    } catch (publishFailure) {
      setPublishError(publishFailure instanceof Error
        ? publishFailure.message
        : 'PulseChat could not publish this alert. Please try again.');
    } finally {
      setIsPublishing(false);
    }
  };

  const loadMore = async () => {
    if (!communityId || isLoadingMore || !hasMore || alerts.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const older = await listCommunityEmergencyAlerts(
        communityId,
        alerts[alerts.length - 1],
        PAGE_SIZE,
      );
      setAlerts((current) => {
        const existing = new Set(current.map((alert) => alert.alert_id));
        return [...current, ...older.filter((alert) => !existing.has(alert.alert_id))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load more emergency alerts.'));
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
          <AppText accessibilityRole="header" variant="heading">Emergency alerts</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && alerts.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading emergency alerts"
              accessibilityRole="progressbar"
              color={theme.colors.danger}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading alerts…</AppText>
          </View>
        ) : error && alerts.length === 0 && !community ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Emergency alerts unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadAlerts()} />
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
                onRefresh={() => void loadAlerts(true)}
                tintColor={theme.colors.danger}
              />
            )}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <View accessibilityRole="alert" style={[styles.warningBox, { borderColor: theme.colors.danger }]}>
              <AppIcon
                name={{ ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' }}
                size={24}
                color={theme.colors.danger}
              />
              <View style={styles.headerCopy}>
                <AppText variant="bodyStrong" tone="danger">Urgent community information</AppText>
                <AppText variant="caption" tone="secondary">
                  Alerts are visible in PulseChat for 24 hours. This is not an emergency-services replacement.
                </AppText>
              </View>
            </View>

            {isAdministrator ? (
              <SurfaceCard style={styles.composerCard}>
                <View style={styles.sectionHeading}>
                  <View style={[styles.iconBox, { borderColor: theme.colors.danger }]}>
                    <AppIcon
                      name={{ ios: 'exclamationmark.triangle.fill', android: 'campaign', web: 'campaign' }}
                      size={23}
                      color={theme.colors.danger}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong">Publish an emergency alert</AppText>
                    <AppText variant="caption" tone="secondary">
                      Use only for immediate safety or essential-service instructions.
                    </AppText>
                  </View>
                </View>
                <AppTextField
                  label="Emergency title"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={100}
                  helperText={`${title.length}/100 characters`}
                  placeholder="Water supply interruption"
                />
                <AppTextField
                  label="Instructions"
                  value={instructions}
                  onChangeText={setInstructions}
                  maxLength={1000}
                  multiline
                  textAlignVertical="top"
                  style={styles.instructionsInput}
                  helperText={`${instructions.length}/1,000 characters`}
                  placeholder="Explain what happened and what residents should do now…"
                />
                <AppText variant="micro" tone="tertiary">
                  In-app only. Publishing does not send SMS or contact emergency services.
                </AppText>
                {publishError ? (
                  <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                    {publishError}
                  </AppText>
                ) : null}
                {notice ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">{notice}</AppText>
                ) : null}
                <AppButton
                  label="Review emergency alert"
                  variant="danger"
                  loading={isPublishing}
                  disabled={!validDraft}
                  onPress={() => setShowConfirmation(true)}
                />
              </SurfaceCard>
            ) : null}

            <View style={styles.feedHeading}>
              <AppText variant="subheading">Active alerts</AppText>
              <AppText variant="caption" tone="secondary">Newest first · approved members only</AppText>
            </View>
            {error ? (
              <View accessibilityRole="alert" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}
            {alerts.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' }}
                  title="No active emergency alerts"
                  description="Administrator alerts remain visible here for 24 hours."
                />
              </SurfaceCard>
            ) : alerts.map((alert) => (
              <SurfaceCard key={alert.alert_id} style={[styles.alertCard, { borderColor: theme.colors.danger }]}>
                <View style={styles.alertHeading}>
                  <AppIcon
                    name={{ ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' }}
                    size={24}
                    color={theme.colors.danger}
                  />
                  <View style={styles.headerCopy}>
                    <AppText variant="subheading" tone="danger" selectable>{alert.title}</AppText>
                    <AppText variant="micro" tone="secondary">
                      Published {formatAlertDate(alert.published_at)}
                    </AppText>
                  </View>
                </View>
                <AppText variant="body" selectable>{alert.instructions}</AppText>
                <AppText variant="caption" tone="secondary">
                  Visible until {formatAlertDate(alert.expires_at)}
                </AppText>
                <AppText variant="micro" tone="tertiary">
                  Published by {alert.creator_display_name}
                </AppText>
              </SurfaceCard>
            ))}
            {hasMore ? (
              <AppButton
                label="Load older active alerts"
                variant="secondary"
                loading={isLoadingMore}
                onPress={() => void loadMore()}
              />
            ) : null}
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <ConfirmActionModal
        visible={showConfirmation}
        title="Publish emergency alert?"
        message="This alert will immediately appear to approved members for 24 hours. It cannot be edited or deleted in this phase."
        confirmLabel="Publish alert"
        destructive
        loading={isPublishing}
        onConfirm={() => void publishAlert()}
        onCancel={() => setShowConfirmation(false)}
      />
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
  warningBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  composerCard: { padding: 16, gap: 13 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  instructionsInput: { minHeight: 112, paddingTop: 14, paddingBottom: 14 },
  feedHeading: { gap: 2 },
  messageBox: { borderRadius: 14, padding: 14 },
  emptyCard: { padding: 18 },
  alertCard: { padding: 16, gap: 12, borderWidth: 1 },
  alertHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
});
