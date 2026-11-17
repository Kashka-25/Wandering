// Removes the files of deleted photos, ticket files and of purged accounts (Phase 2d, ADR 0018).
//
// Called every 15 minutes by pg_cron (private.request_media_cleanup) with a shared secret.
// Files can only be deleted through the Storage API, so this runs with the service role,
// which never leaves the server. It is idempotent: removing a file that is already gone is fine.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'private-media';
const STORY_BUCKET = 'story-media';
const DOCUMENT_BUCKET = 'private-documents';
/** A purged account's folders in every bucket that holds their files. */
const PERSONAL_BUCKETS = ['private-media', 'avatars', 'story-media', 'private-documents'];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Constant-time comparison, so the secret cannot be guessed from response timing. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
  const expected = Deno.env.get('MEDIA_CLEANUP_SECRET') ?? '';
  if (!sameSecret(req.headers.get('x-cleanup-secret') ?? '', expected)) {
    return json(401, { error: 'Not allowed.' });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data: work, error } = await admin.rpc('media_cleanup_work', { max_items: 200 });
  if (error) return json(500, { error: 'Could not read the cleanup list.' });
  const photos = (work?.photos ?? []) as { id: string; path: string }[];
  const folders = (work?.folders ?? []) as string[];
  const stories = (work?.stories ?? []) as { id: string; path: string }[];
  const documents = (work?.documents ?? []) as { id: string; path: string }[];

  const removedPhotoIds: string[] = [];
  if (photos.length > 0) {
    const { error: rmError } = await admin.storage.from(BUCKET).remove(photos.map((p) => p.path));
    if (!rmError) removedPhotoIds.push(...photos.map((p) => p.id));
  }

  // Photos of Stories that ended or were deleted (Phase 4c).
  const removedStoryIds: string[] = [];
  if (stories.length > 0) {
    const { error: rmError } = await admin.storage
      .from(STORY_BUCKET)
      .remove(stories.map((s) => s.path));
    if (!rmError) removedStoryIds.push(...stories.map((s) => s.id));
  }

  // Ticket files of deleted bookings and expeditions (ADR 0018).
  const removedDocumentIds: string[] = [];
  if (documents.length > 0) {
    const { error: rmError } = await admin.storage
      .from(DOCUMENT_BUCKET)
      .remove(documents.map((d) => d.path));
    if (!rmError) removedDocumentIds.push(...documents.map((d) => d.id));
  }

  // A purged account's whole folder: list in pages and remove everything in it.
  const emptiedFolders: string[] = [];
  for (const owner of folders) {
    let ok = true;
    for (const bucket of PERSONAL_BUCKETS) {
      for (;;) {
        const { data: files, error: listError } = await admin.storage
          .from(bucket)
          .list(owner, { limit: 1000 });
        if (listError) {
          ok = false;
          break;
        }
        if (!files || files.length === 0) break;
        const { error: rmError } = await admin.storage
          .from(bucket)
          .remove(files.map((f) => `${owner}/${f.name}`));
        if (rmError) {
          ok = false;
          break;
        }
      }
    }
    if (ok) emptiedFolders.push(owner);
  }

  if (
    removedPhotoIds.length > 0 ||
    emptiedFolders.length > 0 ||
    removedStoryIds.length > 0 ||
    removedDocumentIds.length > 0
  ) {
    const { error: doneError } = await admin.rpc('media_cleanup_done', {
      photo_ids: removedPhotoIds,
      folder_owner_ids: emptiedFolders,
      story_ids: removedStoryIds,
      document_ids: removedDocumentIds,
    });
    if (doneError) return json(500, { error: 'Files removed, but the list could not be updated.' });
  }
  return json(200, {
    removedPhotos: removedPhotoIds.length,
    removedDocuments: removedDocumentIds.length,
    emptiedFolders: emptiedFolders.length,
  });
});
