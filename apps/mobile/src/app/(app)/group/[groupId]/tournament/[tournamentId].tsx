import {
  can,
  roundLabel,
  type DrawInput,
  type GroupSummary,
  type PairingMode,
  type PlayerSummary,
  type TournamentDetail,
  type TournamentSlotView,
} from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView } from 'react-native';
import { Button, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { PAIRING_HINT, PAIRING_LABEL, STATUS_LABEL, pairName } from '@/lib/tournaments';

const MODES: PairingMode[] = ['BALANCED', 'RANDOM', 'MANUAL'];

export default function TournamentScreen() {
  const { groupId, tournamentId } = useLocalSearchParams<{ groupId: string; tournamentId: string }>();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const canManage = !!group && !group.isDemo && can(group.role, 'tournament.manage');
  const t = useQuery({
    queryKey: ['groups', groupId, 'tournaments', tournamentId],
    queryFn: () => api<TournamentDetail>(`/groups/${groupId}/tournaments/${tournamentId}`),
  });

  if (t.isPending) return <Loading />;
  if (t.isError) return <LoadError error={t.error} onRetry={() => void t.refetch()} />;
  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: t.data.name }} />
      <ScrollView refreshControl={<RefreshControl refreshing={t.isRefetching} onRefresh={() => void t.refetch()} />}>
        <YStack p="4" gap="4" maxW={560} w="100%" self="center" pb="8">
          <Text fontSize={14} color="color-10">
            {STATUS_LABEL[t.data.status]} · {t.data.entrantCount} jugadores · {t.data.matchFormat === 'ONE_SET' ? 'a un set' : 'al mejor de 3'} · bonus +
            {t.data.bonusChampion} / +{t.data.bonusRunnerUp}
          </Text>
          {t.data.status === 'DRAFT' ? (
            <DraftView groupId={groupId} t={t.data} canManage={canManage} />
          ) : (
            <BracketView groupId={groupId} t={t.data} canManage={canManage} />
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}

/** Refresca el torneo, la lista y todo lo que mueve el ELO. */
function useRefresh(groupId: string) {
  const qc = useQueryClient();
  return (t?: TournamentDetail) => {
    if (t) qc.setQueryData(['groups', groupId, 'tournaments', t.id], t);
    return qc.invalidateQueries({ queryKey: ['groups', groupId] });
  };
}

// ───────────── Inscripción y sorteo ─────────────

function DraftView({ groupId, t, canManage }: { groupId: string; t: TournamentDetail; canManage: boolean }) {
  const c = useAccent();
  const refresh = useRefresh(groupId);
  const [mode, setMode] = useState<PairingMode>('BALANCED');
  const [wildcard, setWildcard] = useState<string | null>(null);
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const odd = t.entrantCount % 2 === 1;
  const players = useQuery({
    queryKey: ['groups', groupId, 'players'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/players`),
    enabled: canManage && odd,
  });
  const entered = new Set(t.entries.map((e) => e.playerId));
  const candidates = (players.data ?? []).filter((p) => !entered.has(p.id));
  const wildcardName = candidates.find((p) => p.id === wildcard)?.displayName;

  // Para armar a mano: inscriptos + comodín, y los que todavía no tienen pareja.
  const pool = [...t.entries.map((e) => ({ id: e.playerId, name: e.displayName })), ...(wildcard && wildcardName ? [{ id: wildcard, name: wildcardName }] : [])];
  const nameOf = (id: string) => pool.find((p) => p.id === id)?.name ?? '?';
  const paired = new Set(pairs.flat());
  const unpaired = pool.filter((p) => !paired.has(p.id));

  function tapForPair(id: string) {
    if (!pending) return setPending(id);
    if (pending === id) return setPending(null);
    setPairs((ps) => [...ps, [pending, id]]);
    setPending(null);
  }

  async function draw() {
    setError(null);
    if (odd && !wildcard) return setError('Elegí un comodín.');
    if (mode === 'MANUAL' && unpaired.length) return setError('Faltan armar parejas.');
    const body: DrawInput = { pairingMode: mode, ...(wildcard && { wildcardPlayerId: wildcard }), ...(mode === 'MANUAL' && { pairs }) };
    setBusy(true);
    try {
      await refresh(await api<TournamentDetail>(`/groups/${groupId}/tournaments/${t.id}/draw`, { method: 'POST', body: JSON.stringify(body) }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert(`¿Borrar ${t.name}?`, 'Todavía no tiene partidos.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/groups/${groupId}/tournaments/${t.id}`, { method: 'DELETE' });
            router.back();
            await refresh();
          } catch (e) {
            setError(errorMessage(e));
          }
        },
      },
    ]);
  }

  return (
    <>
      <YStack gap="2">
        <XStack items="baseline" justify="space-between">
          <Text fontSize={18} fontWeight="700">
            Inscriptos
          </Text>
          {canManage && (
            <Link href={{ pathname: '/group/[groupId]/tournament-edit/[tournamentId]', params: { groupId, tournamentId: t.id } }} asChild>
              <Button h={36} px="2" bg="transparent" borderWidth={0}>
                <Text fontSize={15} fontWeight="600" color={c.accent}>
                  Editar
                </Text>
              </Button>
            </Link>
          )}
        </XStack>
        <YStack rounded="xl" borderWidth={1} borderColor="border-color" overflow="hidden">
          {t.entries.map((e, i) => (
            <XStack key={e.playerId} h={48} px="4" items="center" justify="space-between" borderTopWidth={i ? 1 : 0} borderColor="border-color">
              <Text fontSize={16}>{e.displayName}</Text>
              <Text fontSize={15} color="color-10">
                {e.rating}
              </Text>
            </XStack>
          ))}
        </YStack>
      </YStack>

      {canManage && (
        <YStack gap="3" pt="2">
          <Text fontSize={18} fontWeight="700">
            Sorteo
          </Text>
          <YStack gap="2" role="radiogroup" aria-label="Cómo se arman las parejas">
            {MODES.map((m) => {
              const selected = mode === m;
              return (
                <Pressable
                  key={m}
                  role="radio"
                  aria-checked={selected}
                  onPress={() => {
                    setMode(m);
                    setPairs([]);
                    setPending(null);
                  }}
                  disabled={busy}
                >
                  <XStack items="center" gap="3" p="3" minH={60} rounded="xl" borderWidth={2} borderColor={selected ? c.accent : 'border-color'}>
                    <YStack w={22} h={22} rounded={11} borderWidth={2} borderColor={selected ? c.accent : 'color-8'} items="center" justify="center">
                      {selected && <YStack w={10} h={10} rounded={5} bg={c.accent} />}
                    </YStack>
                    <YStack flex={1} gap="0.5">
                      <Text fontSize={16} fontWeight="600">
                        {PAIRING_LABEL[m]}
                      </Text>
                      <Text fontSize={14} color="color-10">
                        {PAIRING_HINT[m]}
                      </Text>
                    </YStack>
                  </XStack>
                </Pressable>
              );
            })}
          </YStack>

          {odd && (
            <YStack gap="2">
              <Text fontSize={15} fontWeight="600">
                Comodín
              </Text>
              <Text fontSize={13} color="color-10">
                Son impares. Elegí a alguien del grupo que no esté inscripto para completar la última pareja.
              </Text>
              {players.isPending ? (
                <Spinner />
              ) : candidates.length === 0 ? (
                <Text fontSize={14} color="color-10">
                  No queda nadie sin inscribir: sumá o sacá un jugador.
                </Text>
              ) : (
                <XStack gap="2" flexWrap="wrap">
                  {candidates.map((p) => {
                    const on = wildcard === p.id;
                    const Btn = on ? PrimaryButton : Button;
                    return (
                      <Btn
                        key={p.id}
                        h={40}
                        px="3"
                        fontSize={15}
                        variant={on ? undefined : 'outlined'}
                        role="radio"
                        aria-checked={on}
                        onPress={() => {
                          setWildcard(on ? null : p.id);
                          setPairs([]);
                          setPending(null);
                        }}
                      >
                        {p.displayName}
                      </Btn>
                    );
                  })}
                </XStack>
              )}
            </YStack>
          )}

          {mode === 'MANUAL' && (
            <YStack gap="2">
              <Text fontSize={13} color="color-10">
                Tocá dos jugadores para formar una pareja.
              </Text>
              {pairs.map(([a, b], i) => (
                <XStack key={`${a}-${b}`} h={48} px="4" items="center" justify="space-between" rounded="xl" borderWidth={1} borderColor="border-color">
                  <Text fontSize={16} fontWeight="600">
                    {nameOf(a)} y {nameOf(b)}
                  </Text>
                  <Button h={36} px="2" bg="transparent" borderWidth={0} aria-label="Deshacer pareja" onPress={() => setPairs((ps) => ps.filter((_, j) => j !== i))}>
                    <Text fontSize={15} color={c.down}>
                      Deshacer
                    </Text>
                  </Button>
                </XStack>
              ))}
              <XStack gap="2" flexWrap="wrap">
                {unpaired.map((p) => {
                  const on = pending === p.id;
                  const Btn = on ? PrimaryButton : Button;
                  return (
                    <Btn key={p.id} h={40} px="3" fontSize={15} variant={on ? undefined : 'outlined'} onPress={() => tapForPair(p.id)}>
                      {p.name}
                    </Btn>
                  );
                })}
              </XStack>
            </YStack>
          )}

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={draw}>
            Sortear y armar el cuadro
          </PrimaryButton>
          <Button h={44} variant="outlined" disabled={busy} onPress={remove}>
            <Text fontSize={15} fontWeight="600" color={c.down}>
              Borrar torneo
            </Text>
          </Button>
        </YStack>
      )}
    </>
  );
}

// ───────────── Cuadro ─────────────

function BracketView({ groupId, t, canManage }: { groupId: string; t: TournamentDetail; canManage: boolean }) {
  const c = useAccent();
  const refresh = useRefresh(groupId);
  const [error, setError] = useState<string | null>(null);
  const pair = (id: string | null) => t.pairs.find((p) => p.id === id);
  const at = (r: number, p: number) => t.slots.find((s) => s.round === r && s.position === p);
  const rounds = Array.from({ length: t.rounds }, (_, i) => i + 1);
  const size = 2 ** t.rounds;

  function cancel() {
    Alert.alert(`¿Cancelar ${t.name}?`, 'Los partidos ya jugados siguen contando para el ELO. No hay bonus.', [
      { text: 'Volver', style: 'cancel' },
      {
        text: 'Cancelar torneo',
        style: 'destructive',
        onPress: async () => {
          try {
            await refresh(await api<TournamentDetail>(`/groups/${groupId}/tournaments/${t.id}/cancel`, { method: 'POST' }));
          } catch (e) {
            setError(errorMessage(e));
          }
        },
      },
    ]);
  }

  return (
    <>
      {t.status === 'FINISHED' && (
        <YStack p="4" gap="1" rounded="xl" bg={c.bannerBg}>
          <Text fontSize={18} fontWeight="700" color={c.bannerTitle}>
            🏆 {pairName(pair(t.championPairId))}
          </Text>
          <Text fontSize={15} color={c.bannerText}>
            Campeones, +{t.bonusChampion} cada uno. Subcampeones: {pairName(pair(t.runnerUpPairId))}, +{t.bonusRunnerUp}.
          </Text>
        </YStack>
      )}

      {rounds.map((r) => (
        <YStack key={r} gap="2">
          <Text fontSize={13} fontWeight="700" color="color-10">
            {roundLabel(r, t.rounds).toUpperCase()}
          </Text>
          {Array.from({ length: size / 2 ** r }, (_, p) => {
            const s = at(r, p);
            return <SlotCard key={p} groupId={groupId} t={t} slot={s} canManage={canManage} />;
          })}
        </YStack>
      ))}

      <YStack gap="2">
        <Text fontSize={13} fontWeight="700" color="color-10">
          PAREJAS
        </Text>
        {t.pairs.map((p) => (
          <XStack key={p.id} gap="3" items="center">
            <Text w={28} fontSize={14} color="color-10" text="right">
              {p.seed}
            </Text>
            <Text fontSize={15} flex={1}>
              {pairName(p)}
              {p.wildcard ? ' (comodín)' : ''}
            </Text>
          </XStack>
        ))}
      </YStack>

      <ErrorText>{error}</ErrorText>
      {canManage && t.status === 'IN_PROGRESS' && (
        <Button h={44} variant="outlined" onPress={cancel}>
          <Text fontSize={15} fontWeight="600" color={c.down}>
            Cancelar torneo
          </Text>
        </Button>
      )}
    </>
  );
}

function SlotCard({ groupId, t, slot, canManage }: { groupId: string; t: TournamentDetail; slot?: TournamentSlotView; canManage: boolean }) {
  const c = useAccent();
  const pair = (id: string | null) => t.pairs.find((p) => p.id === id);
  const row = (pairId: string | null, side: 'a' | 'b', placeholder: string) => {
    const won = !!slot?.winnerPairId && slot.winnerPairId === pairId;
    const lost = !!slot?.winnerPairId && !!pairId && !won;
    return (
      <XStack h={40} px="3" items="center" gap="2">
        <Text flex={1} fontSize={15} fontWeight={won ? '700' : '400'} color={lost ? 'color-10' : undefined} numberOfLines={1}>
          {pairId ? pairName(pair(pairId)) : placeholder}
        </Text>
        {slot?.sets?.map((s, i) => (
          <Text key={i} w={22} text="center" fontSize={16} fontWeight={won ? '700' : '400'} color={lost ? 'color-10' : undefined}>
            {s[side]}
          </Text>
        ))}
      </XStack>
    );
  };
  const body = (
    <YStack rounded="xl" borderWidth={1} borderColor={slot && canManage && slot.editable && !slot.matchId ? c.accent : 'border-color'} overflow="hidden">
      {row(slot?.pairAId ?? null, 'a', 'A definir')}
      <YStack h={1} bg="border-color" />
      {row(slot?.pairBId ?? null, 'b', slot ? 'Pasa directo' : 'A definir')}
      {slot && canManage && slot.editable && !slot.matchId && (
        <XStack h={36} px="3" items="center" bg={c.bannerBg}>
          <Text fontSize={14} fontWeight="600" color={c.accent}>
            Cargar resultado ›
          </Text>
        </XStack>
      )}
    </YStack>
  );
  if (!slot || !canManage || !slot.editable) return body;
  return (
    <Link href={{ pathname: '/group/[groupId]/tournament-result/[slotId]', params: { groupId, tournamentId: t.id, slotId: slot.id } }} asChild>
      <Pressable
        role="button"
        aria-label={`${pairName(pair(slot.pairAId))} contra ${pairName(pair(slot.pairBId))}. ${slot.matchId ? 'Tocá para corregir.' : 'Tocá para cargar el resultado.'}`}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        {body}
      </Pressable>
    </Link>
  );
}
