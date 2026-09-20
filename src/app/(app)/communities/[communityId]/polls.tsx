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
import { subscribeToCommunityPollEvents } from '@/services/community-poll-events';
import {
  createCommunityPoll,
  getMyCommunityProfile,
  listCommunityPolls,
  voteInCommunityPoll,
} from '@/services/community-service';
import { getAuthenticatedRequestError } from '@/services/network-error-service';
import { useAppTheme } from '@/theme';
import type { CommunityPoll, CommunityProfile } from '@/types/community';

const PAGE_SIZE = 20;
const pollDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatPollDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Created recently' : pollDateFormatter.format(date);
}

export default function CommunityPollsScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ communityId?: string | string[] }>();
  const communityId = Array.isArray(params.communityId) ? params.communityId[0] : params.communityId;
  const [community, setCommunity] = useState<CommunityProfile | null>(null);
  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [selectedByPoll, setSelectedByPoll] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [busyPollId, setBusyPollId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [voteNotice, setVoteNotice] = useState<string | null>(null);

  const isAdministrator = community?.my_role === 'owner' || community?.my_role === 'admin';
  const normalizedQuestion = question.trim();
  const normalizedOptions = options.map((option) => option.trim());
  const uniqueOptions = new Set(normalizedOptions.map((option) => option.toLocaleLowerCase()));
  const validDraft = normalizedQuestion.length >= 5
    && normalizedQuestion.length <= 200
    && normalizedOptions.length >= 2
    && normalizedOptions.length <= 6
    && normalizedOptions.every((option) => option.length >= 1 && option.length <= 100)
    && uniqueOptions.size === normalizedOptions.length;

  const loadPolls = useCallback(async (refresh = false) => {
    if (!communityId) {
      setError('This community link is invalid.');
      setIsLoading(false);
      return;
    }
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [profile, nextPolls] = await Promise.all([
        getMyCommunityProfile(communityId),
        listCommunityPolls(communityId, undefined, PAGE_SIZE),
      ]);
      if (!profile) throw new Error('This community is unavailable or you are not an approved member.');
      setCommunity(profile);
      setPolls(nextPolls);
      setHasMore(nextPolls.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load community polls right now.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [communityId]);

  useFocusEffect(useCallback(() => {
    void loadPolls();
  }, [loadPolls]));

  useEffect(() => subscribeToCommunityPollEvents((event) => {
    if (event.communityId !== communityId) return;
    void loadPolls(true);
  }), [communityId, loadPolls]);

  const updateOption = (index: number, value: string) => {
    setOptions((current) => current.map((option, optionIndex) => (
      optionIndex === index ? value : option
    )));
  };

  const createPoll = async () => {
    if (!communityId || !validDraft || isCreating || !isAdministrator) return;
    setIsCreating(true);
    setCreateError(null);
    setCreateNotice(null);
    try {
      await createCommunityPoll({
        communityId,
        question: normalizedQuestion,
        options: normalizedOptions,
      });
      setQuestion('');
      setOptions(['', '']);
      setCreateNotice('Poll created for approved community members.');
      await loadPolls(true);
    } catch (createFailure) {
      setCreateError(createFailure instanceof Error
        ? createFailure.message
        : 'PulseChat could not create this poll. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const submitVote = async (poll: CommunityPoll) => {
    const optionId = selectedByPoll[poll.pollId];
    if (!communityId || !optionId || poll.myOptionId || busyPollId) return;
    setBusyPollId(poll.pollId);
    setVoteError(null);
    setVoteNotice(null);
    try {
      const result = await voteInCommunityPoll({ communityId, pollId: poll.pollId, optionId });
      setVoteNotice(result.result_code === 'already_voted'
        ? 'Your earlier vote is already recorded and cannot be changed.'
        : 'Your vote was recorded.');
      await loadPolls(true);
    } catch (voteFailure) {
      setVoteError(voteFailure instanceof Error
        ? voteFailure.message
        : 'PulseChat could not record this vote. Please try again.');
    } finally {
      setBusyPollId(null);
    }
  };

  const loadOlder = async () => {
    if (!communityId || isLoadingMore || !hasMore || polls.length === 0) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const cursor = polls[polls.length - 1];
      const older = await listCommunityPolls(communityId, cursor, PAGE_SIZE);
      setPolls((current) => {
        const existing = new Set(current.map((poll) => poll.pollId));
        return [...current, ...older.filter((poll) => !existing.has(poll.pollId))];
      });
      setHasMore(older.length === PAGE_SIZE);
    } catch (loadError) {
      setError(getAuthenticatedRequestError(loadError, 'Unable to load older polls.'));
    } finally {
      setIsLoadingMore(false);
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
          <AppText accessibilityRole="header" variant="heading">Community polls</AppText>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {community?.name ?? 'Approved members only'}
          </AppText>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {isLoading && polls.length === 0 ? (
          <View style={styles.centerState}>
            <ActivityIndicator
              accessibilityLabel="Loading community polls"
              accessibilityRole="progressbar"
              color={theme.colors.primary}
              size="large"
            />
            <AppText variant="caption" tone="secondary">Loading polls…</AppText>
          </View>
        ) : error && polls.length === 0 && !community ? (
          <View style={styles.centerState}>
            <EmptyState
              icon={{ ios: 'lock.shield', android: 'shield', web: 'shield' }}
              title="Polls unavailable"
              description={error}
            />
            <View style={styles.actionWidth}>
              <AppButton label="Try again" variant="secondary" onPress={() => void loadPolls()} />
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
                onRefresh={() => void loadPolls(true)}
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
                      name={{ ios: 'chart.bar.fill', android: 'poll', web: 'poll' }}
                      size={23}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={styles.headerCopy}>
                    <AppText variant="bodyStrong">Create a single-choice poll</AppText>
                    <AppText variant="caption" tone="secondary">
                      Each approved member gets one vote that cannot be changed.
                    </AppText>
                  </View>
                </View>
                <AppTextField
                  label="Question"
                  value={question}
                  onChangeText={setQuestion}
                  maxLength={200}
                  autoCapitalize="sentences"
                  helperText={`${question.length}/200 characters · minimum 5`}
                  placeholder="Which date works best?"
                />
                {options.map((option, index) => (
                  <AppTextField
                    key={`poll-option-${index + 1}`}
                    label={`Option ${index + 1}`}
                    value={option}
                    onChangeText={(value) => updateOption(index, value)}
                    maxLength={100}
                    autoCapitalize="sentences"
                    helperText={`${option.length}/100 characters`}
                    placeholder={index === 0 ? 'Saturday' : index === 1 ? 'Sunday' : 'Another choice'}
                  />
                ))}
                <View style={styles.composerActions}>
                  {options.length < 6 ? (
                    <AppButton
                      label="Add option"
                      variant="secondary"
                      onPress={() => setOptions((current) => [...current, ''])}
                    />
                  ) : null}
                  {options.length > 2 ? (
                    <AppButton
                      label="Remove last option"
                      variant="secondary"
                      onPress={() => setOptions((current) => current.slice(0, -1))}
                    />
                  ) : null}
                </View>
                {createError ? (
                  <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" variant="caption" tone="danger">
                    {createError}
                  </AppText>
                ) : null}
                {createNotice ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">
                    {createNotice}
                  </AppText>
                ) : null}
                <AppButton
                  label="Create poll"
                  loading={isCreating}
                  disabled={!validDraft}
                  onPress={() => void createPoll()}
                />
              </SurfaceCard>
            ) : null}

            <View style={styles.feedHeading}>
              <AppText variant="subheading">Member polls</AppText>
              <AppText variant="caption" tone="secondary">Newest first · aggregate results only</AppText>
            </View>

            {voteError ? (
              <View accessibilityRole="alert" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{voteError}</AppText>
              </View>
            ) : null}
            {voteNotice ? (
              <View accessibilityLiveRegion="polite" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="success">{voteNotice}</AppText>
              </View>
            ) : null}
            {error ? (
              <View accessibilityRole="alert" style={[styles.messageBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                <AppText variant="caption" tone="danger">{error}</AppText>
              </View>
            ) : null}

            {polls.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <EmptyState
                  icon={{ ios: 'chart.bar', android: 'poll', web: 'poll' }}
                  title="No community polls yet"
                  description="Administrator-created polls will appear here."
                />
              </SurfaceCard>
            ) : polls.map((poll) => (
              <SurfaceCard key={poll.pollId} style={styles.pollCard}>
                <AppText variant="subheading" selectable>{poll.question}</AppText>
                <AppText variant="micro" tone="tertiary">
                  {poll.creatorDisplayName} · {formatPollDate(poll.createdAt)}
                </AppText>
                <View accessibilityRole="radiogroup" style={styles.optionList}>
                  {poll.options.map((option) => {
                    const selected = (poll.myOptionId ?? selectedByPoll[poll.pollId]) === option.id;
                    const percentage = poll.totalVotes > 0
                      ? Math.round((option.voteCount / poll.totalVotes) * 100)
                      : 0;
                    return (
                      <Pressable
                        key={option.id}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected, disabled: Boolean(poll.myOptionId) }}
                        accessibilityLabel={`${option.label}, ${option.voteCount} vote${option.voteCount === 1 ? '' : 's'}`}
                        disabled={Boolean(poll.myOptionId)}
                        onPress={() => setSelectedByPoll((current) => ({ ...current, [poll.pollId]: option.id }))}
                        style={[
                          styles.option,
                          {
                            backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                            borderColor: selected ? theme.colors.primary : theme.colors.border,
                          },
                        ]}>
                        <View style={[
                          styles.radio,
                          { borderColor: selected ? theme.colors.primary : theme.colors.textSecondary },
                        ]}>
                          {selected ? <View style={[styles.radioDot, { backgroundColor: theme.colors.primary }]} /> : null}
                        </View>
                        <AppText variant="body" style={styles.optionLabel}>{option.label}</AppText>
                        <AppText variant="caption" tone="secondary">
                          {option.voteCount} · {percentage}%
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <AppText variant="micro" tone="tertiary">
                  {poll.totalVotes} vote{poll.totalVotes === 1 ? '' : 's'} · voter identities stay private
                </AppText>
                {poll.myOptionId ? (
                  <AppText accessibilityLiveRegion="polite" variant="caption" tone="success">
                    Your vote is recorded and cannot be changed.
                  </AppText>
                ) : (
                  <AppButton
                    label="Submit vote"
                    loading={busyPollId === poll.pollId}
                    disabled={!selectedByPoll[poll.pollId] || busyPollId !== null}
                    onPress={() => void submitVote(poll)}
                  />
                )}
              </SurfaceCard>
            ))}

            {hasMore ? (
              <AppButton
                label="Load older polls"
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
  composerActions: { gap: 8 },
  feedHeading: { gap: 2 },
  messageBox: { borderRadius: 14, padding: 14 },
  emptyCard: { padding: 18 },
  pollCard: { padding: 16, gap: 12 },
  optionList: { gap: 8 },
  option: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionLabel: { flex: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
