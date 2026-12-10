import { parseJoinInput, type GroupSummary } from '@padel-elo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { api } from '@/lib/api';

/** Entrar a un grupo con su código, o abrir una invitación pegando el link. */
export default function JoinScreen() {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const target = parseJoinInput(text);
    if (!target) return setError('Eso no parece un código de 8 caracteres ni un link de invitación.');
    if (target.kind === 'invite') {
      router.replace({ pathname: '/invite/[token]', params: { token: target.token } });
      return;
    }
    setBusy(true);
    try {
      const group = await api<GroupSummary>('/groups/join', { method: 'POST', body: JSON.stringify({ code: target.code }) });
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      router.replace({ pathname: '/group/[groupId]', params: { groupId: group.id, name: group.name, tab: 'players' } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field
            id="code"
            label="Código del grupo o link de invitación"
            placeholder="ABCD2345"
            autoCapitalize="characters"
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            returnKeyType="go"
          />
          <Text fontSize={14} color="color-10">
            El código te lo pasa cualquier admin del grupo. Si ya jugabas con ellos, después tocá «Soy yo» en tu nombre para quedarte con tu
            ELO.
          </Text>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={submit}>
            Unirme
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
