import type { GroupSummary, InvitePreview } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, errorMessage } from '@/components/form';
import { Loading } from '@/components/states';
import { api } from '@/lib/api';

/** Abre padelelo://invite/<token>, o lo que se pegó en "Unirme a un grupo". */
export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const queryClient = useQueryClient();
  // Sin caché: la invitación puede haberse usado o revocado desde la última vez.
  const preview = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api<InvitePreview>(`/invites/${token}`),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setError(null);
    setBusy(true);
    try {
      const group = await api<GroupSummary>(`/invites/${token}/accept`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      router.replace({ pathname: '/group/[groupId]', params: { groupId: group.id, name: group.name } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (preview.isPending) return <Loading />;
  return (
    <YStack flex={1} bg="background" p="6" gap="4" maxW={480} w="100%" self="center">
      {preview.isError ? (
        <>
          <Text fontSize={18} fontWeight="700">
            No se puede usar esta invitación
          </Text>
          <Text fontSize={16} color="color-11">
            {errorMessage(preview.error)}
          </Text>
          <Button h={48} fontSize={16} variant="outlined" onPress={close}>
            Volver
          </Button>
        </>
      ) : (
        <>
          <Card borderWidth={1} borderColor="border-color" rounded="xl" p="4" gap="2">
            <Text fontSize={14} color="color-10">
              {preview.data.groupName}
            </Text>
            <Text fontSize={22} fontWeight="700">
              Te invitaron a ser {preview.data.playerName}
            </Text>
            <Text fontSize={16} color="color-11">
              Vas a quedarte con su ELO y su historial de partidos.
              {preview.data.alreadyMember ? '' : ' También vas a entrar al grupo como jugador.'}
            </Text>
          </Card>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={accept}>
            Aceptar invitación
          </PrimaryButton>
          <Button h={48} fontSize={16} variant="outlined" disabled={busy} onPress={close}>
            Ahora no
          </Button>
        </>
      )}
    </YStack>
  );
}
