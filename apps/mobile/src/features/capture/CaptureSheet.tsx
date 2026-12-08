import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/Text';
import { LockIcon, PeopleIcon } from '@/ui/icons';
import { theme } from '@/ui/theme';
import { actionsFor, type CaptureAction, type CaptureAudience } from './captureActions';
import { t } from '@/i18n';

const sections: Record<CaptureAudience, { title: string; note: string; tint: string; bg: string }> =
  {
    private: {
      get title() {
        return t('Private');
      },
      get note() {
        return t('Only you can see these. Nothing here is ever shared automatically.');
      },
      tint: theme.color.brand,
      bg: theme.color.surface,
    },
    social: {
      get title() {
        return t('Share with friends');
      },
      get note() {
        return t('You choose the audience and duration before anything is shared.');
      },
      tint: theme.social.accent,
      bg: theme.palette.parchment[50],
    },
  };

function ActionRow({ action, tint }: { action: CaptureAction; tint: string }) {
  const router = useRouter();
  if (action.href) {
    const href = action.href;
    return (
      <Pressable
        style={[styles.row, styles.rowReady]}
        accessibilityRole="button"
        accessibilityLabel={`${action.title}. ${action.description}`}
        testID={`capture-${action.id}`}
        onPress={() => router.replace(href)}
      >
        <View style={styles.rowText}>
          <Text variant="label" color={tint}>
            {action.title}
          </Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            {action.description}
          </Text>
        </View>
        <Text variant="label" color={tint} style={styles.soon}>
          {t('Open')}
        </Text>
      </Pressable>
    );
  }
  return (
    <View
      style={styles.row}
      accessible
      accessibilityState={{ disabled: true }}
      accessibilityLabel={t('{title}. {description} Not available yet, arrives in {availableIn}.', {
        title: action.title,
        description: action.description,
        availableIn: action.availableIn,
      })}
      testID={`capture-${action.id}`}
    >
      <View style={styles.rowText}>
        <Text variant="label" color={tint}>
          {action.title}
        </Text>
        <Text variant="bodySm" color={theme.color.textSecondary}>
          {action.description}
        </Text>
      </View>
      <Text variant="caption" color={theme.color.textSecondary} style={styles.soon}>
        {action.availableIn}
      </Text>
    </View>
  );
}

function Section({ audience }: { audience: CaptureAudience }) {
  const s = sections[audience];
  const Icon = audience === 'private' ? LockIcon : PeopleIcon;
  return (
    <View
      style={[
        styles.section,
        { backgroundColor: s.bg, borderColor: audience === 'social' ? s.tint : theme.hairline },
      ]}
      testID={`capture-section-${audience}`}
    >
      <View style={styles.sectionHeader}>
        <Icon color={s.tint} />
        <Text variant="h3" color={s.tint}>
          {s.title}
        </Text>
      </View>
      <Text variant="caption" color={theme.color.textSecondary}>
        {s.note}
      </Text>
      {actionsFor(audience).map((a) => (
        <ActionRow key={a.id} action={a} tint={s.tint} />
      ))}
    </View>
  );
}

/**
 * The Compass capture sheet. Private and social actions are visually and
 * structurally separate, so it is always clear which side of the privacy
 * boundary an action is on.
 */
export function CaptureSheet() {
  return (
    <View style={styles.container}>
      <Section audience="private" />
      <Section audience="social" />
      <Text variant="caption" color={theme.color.textSecondary} style={styles.footer}>
        {t('Actions marked with a phase arrive later in the build. Nothing here is simulated.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: theme.space.lg },
  section: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    padding: theme.space.lg,
    gap: theme.space.sm,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.md,
    borderTopWidth: 1,
    borderTopColor: theme.hairline,
    opacity: 0.75,
  },
  rowReady: { opacity: 1, minHeight: 44 },
  rowText: { flex: 1, gap: 2 },
  soon: { textAlign: 'right' },
  footer: { textAlign: 'center' },
});
