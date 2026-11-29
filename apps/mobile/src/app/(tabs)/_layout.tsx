import { Tabs, useRouter, useSegments } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
// The brand compass rose: the app icon without the star above and the globe below.
import compassEmblem from '../../../assets/compass-emblem.png';
import { AtlasIcon, JournalIcon, PlanIcon, SocialIcon } from '@/ui/icons';
import { useUnreadCount } from '@/features/social/notificationsApi';
import { ImmersiveProvider, useImmersive } from '@/features/map/immersive';
import { LivingCompass } from '@/ui/LivingCompass';
import { TAB_BAR_HEIGHT } from '@/ui/MapScreen';

import { theme } from '@/ui/theme';

/**
 * Four destinations plus the central Compass capture action (DESIGN_SYSTEM §8).
 * Atlas and Social sit side by side, so either map is one tap away.
 */
export default function TabsLayout() {
  // Android draws edge to edge: the tab bar sits above the system navigation bar, not under it.
  const insets = useSafeAreaInsets();
  // New friend requests, reactions and replies (Phase 4d).
  const unread = useUnreadCount();
  // The compass reads the phone's sensors only while the tab bar is on screen.
  const tabsShowing = useSegments()[0] === '(tabs)';
  return (
    <ImmersiveProvider>
      <TabsWithCompass insets={insets} unread={unread} tabsShowing={tabsShowing} />
    </ImmersiveProvider>
  );
}

function TabsWithCompass({
  insets,
  unread,
  tabsShowing,
}: {
  insets: { bottom: number };
  unread: number;
  tabsShowing: boolean;
}) {
  const router = useRouter();
  const { chrome, hidden } = useImmersive();
  const bar = {
    backgroundColor: theme.palette.parchment[50],
    borderTopColor: theme.hairline,
    height: TAB_BAR_HEIGHT + insets.bottom,
    paddingTop: 6,
    paddingBottom: insets.bottom,
  };
  // On the two maps the bar floats over the map, and the eye button under the profile photo hides
  // it (ADR 0019; Cassidy's feedback, 27 Nov 2026).
  const overMap = {
    tabBarStyle: [bar, styles.overMap, { opacity: chrome }, hidden ? styles.gone : null],
  };
  return (
    <View style={styles.fill}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.color.brand,
          tabBarInactiveTintColor: theme.color.textSecondary,
          tabBarLabelStyle: { fontFamily: theme.fonts.bodyMedium, fontSize: 12 },
          tabBarStyle: bar,
        }}
      >
        <Tabs.Screen
          name="atlas"
          options={{
            title: 'Atlas',
            tabBarIcon: ({ color }) => <AtlasIcon color={color} />,
            ...overMap,
          }}
        />
        <Tabs.Screen
          name="social"
          options={{
            title: 'Social',
            tabBarIcon: ({ color }) => <SocialIcon color={color} />,
            tabBarBadge: unread > 0 ? (unread > 9 ? '9+' : unread) : undefined,
            tabBarBadgeStyle: { backgroundColor: theme.social.accent },
            ...overMap,
          }}
        />
        <Tabs.Screen
          name="compass"
          options={{
            title: 'Capture',
            tabBarButton: () => (
              <View style={styles.compassSlot}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Capture"
                  accessibilityHint="Opens private and sharing actions"
                  onPress={() => router.push('/capture')}
                  style={({ pressed }) => [
                    styles.compass,
                    pressed && { transform: [{ scale: 0.96 }] },
                  ]}
                  testID="compass-button"
                >
                  <LivingCompass
                    source={compassEmblem}
                    style={styles.emblem}
                    listening={tabsShowing}
                  />
                </Pressable>
              </View>
            ),
          }}
        />
        <Tabs.Screen
          name="plan"
          options={{ title: 'Plan', tabBarIcon: ({ color }) => <PlanIcon color={color} /> }}
        />
        <Tabs.Screen
          name="journal"
          options={{ title: 'Journal', tabBarIcon: ({ color }) => <JournalIcon color={color} /> }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  overMap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  gone: { display: 'none' },
  emblem: { width: 46, height: 46 },
  compassSlot: { flex: 1, alignItems: 'center' },
  compass: {
    marginTop: -22,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.brand,
    borderWidth: 2,
    borderColor: theme.palette.gold[500],
    ...theme.shadow,
  },
});
