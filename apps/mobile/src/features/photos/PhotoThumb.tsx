import type { Photo } from '@wandering/local-data';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { usePhotoUri } from './usePhotoUri';
import { t } from '@/i18n';

const SIZE = 96;

function Frame({
  uri,
  label,
  onRemove,
  note,
}: {
  uri: string | null;
  label: string;
  onRemove?: () => void;
  note?: string;
}) {
  return (
    <View style={styles.frame}>
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.image}
          accessibilityLabel={label}
          accessibilityRole="image"
        />
      ) : (
        <View style={[styles.image, styles.placeholder]} accessibilityLabel={label}>
          <Text variant="caption" color={theme.color.textSecondary} style={styles.center}>
            {note ?? t('Loading…')}
          </Text>
        </View>
      )}
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={t('Remove {label}', { label: label.toLowerCase() })}
          style={styles.remove}
          hitSlop={8}
        >
          <Text variant="label" color={theme.palette.parchment[50]}>
            ×
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A photo already saved (here or on another device). */
export function SavedPhotoThumb({
  photo,
  label,
  onRemove,
}: {
  photo: Photo;
  label: string;
  onRemove?: () => void;
}) {
  const source = usePhotoUri(photo);
  return (
    <Frame
      uri={source.status === 'ready' ? source.uri : null}
      label={label}
      onRemove={onRemove}
      note={
        source.status === 'missing'
          ? photo.uploaded
            ? t('Not available offline')
            : t('On your other device')
          : undefined
      }
    />
  );
}

/** A photo picked just now, processed and waiting for the Moment to be saved. */
export function NewPhotoThumb({
  uri,
  label,
  onRemove,
}: {
  uri: string;
  label: string;
  onRemove: () => void;
}) {
  return <Frame uri={uri} label={label} onRemove={onRemove} />;
}

const styles = StyleSheet.create({
  frame: { width: SIZE, height: SIZE },
  image: {
    width: SIZE,
    height: SIZE,
    borderRadius: theme.radius.md,
    backgroundColor: theme.palette.sandstone[300],
  },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: theme.space.xs },
  center: { textAlign: 'center' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(30, 31, 28, 0.75)',
  },
});
