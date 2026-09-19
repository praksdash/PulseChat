import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, AppTextField, SurfaceCard } from '@/components/ui';
import { useConnectivity } from '@/hooks/use-connectivity';
import { requestCommunityMembership } from '@/services/community-service';
import { useAppTheme } from '@/theme';
import type { ResidentRelationship } from '@/types/community';

const relationshipOptions: Array<{ value: ResidentRelationship; label: string }> = [
  { value: 'owner', label: 'Owner' },
  { value: 'tenant', label: 'Tenant' },
  { value: 'family_member', label: 'Family member' },
  { value: 'other', label: 'Other' },
];

function formatJoinCode(value: string) {
  const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  return compact.match(/.{1,4}/g)?.join('-') ?? '';
}

export default function JoinCommunityScreen() {
  const theme = useAppTheme();
  const { isOnline } = useConnectivity();
  const [joinCode, setJoinCode] = useState('');
  const [buildingLabel, setBuildingLabel] = useState('');
  const [unitLabel, setUnitLabel] = useState('');
  const [relationship, setRelationship] = useState<ResidentRelationship | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = useMemo(() => (
    joinCode.replace(/-/g, '').length === 16
    && buildingLabel.trim().length >= 1
    && buildingLabel.trim().length <= 80
    && unitLabel.trim().length >= 1
    && unitLabel.trim().length <= 40
    && isOnline
    && !isSubmitting
  ), [buildingLabel, isOnline, isSubmitting, joinCode, unitLabel]);

  const submit = async () => {
    if (!canSubmit) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await requestCommunityMembership({
        joinCode,
        buildingLabel,
        unitLabel,
        residentRelationship: relationship,
      });
      router.replace('/communities');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'PulseChat could not submit this request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to communities"
            onPress={() => router.canGoBack() ? router.back() : router.replace('/communities')}
            style={styles.roundButton}>
            <AppIcon
              name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
              size={24}
              color={theme.colors.text}
            />
          </Pressable>
          <View style={styles.headerCopy}>
            <AppText accessibilityRole="header" variant="heading">Join community</AppText>
            <AppText variant="caption" tone="secondary">Request administrator approval</AppText>
          </View>
        </View>

        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}>
          <SurfaceCard style={styles.infoCard}>
            <View style={[styles.iconCircle, { backgroundColor: theme.colors.primarySoft }]}>
              <AppIcon
                name={{ ios: 'key.fill', android: 'key', web: 'key' }}
                size={25}
                color={theme.colors.primary}
              />
            </View>
            <View style={styles.infoCopy}>
              <AppText variant="bodyStrong">Use the code shared by your society</AppText>
              <AppText variant="caption" tone="secondary">
                Your request stays pending until a community administrator reviews it.
              </AppText>
            </View>
          </SurfaceCard>

          <View style={styles.form}>
            <AppTextField
              label="Community code"
              value={joinCode}
              onChangeText={(value) => setJoinCode(formatJoinCode(value))}
              placeholder="ABCD-EFGH-IJKL-MNOP"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={19}
              helperText="16 letters or numbers from the community owner."
            />
            <AppTextField
              label="Building or block"
              value={buildingLabel}
              onChangeText={setBuildingLabel}
              placeholder="Tower A"
              autoCapitalize="words"
              maxLength={80}
              helperText="Use the label your society recognises; do not enter a full address."
            />
            <AppTextField
              label="Flat, house or unit"
              value={unitLabel}
              onChangeText={setUnitLabel}
              placeholder="A-204"
              autoCapitalize="characters"
              maxLength={40}
            />

            <View style={styles.relationshipGroup} accessibilityRole="radiogroup">
              <AppText variant="captionStrong">Relationship (optional)</AppText>
              <View style={styles.relationshipOptions}>
                {relationshipOptions.map((option) => {
                  const selected = relationship === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="radio"
                      accessibilityLabel={option.label}
                      accessibilityState={{ checked: selected }}
                      onPress={() => setRelationship(selected ? null : option.value)}
                      style={({ pressed }) => [
                        styles.relationshipOption,
                        {
                          backgroundColor: selected
                            ? theme.colors.primarySoft
                            : theme.colors.surface,
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}>
                      <AppText variant="captionStrong" tone={selected ? 'primary' : 'secondary'}>
                        {option.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {error ? (
            <AppText
              accessibilityLiveRegion="assertive"
              accessibilityRole="alert"
              variant="caption"
              tone="danger"
              style={styles.centerText}>
              {error}
            </AppText>
          ) : null}
          {!isOnline ? (
            <AppText accessibilityLiveRegion="polite" variant="caption" tone="secondary" style={styles.centerText}>
              Connect to the internet before requesting membership.
            </AppText>
          ) : null}

          <AppButton
            label="Request membership"
            icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
            loading={isSubmitting}
            disabled={!canSubmit}
            onPress={() => void submit()}
          />
          <AppText variant="micro" tone="tertiary" style={styles.privacyNote}>
            Never include a phone number, login email, government ID or document in these fields.
          </AppText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  keyboardView: { flex: 1 },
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
  content: { padding: 18, paddingBottom: 36, gap: 20 },
  infoCard: { padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCopy: { flex: 1, gap: 4 },
  form: { gap: 16 },
  relationshipGroup: { gap: 8 },
  relationshipOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  relationshipOption: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: { textAlign: 'center' },
  privacyNote: { textAlign: 'center', paddingHorizontal: 12 },
});
