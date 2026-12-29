import { useRouter } from 'expo-router';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/Text';
import {
  AtlasIcon,
  JournalIcon,
  LocateIcon,
  LockIcon,
  PeopleIcon,
  PlusIcon,
  ShareLocationIcon,
  StoryIcon,
  type IconProps,
} from '@/ui/icons';
import { useLaptopLayout } from '@/ui/laptop';
import { theme } from '@/ui/theme';
import { actionsFor, type CaptureAction, type CaptureAudience } from './captureActions';
import { t, tk } from '@/i18n';

const sections: Record<CaptureAudience, { title: string; note: string; tint: string }> = {
  private: {
    title: tk('Just for you'),
    note: tk('Private. Never shared.'),
    tint: theme.color.brand,
  },
  social: {
    title: tk('With friends'),
    note: tk('You choose who sees it first.'),
    tint: theme.social.accent,
  },
};

const ICONS: Record<string, ComponentType<IconProps>> = {
  'new-moment': JournalIcon,
  'check-in': LocateIcon,
  'save-place': PlusIcon,
  'start-journey': AtlasIcon,
  'new-story': StoryIcon,
  'share-location': ShareLocationIcon,
};

function Tile({ action, tint }: { action: CaptureAction; tint: string }) {
  const router = useRouter();
  const laptop = useLaptopLayout();
  const Icon = ICONS[action.id] ?? PlusIcon;
  // A laptop has no GPS: say where the action lives instead of offering it. An iPhone runs the same
  // web build and does have one, so it keeps these (ADR 0024).
  const onPhoneOnly = Boolean(action.phoneOnly) && laptop;
  const href = onPhoneOnly ? undefined : action.href;
  const note = onPhoneOnly
    ? t('On your phone')
    : !href
      ? `Arrives in ${action.availableIn}`
      : t(action.description);
  const ink = href ? tint : theme.color.textSecondary;
  const body = (
    <>
      <View style={[styles.iconWrap, { borderColor: ink }]}>
        <Icon color={ink} />
      </View>
      <Text variant="label" color={ink}>
        {t(action.title)}
      </Text>
      <Text variant="caption" color={theme.color.textSecondary}>
        {note}
      </Text>
    </>
  );
  if (!href) {
    return (
      <View
        style={[styles.tile, styles.tileOff]}
        accessible
        accessibilityState={{ disabled: true }}
        accessibilityLabel={`${t(action.title)}. ${
          onPhoneOnly
            ? t('Available in the phone app.')
            : `Not available yet, arrives in ${action.availableIn}.`
        }`}
        testID={`capture-${action.id}`}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${t(action.title)}. ${t(action.description)}`}
      testID={`capture-${action.id}`}
      onPress={() => router.replace(href)}
    >
      {body}
    </Pressable>
  );
}

function Section({ audience }: { audience: CaptureAudience }) {
  const s = sections[audience];
  const Icon = audience === 'private' ? LockIcon : PeopleIcon;
  return (
    <View style={styles.section} testID={`capture-section-${audience}`}>
      <View style={styles.sectionHeader}>
        <Icon color={s.tint} />
        <Text variant="h3" color={s.tint}>
          {t(s.title)}
        </Text>
      </View>
      <Text variant="caption" color={theme.color.textSecondary}>
        {t(s.note)}
      </Text>
      <View style={styles.grid}>
        {actionsFor(audience).map((a) => (
          <Tile key={a.id} action={a} tint={s.tint} />
        ))}
      </View>
    </View>
  );
}

/**
 * The Compass capture sheet: one tap to what you want to do, as tiles with an icon and a few
 * words. Private and social actions stay in separate groups, so it is always clear which side of
 * the privacy boundary an action is on (DESIGN_SYSTEM §8).
 */
export function CaptureSheet() {
  return (
    <View style={styles.container}>
      <Section audience="private" />
      <Section audience="social" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: theme.space.xl },
  section: { gap: theme.space.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md, marginTop: theme.space.xs },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 120,
    gap: theme.space.xs,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    ...theme.shadow,
  },
  tileOff: { opacity: 0.6 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.space.xs,
  },
});
