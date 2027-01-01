import type { MatchFormat, SetScore } from '@padel-elo/shared';
import { Input, Text, XStack, YStack } from 'tamagui';

export type SetDraft = { a: string; b: string; tbA: string; tbB: string };
export const emptySet = (): SetDraft => ({ a: '', b: '', tbA: '', tbB: '' });

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const isTiebreakSet = (s: SetDraft) => {
  const a = num(s.a), b = num(s.b);
  return (a === 7 && b === 6) || (a === 6 && b === 7);
};

/** Tres sets editables a partir de los guardados (o vacíos). */
export function draftsFrom(sets?: SetScore[] | null): SetDraft[] {
  const drafts = [emptySet(), emptySet(), emptySet()];
  sets?.forEach((s, i) => {
    drafts[i] = { a: String(s.a), b: String(s.b), tbA: s.tiebreak ? String(s.tiebreak.a) : '', tbB: s.tiebreak ? String(s.tiebreak.b) : '' };
  });
  return drafts;
}

/** Convierte el borrador a sets; ignora sets vacíos. */
function toSets(drafts: SetDraft[]): SetScore[] {
  return drafts
    .filter((s) => s.a !== '' || s.b !== '')
    .map((s) => {
      const set: SetScore = { a: num(s.a), b: num(s.b) };
      if (isTiebreakSet(s) && s.tbA !== '' && s.tbB !== '') set.tiebreak = { a: num(s.tbA), b: num(s.tbB) };
      return set;
    });
}

/** Sets visibles: 1 a un set; 2 al mejor de 3, y el 3.º solo si van 1 a 1. */
export function visibleSetCount(drafts: SetDraft[], format: MatchFormat): number {
  if (format === 'ONE_SET') return 1;
  const two = toSets(drafts).slice(0, 2);
  if (two.length < 2) return 2;
  const w = two.map((s) => (s.a > s.b ? 'A' : s.b > s.a ? 'B' : null));
  return w[0] !== null && w[1] !== null && w[0] !== w[1] ? 3 : 2;
}

/** Los sets que se mandan a la API. */
export const setsToSend = (drafts: SetDraft[], format: MatchFormat) => toSets(drafts).slice(0, visibleSetCount(drafts, format));

/** Filas de games por set, con tie-break opcional en los 7-6. */
export function SetsEditor({
  drafts,
  format,
  onChange,
  labels = ['PAREJA A', 'PAREJA B'],
}: {
  drafts: SetDraft[];
  format: MatchFormat;
  onChange: (drafts: SetDraft[]) => void;
  labels?: [string, string];
}) {
  const update = (i: number, patch: Partial<SetDraft>) => onChange(drafts.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <YStack gap="2">
      <XStack gap="3" items="center">
        <Text w={60} />
        {labels.map((l) => (
          <Text key={l} flex={1} text="center" fontSize={13} fontWeight="700" color="color-10" numberOfLines={2}>
            {l}
          </Text>
        ))}
      </XStack>
      {drafts.slice(0, visibleSetCount(drafts, format)).map((s, i) => (
        <YStack key={i} gap="1">
          <XStack gap="3" items="center">
            <Text w={60} fontSize={15} color="color-10">Set {i + 1}</Text>
            {(['a', 'b'] as const).map((side, k) => (
              <Input
                key={side}
                flex={1}
                h={52}
                fontSize={22}
                fontWeight="700"
                text="center"
                keyboardType="number-pad"
                maxLength={1}
                value={s[side]}
                onChangeText={(v) => update(i, { [side]: v.replace(/\D/g, '') })}
                aria-label={`Set ${i + 1}, games de ${labels[k].toLowerCase()}`}
              />
            ))}
          </XStack>
          {isTiebreakSet(s) && (
            <XStack gap="3" items="center">
              <Text w={60} fontSize={13} color="color-10">Tie-break</Text>
              {(['tbA', 'tbB'] as const).map((k, j) => (
                <Input
                  key={k}
                  flex={1}
                  h={40}
                  fontSize={16}
                  text="center"
                  keyboardType="number-pad"
                  maxLength={2}
                  placeholder="opcional"
                  value={s[k]}
                  onChangeText={(v) => update(i, { [k]: v.replace(/\D/g, '') })}
                  aria-label={`Tie-break set ${i + 1}, ${labels[j].toLowerCase()}`}
                />
              ))}
            </XStack>
          )}
        </YStack>
      ))}
    </YStack>
  );
}
