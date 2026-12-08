import { Redirect, useRouter } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';
import { demoHomeUrl, IS_DEMO } from '@/demo/demoMode';
import { resetDemo } from '@/demo/DemoBar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

function Item({ children }: { children: string }) {
  return (
    <View style={styles.item}>
      <Text variant="body" color={theme.palette.gold[500]}>
        ◆
      </Text>
      <Text variant="body" style={styles.grow}>
        {children}
      </Text>
    </View>
  );
}

/** Welcome and about page of the web demo. It closes with the release note. */
export default function DemoScreen() {
  const router = useRouter();
  if (!IS_DEMO) return <Redirect href="/" />;
  return (
    <Screen
      eyebrow={t('Wandering · demo')}
      title={t('A modern explorer’s atlas')}
      subtitle={t('The world is your story. Keep exploring.')}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="h3">{t('You’re exploring as Rowan Avery')}</Text>
          <Text variant="body">
            {t(
              'Rowan is a fictional slow traveller. Every place, Moment, expedition and route here is example data, written to show how Wandering feels after two years of use.',
            )}
          </Text>
          <Text variant="bodySm" color={theme.color.textSecondary}>
            {t(
              'Everything stays in this browser tab. Nothing you add is sent anywhere, and Reset (or reloading the page) starts again.',
            )}
          </Text>
          <Button label={t('Start exploring')} onPress={() => router.replace('/atlas')} />
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Things to try')}</Text>
          <Item>
            {t(
              'The Atlas: places marked by status (visited, in progress, wishlist, saved) and routes drawn in ink. Scroll sideways: the world wraps all the way round.',
            )}
          </Item>
          <Item>
            {t(
              'Plan: open “Portugal by train”, then its rail route. Try “The long way to Kyoto” for a great-circle flight.',
            )}
          </Item>
          <Item>
            {t('Journal: Moments from Edinburgh to Vienna, by day, with tags and search.')}
          </Item>
          <Item>
            {t(
              'The gold compass: save a place, check in, or write a Moment of your own. Search finds a short list of cities, offline.',
            )}
          </Item>
        </View>
      </Card>

      <Card>
        <View style={styles.section}>
          <Text variant="h3">{t('Not in this demo')}</Text>
          <Text variant="body">
            {t(
              'Photos, accounts and syncing between devices need the app. Social Wandering, the opt-in map of friends, is still to come, so there are no friends here yet.',
            )}
          </Text>
        </View>
      </Card>

      <Card tone="parchment">
        <View style={styles.section}>
          <Text variant="h3">{t('Wandering is yet to be released')}</Text>
          <Text variant="body">
            {t(
              'It’s in development for Android, with places, journeys, expeditions and routes working today. This demo runs the real app in your browser with example data.',
            )}
          </Text>
          <Button
            label={t('Back to Creative Universe')}
            variant="secondary"
            onPress={() => void Linking.openURL(demoHomeUrl())}
          />
          <Button label={t('Reset the demo')} variant="ghost" onPress={resetDemo} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  item: { flexDirection: 'row', gap: theme.space.sm, alignItems: 'flex-start' },
  grow: { flex: 1 },
});
