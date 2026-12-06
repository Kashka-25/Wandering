import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DOCUMENT_BUCKET,
  documentExtension,
  MAX_DOCUMENT_BYTES,
  uuidv7,
  type DocumentFiles,
  type DocumentMimeType,
  type DocumentsRepository,
  type ExpeditionDocument,
} from '@wandering/local-data';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { randomBytes } from '@/data/openLocalDatabase';
import { processPhoto } from '@/features/photos/processPhoto';
import { t } from '@/i18n';

/** The app's private folder for ticket files (not shared with the gallery or other apps). */
export function ticketDirectory(): Directory {
  const dir = new Directory(Paths.document, 'documents');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export const ticketFile = (id: string, mime: DocumentMimeType) =>
  new File(ticketDirectory(), `${id}.${documentExtension(mime)}`);

/** Ticket files in the owner's private Supabase Storage folder (ADR 0018). */
export function ticketStorage(client: SupabaseClient): DocumentFiles {
  return {
    async upload(objectPath, localUri, mimeType) {
      const bytes = await new File(localUri).bytes();
      const { error } = await client.storage
        .from(DOCUMENT_BUCKET)
        .upload(objectPath, bytes, { contentType: mimeType, upsert: false });
      // A retry after a lost reply finds the file already there: that is success.
      if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message);
    },
    async remove(objectPath) {
      const { error } = await client.storage.from(DOCUMENT_BUCKET).remove([objectPath]);
      if (error) throw new Error(error.message);
    },
  };
}

export interface PickedTicket {
  id: string;
  fileName: string;
  mimeType: DocumentMimeType;
  localUri: string;
  bytes: number;
}

export type PickTicketResult =
  { ok: true; ticket: PickedTicket } | { ok: false; message: string } | { ok: 'cancelled' };

/** "%PDF" at the very start: the file really is a PDF, whatever its name says. */
const looksLikePdf = (b: Uint8Array) =>
  b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

const tooBig = () => t('That file is larger than 10 MB. Try a smaller copy of the ticket.');

/** Re-encodes a photo of a ticket as a clean JPEG (no EXIF or GPS) in the tickets folder. */
async function keepTicketPhoto(
  sourceUri: string,
  size: { width: number; height: number } | null,
  id: string,
  name: string,
): Promise<PickedTicket> {
  let dims = size;
  if (!dims) {
    const rendered = await ImageManipulator.manipulate(sourceUri).renderAsync();
    dims = { width: rendered.width, height: rendered.height };
  }
  // Tickets carry small print and barcodes, so keep a little more detail than a Moment photo.
  const processed = await processPhoto(sourceUri, dims, id, 2600);
  const dest = ticketFile(id, 'image/jpeg');
  if (dest.exists) dest.delete();
  await new File(processed.localUri).move(dest);
  if (processed.bytes > MAX_DOCUMENT_BYTES) {
    dest.delete();
    throw new Error(tooBig());
  }
  return {
    id,
    fileName: name.replace(/\.[^.]+$/, '') + '.jpg',
    mimeType: 'image/jpeg',
    localUri: dest.uri,
    bytes: processed.bytes,
  };
}

/**
 * Lets the person choose a ticket: a PDF or image from their files, a screenshot from the gallery,
 * or a photo of a paper ticket. PDFs are kept as they are; images are re-encoded first.
 */
export async function pickTicket(from: 'files' | 'gallery' | 'camera'): Promise<PickTicketResult> {
  const id = uuidv7(randomBytes);
  try {
    if (from === 'files') {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return { ok: 'cancelled' };
      const asset = result.assets[0];
      if (asset.size !== undefined && asset.size > MAX_DOCUMENT_BYTES)
        return { ok: false, message: tooBig() };
      const picked = new File(asset.uri);
      if ((asset.mimeType ?? '').startsWith('image/'))
        return { ok: true, ticket: await keepTicketPhoto(asset.uri, null, id, asset.name) };
      const bytes = await picked.bytes();
      if (!looksLikePdf(bytes))
        return { ok: false, message: t('Attach a PDF, or a photo or screenshot of the ticket.') };
      if (bytes.length > MAX_DOCUMENT_BYTES) return { ok: false, message: tooBig() };
      const dest = ticketFile(id, 'application/pdf');
      if (dest.exists) dest.delete();
      await picked.copy(dest);
      return {
        ok: true,
        ticket: {
          id,
          fileName: asset.name,
          mimeType: 'application/pdf',
          localUri: dest.uri,
          bytes: bytes.length,
        },
      };
    }

    let result: ImagePicker.ImagePickerResult;
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted)
        return {
          ok: false,
          message: perm.canAskAgain
            ? t('Camera permission was not given.')
            : t(
                'The camera is turned off for Wandering. You can allow it in your phone’s settings.',
              ),
        };
      result = await ImagePicker.launchCameraAsync({
        mediaTypes: 'images',
        quality: 1,
        exif: false,
      });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsMultipleSelection: false,
        quality: 1,
        exif: false,
      });
    }
    if (result.canceled || !result.assets[0]) return { ok: 'cancelled' };
    const asset = result.assets[0];
    return {
      ok: true,
      ticket: await keepTicketPhoto(
        asset.uri,
        { width: asset.width, height: asset.height },
        id,
        asset.fileName ?? 'Ticket.jpg',
      ),
    };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error && e.message === tooBig()
          ? tooBig()
          : t(
              'That file could not be read. Try saving the ticket as a PDF or taking a screenshot.',
            ),
    };
  }
}

/** A link to a ticket that works for ten minutes, for fetching it onto another of the owner's devices. */
async function signedTicketUrl(client: SupabaseClient, objectPath: string): Promise<string> {
  const { data, error } = await client.storage
    .from(DOCUMENT_BUCKET)
    .createSignedUrl(objectPath, 600);
  if (error || !data) throw new Error(t('The ticket could not be fetched.'));
  return data.signedUrl;
}

/**
 * Makes sure the ticket is on this phone (fetching it once through a short-lived private link if it
 * was added on another device) and returns where it is.
 */
export async function localTicket(
  doc: ExpeditionDocument,
  client: SupabaseClient,
  repo: DocumentsRepository,
): Promise<string> {
  if (doc.localUri && new File(doc.localUri).exists) return doc.localUri;
  if (!doc.uploaded) throw new Error(t('This ticket is still on the phone it was added on.'));
  const url = await signedTicketUrl(client, doc.objectPath);
  const dest = ticketFile(doc.id, doc.mimeType);
  if (dest.exists) dest.delete();
  const file = await File.downloadFileAsync(url, dest);
  await repo.setLocalUri(doc.id, file.uri);
  return file.uri;
}

/** Opens the ticket in the phone's viewer (or lets the person send it to their wallet or email). */
export async function openTicket(
  doc: ExpeditionDocument,
  client: SupabaseClient,
  repo: DocumentsRepository,
): Promise<void> {
  if (Platform.OS === 'web') return openTicketInBrowser(doc, client);
  const uri = await localTicket(doc, client, repo);
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(t('This device cannot open files from Wandering.'));
  await Sharing.shareAsync(uri, {
    mimeType: doc.mimeType,
    dialogTitle: doc.fileName,
    UTI: doc.mimeType === 'application/pdf' ? 'com.adobe.pdf' : 'public.jpeg',
  });
}

/**
 * Web build: the ticket opens in a new browser tab through a 10-minute private link and is not
 * saved in the browser (ADR 0019). The tab is opened before waiting for the link, so Safari's
 * pop-up blocker treats it as part of the tap.
 */
async function openTicketInBrowser(doc: ExpeditionDocument, client: SupabaseClient): Promise<void> {
  if (!doc.uploaded) throw new Error(t('This ticket is still on the phone it was added on.'));
  const tab = globalThis.open?.('', '_blank') ?? null;
  if (tab) tab.opener = null;
  try {
    const url = await signedTicketUrl(client, doc.objectPath);
    if (tab) tab.location.href = url;
    else globalThis.location.assign(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
