import { RegisterInput } from '@padel-elo/shared';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Spinner, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { useAuth } from '@/lib/auth';

export default function RegisterScreen() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const parsed = RegisterInput.safeParse({ name, email, password });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      await register(parsed.data);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
        <YStack p="6" gap="4" maxW={480} w="100%" self="center">
          <Field id="name" label="Nombre" autoCapitalize="words" autoComplete="name" value={name} onChangeText={setName} />
          <Field id="email" label="Email" placeholder="tu@email.com" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} />
          <Field id="password" label="Contraseña (mínimo 8 caracteres)" secureTextEntry autoComplete="new-password" value={password} onChangeText={setPassword} onSubmitEditing={submit} />
          <ErrorText>{error}</ErrorText>
          <PrimaryButton h={48} fontSize={17} fontWeight="600" disabled={busy} icon={busy ? <Spinner color="white" /> : undefined} onPress={submit}>
            Crear cuenta
          </PrimaryButton>
        </YStack>
      </ScrollView>
    </YStack>
  );
}
