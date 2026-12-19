import { requireOptionalNativeModule } from 'expo';

export type NativeOcrLine = { text: string; confidence: number };
export type NativeOcrResult = { lines: NativeOcrLine[] };

type RuokaOcrNative = {
  isSupported: boolean;
  recognizeAsync(uri: string): Promise<NativeOcrResult>;
};

// null in Expo Go and on the web: the module only exists in a development / store build.
const native = requireOptionalNativeModule<RuokaOcrNative>('RuokaOcr');

export function isNativeOcrAvailable(): boolean {
  return !!native?.isSupported;
}

export async function recognizeNative(uri: string): Promise<NativeOcrResult> {
  if (!native) throw new Error('On-device text recognition is not available in this build');
  return native.recognizeAsync(uri);
}
