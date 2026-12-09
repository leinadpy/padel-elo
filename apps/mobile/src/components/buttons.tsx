import type { ComponentProps } from 'react';
import { Button } from 'tamagui';
import { useAccent } from '@/lib/colors';

/** Botón principal azul de las maquetas (Entrar, Crear cuenta, pestaña activa). */
export function PrimaryButton(props: ComponentProps<typeof Button>) {
  const c = useAccent();
  return <Button bg={c.accent} color={c.onAccent} borderWidth={0} {...props} />;
}
