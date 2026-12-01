import type { ComponentProps } from 'react';
import { Input, Label, Paragraph, Theme, YStack } from 'tamagui';

/** Campo de formulario con su etiqueta, accesible y con altura táctil de 44 px. */
export function Field({
  id,
  label,
  ...input
}: { id: string; label: string } & ComponentProps<typeof Input>) {
  return (
    <YStack gap="1">
      <Label htmlFor={id} fontSize={14} fontWeight="500">
        {label}
      </Label>
      <Input id={id} h={44} fontSize={16} autoCapitalize="none" autoCorrect={false} {...input} />
    </YStack>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <Theme name="red">
      <Paragraph color="color-11" fontSize={14} role="alert">
        {children}
      </Paragraph>
    </Theme>
  );
}

/** Convierte un error de la API o de validación en un mensaje para mostrar. */
export function errorMessage(e: unknown): string {
  if (e instanceof TypeError) return 'No se pudo conectar con el servidor.';
  if (e instanceof Error) return e.message;
  return 'Algo salió mal.';
}
