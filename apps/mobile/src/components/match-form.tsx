import { MatchInput, matchWinner, type MatchFormat, type MatchSummary, type PlayerSummary, type SetScore } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Button, Input, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { formatDay } from '@/lib/format';

type Slot = 0 | 1 | 2 | 3; // 0-1 pareja A, 2-3 pareja B
const SLOTS: Slot[] = [0, 1, 2, 3];
type SetDraft = { a: string; b: string; tbA: string; tbB: string };
const emptySet = (): SetDraft => ({ a: '', b: '', tbA: '', tbB: '' });
/** Cuándo se jugó: días para atrás desde hoy, o la fecha que ya tenía (al editar). */
type When = number | 'original';
const DAYS = [
  { label: 'Hoy', days: 0 },
  { label: 'Ayer', days: 1 },
  { label: 'Anteayer', days: 2 },
] as const;

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const isTiebreakSet = (s: SetDraft) => {
  const a = num(s.a), b = num(s.b);
  return (a === 7 && b === 6) || (a === 6 && b === 7);
};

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

function draftsFrom(match?: MatchSummary): SetDraft[] {
  const drafts = [emptySet(), emptySet(), emptySet()];
  match?.sets.forEach((s, i) => {
    drafts[i] = { a: String(s.a), b: String(s.b), tbA: s.tiebreak ? String(s.tiebreak.a) : '', tbB: s.tiebreak ? String(s.tiebreak.b) : '' };
  });
  return drafts;
}

/** Si la fecha original cae en hoy/ayer/anteayer, se muestra como ese botón; si no, como "original". */
function whenFrom(match?: MatchSummary): When {
  if (!match) return 0;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const played = new Date(match.playedAt);
  for (const d of DAYS) {
    const from = startOfToday.getTime() - d.days * 86_400_000;
    if (played.getTime() >= from && played.getTime() < from + 86_400_000) return d.days;
  }
  return 'original';
}

export interface MatchFormProps {
  groupId: string;
  /** Partido a editar; sin él, el formulario arranca vacío. */
  initial?: MatchSummary;
  submitLabel: string;
  onSubmit: (body: MatchInput) => Promise<void>;
  /** Solo al editar: muestra "Borrar partido" (con confirmación). */
  onDelete?: () => Promise<void>;
}

export function MatchForm({ groupId, initial, submitLabel, onSubmit, onDelete }: MatchFormProps) {
  const queryClient = useQueryClient();
  const c = useAccent();

  const players = useQuery({
    queryKey: ['groups', groupId, 'players'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/players`),
  });

  const [slots, setSlots] = useState<(string | null)[]>(() =>
    initial ? [...initial.teamA, ...initial.teamB].map((p) => p.playerId) : [null, null, null, null],
  );
  const [active, setActive] = useState<Slot | null>(initial ? null : 0);
  const [format, setFormat] = useState<MatchFormat>(initial?.format ?? 'BEST_OF_3');
  const [sets, setSets] = useState<SetDraft[]>(() => draftsFrom(initial));
  const [when, setWhen] = useState<When>(() => whenFrom(initial));
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Nombres: los jugadores activos, más los del partido original (por si alguno se desactivó).
  const names = useMemo(() => {
    const m = new Map<string, string>();
    initial && [...initial.teamA, ...initial.teamB].forEach((p) => m.set(p.playerId, p.displayName));
    (players.data ?? []).forEach((p) => m.set(p.id, p.displayName));
    return m;
  }, [players.data, initial]);
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? '?') : null);

  function assign(playerId: string) {
    if (active === null) return;
    const next = [...slots];
    next[active] = playerId;
    setSlots(next);
    // Saltar al próximo lugar vacío.
    const empty = SLOTS.find((i) => i > active && !next[i]) ?? SLOTS.find((i) => !next[i]) ?? null;
    setActive(empty);
  }

  async function addPlayer() {
    const displayName = newName.trim();
    if (!displayName) return;
    setAdding(true);
    setError(null);
    try {
      const p = await api<PlayerSummary>(`/groups/${groupId}/players`, { method: 'POST', body: JSON.stringify({ displayName }) });
      queryClient.setQueryData<PlayerSummary[]>(['groups', groupId, 'players'], (old) =>
        [...(old ?? []), p].sort((x, y) => x.displayName.localeCompare(y.displayName)),
      );
      setNewName('');
      assign(p.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  }

  // Sets visibles: 1 a un set; 2 al mejor de 3, y el 3.º solo si van 1 a 1.
  const parsedSets = toSets(sets);
  const firstTwoSplit = (() => {
    const two = parsedSets.slice(0, 2);
    if (two.length < 2) return false;
    const w = two.map((s) => (s.a > s.b ? 'A' : s.b > s.a ? 'B' : null));
    return w[0] !== null && w[1] !== null && w[0] !== w[1];
  })();
  const visibleSets = format === 'ONE_SET' ? 1 : firstTwoSplit ? 3 : 2;
  const setsToSend = parsedSets.slice(0, visibleSets);

  let winnerPreview: string | null = null;
  try {
    const w = matchWinner(setsToSend, format);
    const winners = (w === 'A' ? [slots[0], slots[1]] : [slots[2], slots[3]]).map(nameOf).filter(Boolean);
    winnerPreview = winners.length === 2 ? `Ganan ${winners.join(' y ')}` : `Gana la pareja ${w}`;
  } catch {
    // Resultado incompleto: sin vista previa.
  }

  function updateSet(i: number, patch: Partial<SetDraft>) {
    setSets((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  async function save() {
    setError(null);
    if (slots.some((s) => !s)) return setError('Elegí los 4 jugadores.');
    const playedAt =
      when === 'original' && initial ? new Date(initial.playedAt) : new Date(Date.now() - (when as number) * 86_400_000);
    const parsed = MatchInput.safeParse({
      playedAt: playedAt.toISOString(),
      format,
      sets: setsToSend,
      participants: slots.map((playerId, i) => ({ playerId: playerId!, team: i < 2 ? 'A' : 'B' })),
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy('save');
    try {
      await onSubmit(parsed.data);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  function confirmDelete() {
    if (!onDelete) return;
    Alert.alert('¿Borrar el partido?', 'Se recalcula el ELO de todos sin este partido. No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await onDelete();
          } catch (e) {
            setError(errorMessage(e));
            setBusy(null);
          }
        },
      },
    ]);
  }

  if (players.isPending) return <Loading />;
  if (players.isError) return <LoadError error={players.error} onRetry={() => void players.refetch()} />;

  const chosen = new Set(slots.filter(Boolean));
  const available = players.data.filter((p) => !chosen.has(p.id));
  const whenOptions: { key: When; label: string }[] = [
    ...(when === 'original' && initial ? [{ key: 'original' as const, label: formatDay(initial.playedAt) }] : []),
    ...DAYS.map((d) => ({ key: d.days, label: d.label })),
  ];

  const slotButton = (i: Slot) => {
    const id = slots[i];
    const isActive = active === i;
    return (
      <Button
        key={i}
        flex={1}
        h={48}
        fontSize={16}
        fontWeight={id ? '600' : '400'}
        variant="outlined"
        borderWidth={isActive ? 2 : 1}
        borderColor={isActive ? c.accent : 'border-color'}
        aria-label={`Lugar ${i + 1}: ${nameOf(id) ?? 'vacío'}`}
        onPress={() => setActive(i)}
        onLongPress={() => {
          const next = [...slots];
          next[i] = null;
          setSlots(next);
          setActive(i);
        }}
      >
        {nameOf(id) ?? 'Elegir'}
      </Button>
    );
  };

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <YStack p="4" gap="5" maxW={560} w="100%" self="center">
          {/* Parejas */}
          <YStack gap="2">
            <Text fontSize={13} fontWeight="700" color="color-10">PAREJA A</Text>
            <XStack gap="2">{slotButton(0)}{slotButton(1)}</XStack>
            <Text fontSize={13} fontWeight="700" color="color-10" mt="2">PAREJA B</Text>
            <XStack gap="2">{slotButton(2)}{slotButton(3)}</XStack>
            <Text fontSize={13} color="color-10">Tocá un lugar y después un jugador. Mantené apretado para vaciarlo.</Text>
          </YStack>

          {/* Jugadores */}
          {active !== null && (
            <YStack gap="2">
              <XStack flexWrap="wrap" gap="2">
                {available.map((p) => (
                  <Button key={p.id} h={40} px="3" fontSize={15} variant="outlined" onPress={() => assign(p.id)}>
                    {p.displayName}
                  </Button>
                ))}
              </XStack>
              <XStack gap="2" items="center">
                <Input
                  flex={1}
                  h={44}
                  fontSize={16}
                  placeholder="Jugador nuevo (sin cuenta)"
                  autoCapitalize="words"
                  value={newName}
                  onChangeText={setNewName}
                  onSubmitEditing={addPlayer}
                  aria-label="Nombre del jugador nuevo"
                />
                <Button h={44} fontWeight="600" disabled={adding || !newName.trim()} onPress={addPlayer}>
                  {adding ? <Spinner /> : 'Agregar'}
                </Button>
              </XStack>
            </YStack>
          )}

          {/* Formato */}
          <XStack gap="2" role="radiogroup" aria-label="Formato">
            {(['BEST_OF_3', 'ONE_SET'] as const).map((f) => {
              const Btn = format === f ? PrimaryButton : Button;
              return (
                <Btn key={f} flex={1} h={40} fontWeight="600" variant={format === f ? undefined : 'outlined'} role="radio" aria-checked={format === f} onPress={() => setFormat(f)}>
                  {f === 'BEST_OF_3' ? 'Al mejor de 3' : 'A un set'}
                </Btn>
              );
            })}
          </XStack>

          {/* Resultado */}
          <YStack gap="2">
            <XStack gap="3" items="center">
              <Text w={60} />
              <Text flex={1} text="center" fontSize={13} fontWeight="700" color="color-10">PAREJA A</Text>
              <Text flex={1} text="center" fontSize={13} fontWeight="700" color="color-10">PAREJA B</Text>
            </XStack>
            {sets.slice(0, visibleSets).map((s, i) => (
              <YStack key={i} gap="1">
                <XStack gap="3" items="center">
                  <Text w={60} fontSize={15} color="color-10">Set {i + 1}</Text>
                  {(['a', 'b'] as const).map((side) => (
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
                      onChangeText={(v) => updateSet(i, { [side]: v.replace(/\D/g, '') })}
                      aria-label={`Set ${i + 1}, games pareja ${side.toUpperCase()}`}
                    />
                  ))}
                </XStack>
                {isTiebreakSet(s) && (
                  <XStack gap="3" items="center">
                    <Text w={60} fontSize={13} color="color-10">Tie-break</Text>
                    {(['tbA', 'tbB'] as const).map((k) => (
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
                        onChangeText={(v) => updateSet(i, { [k]: v.replace(/\D/g, '') })}
                        aria-label={`Tie-break set ${i + 1}, pareja ${k === 'tbA' ? 'A' : 'B'}`}
                      />
                    ))}
                  </XStack>
                )}
              </YStack>
            ))}
            {winnerPreview && (
              <Text fontSize={16} fontWeight="600" color={c.up}>
                {winnerPreview}
              </Text>
            )}
          </YStack>

          {/* Fecha */}
          <YStack gap="2">
            <Text fontSize={13} fontWeight="700" color="color-10">CUÁNDO</Text>
            <XStack gap="2" role="radiogroup" aria-label="Fecha">
              {whenOptions.map((o) => {
                const selected = when === o.key;
                const Btn = selected ? PrimaryButton : Button;
                return (
                  <Btn key={String(o.key)} flex={1} h={40} px="1" fontWeight="600" variant={selected ? undefined : 'outlined'} role="radio" aria-checked={selected} onPress={() => setWhen(o.key)}>
                    {o.label}
                  </Btn>
                );
              })}
            </XStack>
          </YStack>

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={52} fontSize={17} fontWeight="700" disabled={busy !== null} icon={busy === 'save' ? <Spinner color="white" /> : undefined} onPress={save}>
            {submitLabel}
          </PrimaryButton>
          {onDelete && (
            <Button h={48} fontSize={16} fontWeight="600" variant="outlined" borderColor={c.down} color={c.down} disabled={busy !== null} icon={busy === 'delete' ? <Spinner /> : undefined} onPress={confirmDelete}>
              Borrar partido
            </Button>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
