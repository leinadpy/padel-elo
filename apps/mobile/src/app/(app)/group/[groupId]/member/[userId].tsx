import type { GroupRole, GroupSummary, MemberSummary } from '@padel-elo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { Button, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, errorMessage } from '@/components/form';
import { Loading } from '@/components/states';
import { api } from '@/lib/api';
import { useAccent } from '@/lib/colors';
import { ROLE_HINT, ROLE_LABEL } from '@/lib/roles';

const ROLES: GroupRole[] = ['ADMIN', 'COLLABORATOR', 'PLAYER'];

/** Cambiar el rol de un miembro o sacarlo del grupo (solo ADMIN). */
export default function MemberScreen() {
  const { groupId, userId } = useLocalSearchParams<{ groupId: string; userId: string }>();
  const c = useAccent();
  const qc = useQueryClient();
  // Sale de la lista que se acaba de ver: misma query, misma caché.
  const members = useQuery({
    queryKey: ['groups', groupId, 'members'],
    queryFn: () => api<MemberSummary[]>(`/groups/${groupId}/members`),
  });
  const member = members.data?.find((m) => m.userId === userId);
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api<GroupSummary[]>('/groups') });
  const group = groups.data?.find((g) => g.id === groupId);
  const [role, setRole] = useState<GroupRole | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = role ?? member?.role ?? null;

  async function done() {
    router.back();
    // ['groups'] trae mi rol (si me degradé) y la cantidad de miembros.
    await qc.invalidateQueries({ queryKey: ['groups'] });
  }

  async function save() {
    if (!member || !picked) return;
    if (picked === member.role) return router.back();
    setError(null);
    setBusy(true);
    try {
      await api(`/groups/${groupId}/members/${userId}`, { method: 'PATCH', body: JSON.stringify({ role: picked }) });
      await done();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  function expel() {
    if (!member) return;
    Alert.alert(
      `¿Sacar a ${member.name} del grupo?`,
      member.playerName
        ? `${member.playerName} y sus partidos quedan en el grupo, pero sin su cuenta.`
        : 'Va a poder volver solo si alguien le pasa el código.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sacar',
          style: 'destructive',
          onPress: async () => {
            setError(null);
            setBusy(true);
            try {
              await api(`/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
              if (member.isMe) {
                // Ya no estoy en el grupo: vuelvo a Mis grupos.
                router.dismissTo('/');
                qc.removeQueries({ queryKey: ['groups', groupId] });
                await qc.invalidateQueries({ queryKey: ['groups'], exact: true });
              } else {
                await done();
              }
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  function transfer() {
    if (!member || !group) return;
    Alert.alert(
      `¿Pasarle ${group.name} a ${member.name}?`,
      `El grupo pasa a ser de ${member.name}, que queda como admin y va a poder borrarlo o pasárselo a otra persona. Vos seguís como admin, pero no lo podés deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Pasárselo',
          style: 'destructive',
          onPress: async () => {
            setError(null);
            setBusy(true);
            try {
              await api(`/groups/${groupId}/transfer`, { method: 'POST', body: JSON.stringify({ userId }) });
              await done();
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          },
        },
      ],
    );
  }

  if (!member) return <Loading />;
  return (
    <YStack flex={1} bg="background">
      <ScrollView>
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <YStack gap="1">
            <Text fontSize={22} fontWeight="700">
              {member.name}
            </Text>
            <Text fontSize={15} color="color-10">
              {member.playerName ? `Juega como ${member.playerName}` : 'Sin jugador vinculado'}
            </Text>
          </YStack>

          <YStack gap="2" role="radiogroup" aria-label="Rol">
            {ROLES.map((r) => {
              const selected = picked === r;
              return (
                <Pressable key={r} role="radio" aria-checked={selected} onPress={() => setRole(r)} disabled={busy}>
                  <XStack
                    items="center"
                    gap="3"
                    p="3"
                    minH={60}
                    rounded="xl"
                    borderWidth={2}
                    borderColor={selected ? c.accent : 'border-color'}
                  >
                    <YStack
                      w={22}
                      h={22}
                      rounded={11}
                      borderWidth={2}
                      borderColor={selected ? c.accent : 'color-8'}
                      items="center"
                      justify="center"
                    >
                      {selected && <YStack w={10} h={10} rounded={5} bg={c.accent} />}
                    </YStack>
                    <YStack flex={1} gap="0.5">
                      <Text fontSize={16} fontWeight="600">
                        {ROLE_LABEL[r]}
                      </Text>
                      <Text fontSize={14} color="color-10">
                        {ROLE_HINT[r]}
                      </Text>
                    </YStack>
                  </XStack>
                </Pressable>
              );
            })}
          </YStack>

          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={save}>
            Guardar
          </PrimaryButton>
          {group?.isOwner && !member.isMe && (
            <Button h={48} fontSize={16} variant="outlined" disabled={busy} onPress={transfer}>
              <Text fontSize={16} fontWeight="600">
                Pasarle el grupo
              </Text>
            </Button>
          )}
          <Button h={48} fontSize={16} variant="outlined" disabled={busy} onPress={expel}>
            <Text fontSize={16} fontWeight="600" color={c.down}>
              {member.isMe ? 'Salir del grupo' : 'Sacar del grupo'}
            </Text>
          </Button>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
