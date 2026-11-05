import { ProfileButton } from '@/features/profile/ProfileButton';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { JournalIcon } from '@/ui/icons';
import { theme } from '@/ui/theme';

export default function JournalScreen() {
  return (
    <Screen
      accessory={<ProfileButton />}
      eyebrow="Field notes"
      title="Journal"
      subtitle="Moments that shaped your journey."
    >
      <Card tone="parchment">
        <EmptyState
          icon={<JournalIcon color={theme.palette.olive[600]} size={40} />}
          title="Your journal is empty"
          message="Moments you record are private to you. Always."
          footnote="Moments and the journal arrive in Phase 2."
        />
      </Card>
    </Screen>
  );
}
