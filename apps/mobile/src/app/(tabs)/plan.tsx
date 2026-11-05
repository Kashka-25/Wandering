import { ProfileButton } from '@/features/profile/ProfileButton';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { PlanIcon } from '@/ui/icons';
import { theme } from '@/ui/theme';

export default function PlanScreen() {
  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow="Expeditions"
      title="Plan"
      subtitle="Journeys you’re preparing to undertake."
    >
      <Card tone="parchment">
        <EmptyState
          icon={<PlanIcon color={theme.palette.olive[600]} size={40} />}
          title="No expeditions yet"
          message="Gather wishlist places into an expedition, order your itinerary and chart the route."
          footnote="Expeditions and route planning arrive in Phase 2."
        />
      </Card>
    </Screen>
  );
}
