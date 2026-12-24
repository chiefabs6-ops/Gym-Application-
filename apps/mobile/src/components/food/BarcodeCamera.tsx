import { forwardRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { CameraView } from 'expo-camera';
import { Camera, Flashlight, FlashlightOff } from 'lucide-react-native';
import { expandUpcE } from '../../db/repositories/food';
import { useCameraAccess } from '../../hooks/useCameraScreen';
import { colors } from '../../theme';

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

/** Round torch switch for the corner of a camera picture. */
export function TorchButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const Icon = on ? Flashlight : FlashlightOff;
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={on ? 'Turn torch off' : 'Turn torch on'}
      className="absolute bottom-3 right-3 h-12 w-12 items-center justify-center rounded-full bg-black/60 active:opacity-80"
    >
      <Icon size={22} color={on ? colors.accent : colors.ink} />
    </Pressable>
  );
}

/** A camera view with its own torch state: the torch is off again whenever the camera unmounts. */
export const TorchCamera = forwardRef<
  CameraView,
  {
    barcodes?: boolean;
    /** Something covers the camera: the torch goes off until it's gone. */
    covered?: boolean;
    onCode?: (code: string, short?: string) => void;
  }
>(function TorchCamera({ barcodes, covered = false, onCode }, ref) {
  const [torch, setTorch] = useState(false);
  return (
    <>
      <CameraView
        ref={ref}
        style={{ flex: 1 }}
        facing="back"
        enableTorch={torch && !covered}
        barcodeScannerSettings={barcodes ? { barcodeTypes: [...BARCODE_TYPES] } : undefined}
        onBarcodeScanned={
          barcodes && onCode ? ({ data, type }) => (type === 'upc_e' ? onCode(expandUpcE(data), data) : onCode(data)) : undefined
        }
      />
      <TorchButton on={torch} onToggle={() => setTorch((t) => !t)} />
    </>
  );
});

/**
 * Barcode camera with permission message and torch. For UPC-E, `onCode` gets the expanded code and the printed one.
 * `canType`: the screen also has a field to type the barcode, so the blocked text mentions it.
 */
export function BarcodeCamera({
  onCode,
  canType,
  covered,
}: {
  onCode: (code: string, short?: string) => void;
  canType?: boolean;
  covered?: boolean;
}) {
  const [permission, requestPermission] = useCameraAccess();
  if (permission?.granted) {
    return (
      <View className="flex-1 overflow-hidden rounded-card">
        <TorchCamera barcodes covered={covered} onCode={onCode} />
      </View>
    );
  }
  const blocked = permission?.canAskAgain === false;
  return (
    <View className="flex-1 items-center justify-center gap-3">
      <Camera size={32} color={colors.muted} />
      <Text className="text-center text-ink-subtle">
        {blocked
          ? canType
            ? 'Camera access is off. Turn it on in Settings, or type the barcode.'
            : 'Camera access is off. Turn it on in Settings.'
          : 'Gym Log needs the camera to scan barcodes.'}
      </Text>
      <Pressable
        onPress={() => (blocked ? void Linking.openSettings() : void requestPermission())}
        className="h-12 items-center justify-center rounded-xl bg-accent px-6 active:opacity-80"
      >
        <Text className="font-bold text-surface">{blocked ? 'Open Settings' : 'Allow camera'}</Text>
      </Pressable>
    </View>
  );
}
