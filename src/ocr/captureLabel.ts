/**
 * Takes a photo of the ingredient list and prepares it for both readers:
 * the original file for the on-device reader, and a resized JPEG (base64) for the cloud reader.
 */

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { LabelImage } from '@/ocr/readLabel';

/** Long edge for the cloud copy: sharp enough for small print, well under the 5 MB limit. */
const CLOUD_MAX_EDGE = 2048;

export type CaptureResult = { ok: true; image: LabelImage } | { ok: false; reason: 'CANCELLED' | 'NO_PERMISSION' | 'FAILED' };

export async function captureLabel(source: 'camera' | 'library' = 'camera'): Promise<CaptureResult> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { ok: false, reason: 'NO_PERMISSION' };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
    const picked =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || picked.assets.length === 0) return { ok: false, reason: 'CANCELLED' };

    const asset = picked.assets[0];
    const longEdge = Math.max(asset.width, asset.height);
    const resize =
      longEdge > CLOUD_MAX_EDGE
        ? [{ resize: asset.width >= asset.height ? { width: CLOUD_MAX_EDGE } : { height: CLOUD_MAX_EDGE } }]
        : [];
    const cloud = await manipulateAsync(asset.uri, resize, { compress: 0.85, format: SaveFormat.JPEG, base64: true });

    return {
      ok: true,
      image: {
        uri: asset.uri,
        vision: cloud.base64 ? { base64: cloud.base64, mimeType: 'image/jpeg' } : null,
      },
    };
  } catch {
    return { ok: false, reason: 'FAILED' };
  }
}
