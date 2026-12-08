import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { t } from '@/i18n';

/**
 * Hands the export to the system share sheet, so the user chooses where it goes (Files, Drive,
 * email…). The temporary copy in the app cache is deleted afterwards.
 */
export async function saveExport(fileName: string, json: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(t('Sharing files is not available on this device.'));
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(json);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: t('Save your Wandering data'),
      UTI: 'public.json',
    });
  } finally {
    file.delete();
  }
}
