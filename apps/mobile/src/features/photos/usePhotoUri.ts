import type { Photo } from '@wandering/local-data';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { useData } from '@/data/DataProvider';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { localFileExists } from '@/lib/localFiles';
import { mediaFile } from './processPhoto';
import { signedPhotoUrl } from './storageFiles';

export type PhotoSource =
  { status: 'ready'; uri: string } | { status: 'loading' } | { status: 'missing' };

/**
 * Where to show a photo from. A file on this phone is used directly. Otherwise the photo is
 * downloaded once through a short-lived private link and kept in the app's folder, so it also
 * shows offline from then on.
 */
export function usePhotoUri(photo: Photo): PhotoSource {
  const { client } = useSignedIn();
  const { state } = useData();
  const repo = state.status === 'ready' ? state.photos : null;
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
        const dest = mediaFile(photo.id);
        if (dest.exists) dest.delete();
        const file = await File.downloadFileAsync(url, dest);
        await repo?.setLocalUri(photo.id, file.uri);
        if (!cancelled) setSource({ status: 'ready', uri: file.uri });
      } catch {
        if (!cancelled) setSource({ status: 'missing' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, repo, photo.id, photo.localUri, photo.objectPath, photo.uploaded]);

  return source;
}
