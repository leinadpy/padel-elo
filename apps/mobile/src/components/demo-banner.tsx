import { Paragraph, Theme, YStack } from 'tamagui';

/** Aviso de las pantallas del demo (maquetas 2 a 4). */
export function DemoBanner() {
  return (
    <Theme name="brand">
      <YStack bg="color-3" px="4" py="3" gap="0.5">
        <Paragraph fontWeight="700" fontSize={15} color="color">
          Estás viendo la demo
        </Paragraph>
        <Paragraph fontSize={14} lineHeight={20} color="color-11">
          Datos de ejemplo, solo lectura. Creá una cuenta para armar tu grupo y cargar partidos.
        </Paragraph>
      </YStack>
    </Theme>
  );
}
