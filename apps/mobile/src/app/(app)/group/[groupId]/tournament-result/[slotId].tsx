import { matchWinner, roundLabel, SlotResultInput, type TournamentDetail } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, errorMessage } from '@/components/form';
import { draftsFrom, SetsEditor, setsToSend, type SetDraft } from '@/components/sets-editor';
import { Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { pairName } from '@/lib/tournaments';

/** Cargar o corregir el resultado de un cruce del cuadro. */
export default function SlotResultScreen() {
  const { groupId, tournamentId, slotId } = useLocalSearchParams<{ groupId: string; tournamentId: string; slotId: string }>();
  const c = useAccent();
  const qc = useQueryClient();
  const t = useQuery({
    queryKey: ['groups', groupId, 'tournaments', tournamentId],
    queryFn: () => api<TournamentDetail>(`/groups/${groupId}/tournaments/${tournamentId}`),
  });
  const slot = t.data?.slots.find((s) => s.id === slotId);
  const [drafts, setDrafts] = useState<SetDraft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!t.data || !slot) return <Loading />;

  const sets = drafts ?? draftsFrom(slot.sets);
  const format = t.data.matchFormat;
  const a = pairName(t.data.pairs.find((p) => p.id === slot.pairAId));
  const b = pairName(t.data.pairs.find((p) => p.id === slot.pairBId));
  const toSend = setsToSend(sets, format);
  let preview: string | null = null;
  try {
    preview = `Ganan ${matchWinner(toSend, format) === 'A' ? a : b}`;
  } catch {
    // Resultado incompleto.
  }

  async function save() {
    setError(null);
    const parsed = SlotResultInput.safeParse({ sets: toSend });
    if (!parsed.success || !preview) return setError('Cargá un resultado completo.');
    setBusy(true);
    try {
      const updated = await api<TournamentDetail>(`/groups/${groupId}/tournaments/${tournamentId}/slots/${slotId}/result`, {
        method: 'PUT',
        body: JSON.stringify(parsed.data),
      });
      qc.setQueryData(['groups', groupId, 'tournaments', tournamentId], updated);
      router.back();
      // Ranking, partidos y lista de torneos cambian con el resultado.
      await qc.invalidateQueries({ queryKey: ['groups', groupId] });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: roundLabel(slot.round, t.data.rounds) }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Text fontSize={17} fontWeight="600">
            {a} <Text color="color-10">vs</Text> {b}
          </Text>
          <Text fontSize={14} color="color-10" mt="-2">
            {format === 'ONE_SET' ? 'A un set' : 'Al mejor de 3'}
          </Text>
          <SetsEditor drafts={sets} format={format} onChange={setDrafts} labels={[a, b]} />
          {preview && (
            <Text fontSize={16} fontWeight="600" color={c.up}>
              {preview}
            </Text>
          )}
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            {slot.matchId ? 'Corregir resultado' : 'Guardar resultado'}
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
