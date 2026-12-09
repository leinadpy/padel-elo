import { CreateGroupInput, type GroupSummary } from '@padel-elo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { api } from '@/lib/api';

export default function NewGroupScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const parsed = CreateGroupInput.safeParse({ name, description: description || undefined });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      const group = await api<GroupSummary>('/groups', { method: 'POST', body: JSON.stringify(parsed.data) });
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      router.replace({ pathname: '/group/[groupId]', params: { groupId: group.id, name: group.name } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre del grupo" placeholder="Pádel de los martes" autoCapitalize="sentences" value={name} onChangeText={setName} />
          <Field id="description" label="Descripción (opcional)" autoCapitalize="sentences" value={description} onChangeText={setDescription} />
          <Text fontSize={14} color="color-10">
            Vas a quedar como administrador. Después podés sumar jugadores, aunque todavía no tengan la app.
          </Text>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={submit}>
            Crear grupo
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
