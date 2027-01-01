import type { EloConfig } from '@padel-elo/shared';
import { useState } from 'react';
import { Button, Text, XStack, YStack } from 'tamagui';
import { Field } from '@/components/form';
import { useAccent } from '@/lib/colors';
import { ELO_FIELDS } from '@/lib/seasons';

/** Valores de ELO como texto editable ("0,5" con coma, como se tipea acá). */
export type EloDraft = Record<keyof EloConfig, string>;

export const toEloDraft = (cfg: EloConfig): EloDraft =>
  Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, String(v).replace('.', ',')])) as EloDraft;

export const fromEloDraft = (d: EloDraft) =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim() === '' ? NaN : Number(v.replace(',', '.'))]));

export const sameElo = (d: EloDraft, cfg: EloConfig) => ELO_FIELDS.every((f) => Number(d[f.key].replace(',', '.')) === cfg[f.key]);

/** Mensaje para el primer error de validación dentro de eloConfig, si lo hay. */
export function eloIssue(path: PropertyKey[]): string | null {
  const field = ELO_FIELDS.find((f) => path.includes(f.key));
  return field ? `${field.label}: valor inválido` : null;
}

/**
 * Campos de ELO: los básicos siempre, el resto detrás de "Más ajustes".
 * `reset` muestra un botón para volver a esos valores cuando el borrador difiere.
 */
export function EloFields({
  draft,
  onChange,
  showSoft,
  reset,
}: {
  draft: EloDraft;
  onChange: (d: EloDraft) => void;
  showSoft: boolean;
  reset?: { label: string; to: EloConfig };
}) {
  const c = useAccent();
  const [more, setMore] = useState(false);
  const fields = ELO_FIELDS.filter((f) => (f.basic || more) && (!f.softOnly || showSoft));
  return (
    <>
      {fields.map((f) => (
        <YStack key={f.key} gap="1">
          <Field
            id={f.key}
            label={f.label}
            keyboardType={f.decimal ? 'decimal-pad' : 'number-pad'}
            value={draft[f.key]}
            onChangeText={(t) => onChange({ ...draft, [f.key]: t })}
          />
          {f.hint && (
            <Text fontSize={13} color="color-10">
              {f.hint}
            </Text>
          )}
        </YStack>
      ))}
      <XStack gap="3" flexWrap="wrap">
        <Button h={44} px="3" bg="transparent" borderWidth={0} onPress={() => setMore((x) => !x)}>
          <Text fontSize={15} fontWeight="600" color={c.accent}>
            {more ? 'Menos ajustes' : 'Más ajustes'}
          </Text>
        </Button>
        {reset && !sameElo(draft, reset.to) && (
          <Button h={44} px="3" bg="transparent" borderWidth={0} onPress={() => onChange(toEloDraft(reset.to))}>
            <Text fontSize={15} fontWeight="600" color={c.accent}>
              {reset.label}
            </Text>
          </Button>
        )}
      </XStack>
    </>
  );
}
