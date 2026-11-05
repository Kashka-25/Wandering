import { DeviceSyncStatus } from '@/data/DeviceSyncStatus';
import { ProfileButton } from '@/features/profile/ProfileButton';
import { Card } from '@/ui/Card';
import { MapLegend } from '@/ui/MapLegend';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { AtlasIcon } from '@/ui/icons';
import { theme } from '@/ui/theme';

export default function AtlasScreen() {
  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow="My Wandering"
      title="Atlas"
      subtitle="Where you’ve been, and where you’re going."
    >
      <DeviceSyncStatus />
      <MapLegend />
      <Card tone="parchment">
        <EmptyState
          icon={<AtlasIcon color={theme.palette.olive[600]} size={40} />}
          title="Your atlas is waiting"
          message="Every place you dream of, plan, explore and remember will be marked here."
          footnote="The map arrives in Phase 1f. Destinations and routes arrive in Phase 2."
        />
      </Card>
    </Screen>
  );
}
