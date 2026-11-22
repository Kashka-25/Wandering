import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Skeleton } from '@/ui/Skeleton';
import { theme } from '@/ui/theme';
import { celestialEnabled } from './birthDetails';
import { useMembership } from './membership';

/**
 * The Celestial Atlas is for members (Cassidy, 22 November 2026). Anyone else is shown the
 * membership screen, with its preview, Ko-fi link and gift codes.
 */
export function MembersOnly({ children }: { children: ReactNode }) {
  const { access, fresh } = useMembership();
  if (!celestialEnabled()) return <Redirect href="/profile" />;
  // A remembered "yes" opens at once; a "no" is only acted on once the server has confirmed it.
  if (!access || (!access.member && !fresh)) {
    return (
      <View style={styles.wait}>
        <Skeleton height={220} />
      </View>
    );
  }
  if (!access.member) return <Redirect href="/celestial" />;
  return <>{children}</>;
}

const styles = StyleSheet.create({
  wait: { flex: 1, padding: theme.space.lg, backgroundColor: theme.color.background },
});
