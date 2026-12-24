import { Skia, type SkImage } from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';
import { FILES } from './pictures.generated';

/** Your own card pictures, if `scripts/use-pictures.mjs` found any. A picture that can't be read is left out. */
export async function loadPictures(): Promise<Partial<Record<string, SkImage>>> {
  const out: Partial<Record<string, SkImage>> = {};
  await Promise.all(Object.entries(FILES).map(async ([name, file]) => {
    try {
      const asset = Asset.fromModule(file);
      await asset.downloadAsync();
      const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri), image = Skia.Image.MakeImageFromEncoded(data);
      if (image) out[name] = image;
    } catch {
      // The engraved face is used instead.
    }
  }));
  return out;
}
