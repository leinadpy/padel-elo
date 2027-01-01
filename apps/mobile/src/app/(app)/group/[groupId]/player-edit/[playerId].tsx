import { UpdatePlayerInput, type PlayerProfile } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Button, Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { LoadError, Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';

/** Renombrar, dar de baja o reactivar un jugador (ADMIN o COLLABORATOR). */
export default function PlayerEditScreen() {
  const { groupId, playerId } = useLocalSearchParams<{ groupId: string; playerId: string }>();
  const profile = useQuery({
    queryKey: ['groups', groupId, 'players', playerId, 'profile'],
    queryFn: () => api<PlayerProfile>(`/groups/${groupId}/players/${playerId}/profile`),
  });
  if (profile.isPending) return <Loading />;
  if (profile.isError) return <LoadError error={profile.error} onRetry={() => void profile.refetch()} />;
  return <Form groupId={groupId} player={profile.data.player} />;
}

function Form({ groupId, player }: { groupId: string; player: PlayerProfile['player'] }) {
  const c = useAccent();
  const qc = useQueryClient();
  const [name, setName] = useState(player.displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(body: UpdatePlayerInput) {
    setError(null);
    const parsed = UpdatePlayerInput.safeParse(body);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      await api(`/groups/${groupId}/players/${player.id}`, { method: 'PATCH', body: JSON.stringify(parsed.data) });
      router.back();
      await qc.invalidateQueries({ queryKey: ['groups', groupId] });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function deactivate() {
    Alert.alert(
      `¿Dar de baja a ${player.displayName}?`,
      'Sale del ranking y de la carga de partidos. Sus partidos quedan y se puede reactivar cuando quieras.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Dar de baja', style: 'destructive', onPress: () => void send({ active: false }) },
      ],
    );
  }

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre" autoCapitalize="words" value={name} onChangeText={setName} />
          {player.hasAccount && (
            <Text fontSize={13} color="color-10" mt="-2">
              Es el nombre que ve todo el grupo en el ranking; no cambia el de su cuenta.
            </Text>
          )}
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={() => send({ displayName: name })}>
            Guardar
          </PrimaryButton>
          {player.active ? (
            <Button h={48} variant="outlined" disabled={busy} onPress={deactivate}>
              <Text fontSize={16} fontWeight="600" color={c.down}>
                Dar de baja
              </Text>
            </Button>
          ) : (
            <Button h={48} variant="outlined" disabled={busy} onPress={() => void send({ active: true })}>
              <Text fontSize={16} fontWeight="600" color={c.accent}>
                Reactivar
              </Text>
            </Button>
          )}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
