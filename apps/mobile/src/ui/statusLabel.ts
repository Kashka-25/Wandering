import type { DestinationStatus } from '@wandering/domain';
import { tk, translated } from '@/i18n';

/** Destination status names in the reader's language (the design tokens hold the English). */
const STATUS_LABEL = translated<DestinationStatus>({
  visited: tk('Visited'),
  wishlist: tk('Wishlist'),
  planned: tk('Planned'),
  in_progress: tk('In progress'),
  saved: tk('Saved'),
});

export const statusLabel = (status: DestinationStatus): string => STATUS_LABEL[status];
