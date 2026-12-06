import { canTransition } from '@wandering/domain';
import { ValidationError } from '@wandering/local-data';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useData } from '@/data/DataProvider';
import { useDestinations } from '@/features/destinations/useDestinations';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { StatusMarker } from '@/ui/StatusBadge';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Start an expedition, optionally gathering wishlist places into its itinerary (PRODUCT_SPEC E-2). */
export default function NewExpeditionScreen() {
  const router = useRouter();
  const { state, notifyLocalChange } = useData();
  const places = useDestinations();
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));
  const candidates =
    places.status === 'ready'
      ? places.destinations.filter((p) => p.status === 'wishlist' || p.status === 'saved')
      : [];

  const toggle = (id: string) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const create = async () => {
    if (state.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      const x = await state.expeditions.create({
        title,
        itinerary: chosen.map((destinationId) => ({ destinationId })),
      });
      // Gathering a place into an expedition plans it.
      for (const id of chosen) {
        const p = candidates.find((c) => c.id === id);
        if (p && p.status !== 'planned' && canTransition(p.status, 'planned'))
          await state.destinations.setStatus(id, 'planned');
      }
      notifyLocalChange();
      router.replace({ pathname: '/expedition/[id]', params: { id: x.id } });
    } catch (e) {
      setError(
        e instanceof ValidationError
          ? e.message
          : t('The expedition could not be saved on this phone.'),
      );
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t('New expedition')}
      accessory={<Button label={t('Cancel')} variant="ghost" onPress={close} />}
    >
      <Card tone="parchment">
        <View style={styles.section}>
          <TextField
            label={t('Title')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={t('e.g. Portugal by train')}
            error={error ?? undefined}
          />
          <Text variant="label">{t('Places to include (optional)')}</Text>
          {candidates.length === 0 ? (
            <Text variant="bodySm" color={theme.color.textSecondary}>
              {t('Wishlist and saved places appear here. You can add places later too.')}
            </Text>
          ) : (
            <>
              <Text variant="caption" color={theme.color.textSecondary}>
                {t(
                  'They’ll be visited in the order you tick them, and marked Planned. You can reorder them later.',
                )}
              </Text>
              {candidates.map((p) => {
                const position = chosen.indexOf(p.id);
                return (
                  <Pressable
                    key={p.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: position >= 0 }}
                    accessibilityLabel={p.name}
                    onPress={() => toggle(p.id)}
                    style={[styles.option, position >= 0 && styles.selected]}
                  >
                    <StatusMarker status={p.status} />
                    <Text variant="body" style={styles.grow}>
                      {p.name}
                    </Text>
                    {position >= 0 ? (
                      <Text variant="label" color={theme.color.brand}>
                        {position + 1}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </>
          )}
          <Button label={t('Create expedition')} onPress={() => void create()} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.hairline,
  },
  selected: { borderColor: theme.color.brand, borderWidth: 2 },
  grow: { flex: 1 },
});
