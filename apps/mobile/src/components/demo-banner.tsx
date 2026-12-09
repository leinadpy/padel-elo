import { Text, YStack } from 'tamagui';
import { useAccent } from '@/lib/colors';

/** Aviso de las pantallas del demo (maquetas 2 a 4). */
export function DemoBanner() {
  const c = useAccent();
  return (
    <YStack bg={c.bannerBg} px="4" py="3" gap="0.5">
      <Text fontWeight="700" fontSize={15} color={c.bannerTitle}>
        Estás viendo la demo
      </Text>
      <Text fontSize={14} color={c.bannerText}>
        Datos de ejemplo, solo lectura. Creá una cuenta para armar tu grupo y cargar partidos.
      </Text>
    </YStack>
  );
}
