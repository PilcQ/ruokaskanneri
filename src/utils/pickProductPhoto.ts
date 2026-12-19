/**
 * Takes or picks a product photo and shrinks it to a small JPEG. Re-encoding drops EXIF
 * (location, device), so nothing but the picture leaves the phone.
 */

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** Long edge in pixels: enough to recognise a package, small enough to keep a copy on the phone. */
export const PHOTO_MAX_EDGE = 800;

export type PickPhotoResult =
  | { ok: true; base64: string }
  | { ok: false; reason: 'CANCELLED' | 'NO_PERMISSION' | 'FAILED' };

export async function pickProductPhoto(source: 'camera' | 'library'): Promise<PickPhotoResult> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { ok: false, reason: 'NO_PERMISSION' };
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
      allowsEditing: true,
      aspect: [1, 1],
    };
    const picked =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || picked.assets.length === 0) return { ok: false, reason: 'CANCELLED' };
    const a = picked.assets[0];
    const resize =
      Math.max(a.width, a.height) > PHOTO_MAX_EDGE
        ? [{ resize: a.width >= a.height ? { width: PHOTO_MAX_EDGE } : { height: PHOTO_MAX_EDGE } }]
        : [];
    const out = await manipulateAsync(a.uri, resize, { compress: 0.7, format: SaveFormat.JPEG, base64: true });
    return out.base64 ? { ok: true, base64: out.base64 } : { ok: false, reason: 'FAILED' };
  } catch {
    return { ok: false, reason: 'FAILED' };
  }
}
