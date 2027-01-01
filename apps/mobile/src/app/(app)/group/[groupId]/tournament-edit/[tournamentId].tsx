import { TournamentInput, type MatchFormat, type PlayerSummary, type TournamentDetail } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { Button, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

/** Crear (tournamentId = "new") o editar un torneo en inscripción. */
export default function TournamentEditScreen() {
  const { groupId, tournamentId } = useLocalSearchParams<{ groupId: string; tournamentId: string }>();
  const isNew = tournamentId === 'new';
  const players = useQuery({
    queryKey: ['groups', groupId, 'players'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/players`),
  });
  const tournament = useQuery({
    queryKey: ['groups', groupId, 'tournaments', tournamentId],
    queryFn: () => api<TournamentDetail>(`/groups/${groupId}/tournaments/${tournamentId}`),
    enabled: !isNew,
  });
  const failed = players.isError ? players : tournament.isError ? tournament : null;
  if (failed) return <LoadError error={failed.error} onRetry={() => void failed.refetch()} />;
  if (!players.data || (!isNew && !tournament.data)) return <Loading />;
  return <Form groupId={groupId} players={players.data} initial={tournament.data ?? null} />;
}

function Form({ groupId, players, initial }: { groupId: string; players: PlayerSummary[]; initial: TournamentDetail | null }) {
  const c = useAccent();
  const qc = useQueryClient();
  const [name, setName] = useState(initial?.name ?? 'Relámpago');
  const [format, setFormat] = useState<MatchFormat>(initial?.matchFormat ?? 'ONE_SET');
  const [champ, setChamp] = useState(String(initial?.bonusChampion ?? 15));
  const [runner, setRunner] = useState(String(initial?.bonusRunnerUp ?? 8));
  const [picked, setPicked] = useState<Set<string>>(new Set(initial?.entries.map((e) => e.playerId) ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function save() {
    setError(null);
    const parsed = TournamentInput.safeParse({
      name,
      matchFormat: format,
      bonusChampion: Number(champ.replace(',', '.')),
      bonusRunnerUp: Number(runner.replace(',', '.')),
      playerIds: [...picked],
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      const t = await api<TournamentDetail>(initial ? `/groups/${groupId}/tournaments/${initial.id}` : `/groups/${groupId}/tournaments`, {
        method: initial ? 'PATCH' : 'POST',
        body: JSON.stringify(parsed.data),
      });
      qc.setQueryData(['groups', groupId, 'tournaments', t.id], t);
      await qc.invalidateQueries({ queryKey: ['groups', groupId, 'tournaments'], exact: true });
      if (initial) router.back();
      else router.replace({ pathname: '/group/[groupId]/tournament/[tournamentId]', params: { groupId, tournamentId: t.id } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: initial ? 'Editar torneo' : 'Nuevo torneo' }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre" autoCapitalize="sentences" value={name} onChangeText={setName} />

          <XStack gap="2" role="radiogroup" aria-label="Formato">
            {(['ONE_SET', 'BEST_OF_3'] as const).map((f) => {
              const Btn = format === f ? PrimaryButton : Button;
              return (
                <Btn key={f} flex={1} h={40} fontWeight="600" variant={format === f ? undefined : 'outlined'} role="radio" aria-checked={format === f} onPress={() => setFormat(f)}>
                  {f === 'BEST_OF_3' ? 'Al mejor de 3' : 'A un set'}
                </Btn>
              );
            })}
          </XStack>

          <XStack gap="3">
            <YStack flex={1}>
              <Field id="champ" label="Bonus campeones" keyboardType="number-pad" value={champ} onChangeText={setChamp} />
            </YStack>
            <YStack flex={1}>
              <Field id="runner" label="Bonus subcampeones" keyboardType="number-pad" value={runner} onChangeText={setRunner} />
            </YStack>
          </XStack>
          <Text fontSize={13} color="color-10" mt="-2">
            Puntos de ELO que suma cada jugador de la pareja al terminar el torneo, en el histórico y en la temporada.
          </Text>

          <XStack items="baseline" justify="space-between" pt="2">
            <Text fontSize={18} fontWeight="700">
              Inscriptos
            </Text>
            <Text fontSize={15} color={picked.size >= 4 ? c.accent : 'color-10'} fontWeight="600">
              {picked.size} {picked.size === 1 ? 'jugador' : 'jugadores'}
            </Text>
          </XStack>
          {picked.size % 2 === 1 && (
            <Text fontSize={13} color="color-10" mt="-2">
              Son impares: al sortear vas a elegir un comodín que complete la última pareja.
            </Text>
          )}
          <YStack rounded="xl" borderWidth={1} borderColor="border-color" overflow="hidden">
            {players.map((p, i) => {
              const on = picked.has(p.id);
              return (
                <Pressable key={p.id} role="checkbox" aria-checked={on} onPress={() => toggle(p.id)} disabled={busy}>
                  <XStack h={52} px="4" gap="3" items="center" borderTopWidth={i ? 1 : 0} borderColor="border-color">
                    <YStack
                      w={24}
                      h={24}
                      rounded="sm"
                      borderWidth={2}
                      borderColor={on ? c.accent : 'color-8'}
                      bg={on ? c.accent : 'transparent'}
                      items="center"
                      justify="center"
                    >
                      {on && (
                        <Text fontSize={14} color={c.onAccent} fontWeight="700">
                          ✓
                        </Text>
                      )}
                    </YStack>
                    <Text fontSize={16} flex={1} numberOfLines={1}>
                      {p.displayName}
                    </Text>
                  </XStack>
                </Pressable>
              );
            })}
          </YStack>

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            {initial ? 'Guardar' : 'Crear torneo'}
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
