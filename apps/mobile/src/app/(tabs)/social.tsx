import { ProfileButton } from '@/features/profile/ProfileButton';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/StateViews';
import { SocialIcon } from '@/ui/icons';
import { theme } from '@/ui/theme';

export default function SocialScreen() {
  return (
    <Screen
      accessory={<ProfileButton />}
      expression="social"
      eyebrow="Social Wandering"
      title="Social"
      subtitle="Friends who choose to share where they are."
    >
      <Card>
        <EmptyState
          icon={<SocialIcon color={theme.social.accent} size={40} />}
          title="Your location is not shared"
          message="Sharing is always off until you turn it on, choose who can see you, and set how long."
          footnote="Friends, live sharing and Stories arrive in Phase 4."
        />
      </Card>
    </Screen>
  );
}
