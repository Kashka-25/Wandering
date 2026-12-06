import type { SupabaseClient } from '@supabase/supabase-js';
import type { DestinationStatus } from '@wandering/domain';
import { t } from '@/i18n';

export interface StatusEvent {
  from_status: DestinationStatus | null;
  to_status: DestinationStatus;
  changed_at: string;
}

/** A place's status history from the server (owner-only by RLS). Recorded when changes sync. */
export async function loadStatusHistory(
  client: SupabaseClient,
  destinationId: string,
): Promise<StatusEvent[]> {
  const { data, error } = await client
    .from('destination_status_events')
    .select('from_status, to_status, changed_at')
    .eq('destination_id', destinationId)
    .order('changed_at', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw new Error(t('History could not be loaded. Check your connection.'));
  return (data ?? []) as StatusEvent[];
}
