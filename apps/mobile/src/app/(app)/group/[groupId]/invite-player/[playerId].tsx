import { CreateInviteInput, type GroupSummary, type InviteCreated, type PlayerSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Share } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { Loading } from '@/components/states';
import { api } from '@/lib/api';

/** Invitar a alguien a quedarse con un jugador sin cuenta (solo ADMIN). El email es opcional. */
export default function InvitePlayerScreen() {
  const { groupId, playerId } = useLocalSearchParams<{ groupId: string; playerId: string }>();
  const qc = useQueryClient();
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const players = useQuery({
    queryKey: ['groups', groupId, 'players'],
    queryFn: () => api<PlayerSummary[]>(`/groups/${groupId}/players`),
  });
  const group = groups.data?.find((g) => g.id === groupId);
  const player = players.data?.find((p) => p.id === playerId);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!group || !player) return;
    setError(null);
    const parsed = CreateInviteInput.safeParse({ email: email.trim() || undefined });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      const inv = await api<InviteCreated>(`/groups/${groupId}/players/${playerId}/invites`, {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      await qc.invalidateQueries({ queryKey: ['groups', groupId, 'players'] });
      await Share.share({
        message:
          `Te invito a «${group.name}» en Padel ELO para que te quedes con tu ELO como ${inv.playerName}.\n\n` +
          `Abrí este link: ${inv.link}\n\n` +
          (parsed.data.email ? `Entrá con tu cuenta ${parsed.data.email}. ` : '') +
          'Si no abre, copialo y pegalo en «Unirme a un grupo». Vence en 7 días.',
      });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  if (!group || !player) return <Loading />;
  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <YStack gap="1">
            <Text fontSize={22} fontWeight="700">
              Invitar a {player.displayName}
            </Text>
            <Text fontSize={15} color="color-10">
              Quien abra el link se queda con su ELO y su historial, sin que tengas que aprobarlo.
            </Text>
          </YStack>
          <Field
            id="email"
            label="Email (opcional)"
            placeholder="su@email.com"
            keyboardType="email-address"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={create}
          />
          <Text fontSize={13} color="color-10" mt="-2">
            Con email, solo la cuenta con ese email puede aceptarla: sirve si el link termina en un grupo de chat.
          </Text>
          {player.invitePending && (
            <Text fontSize={14} color="color-11">
              Ya tiene una invitación sin usar: el link nuevo anula el anterior.
            </Text>
          )}
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={create}>
            Crear link y compartir
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
