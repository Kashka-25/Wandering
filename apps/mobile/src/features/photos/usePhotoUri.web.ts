import type { Photo } from '@wandering/local-data';
import { useEffect, useState } from 'react';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { localFileExists } from '@/lib/localFiles';
import { signedPhotoUrl } from './storageFiles';

export type PhotoSource =
  { status: 'ready'; uri: string } | { status: 'loading' } | { status: 'missing' };

/**
 * Web build: a photo picked in this tab is shown from memory; any other is shown through a
 * short-lived private link (10 minutes) and is not saved in the browser (ADR 0019).
 */
export function usePhotoUri(photo: Photo): PhotoSource {
  const { client } = useSignedIn();
  const [source, setSource] = useState<PhotoSource>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (photo.localUri && localFileExists(photo.localUri)) {
        setSource({ status: 'ready', uri: photo.localUri });
        return;
      }
      if (!photo.uploaded) {
        setSource({ status: 'missing' });
        return;
      }
      try {
        const url = await signedPhotoUrl(client, photo.objectPath);
        if (!cancelled) setSource({ status: 'ready', uri: url });
      } catch {
        if (!cancelled) setSource({ status: 'missing' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, photo.localUri, photo.objectPath, photo.uploaded]);

  return source;
}
