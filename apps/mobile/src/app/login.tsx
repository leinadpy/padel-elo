import { LoginInput } from '@padel-elo/shared';
import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, H1, Paragraph, Separator, Spinner, Text, XStack, YStack } from 'tamagui';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { useAuth } from '@/lib/auth';

/** Pantalla 1 de la maqueta: login + "Ver demo". */
export default function LoginScreen() {
  const { login, enterDemo } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'login' | 'demo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: 'login' | 'demo') {
    setError(null);
    if (kind === 'login') {
      const parsed = LoginInput.safeParse({ email, password });
      if (!parsed.success) return setError(parsed.error.issues[0].message);
    }
    setBusy(kind);
    try {
      await (kind === 'login' ? login({ email, password }) : enterDemo());
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  return (
    <YStack flex={1} bg="background">
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {/* Arriba y no centrado: en pantallas altas el centro deja los campos muy abajo. */}
          <YStack px="6" pt="12" pb="8" gap="8" maxW={480} w="100%" self="center">
            <YStack gap="2">
              <H1 fontSize={36} lineHeight={40} fontWeight="800">
                Padel ELO
              </H1>
              <Paragraph fontSize={16} lineHeight={24} color="color-10">
                El ranking de tu grupo de pádel, partido a partido.
              </Paragraph>
            </YStack>

            <YStack gap="4">
              <Field
                id="email"
                label="Email"
                placeholder="tu@email.com"
                keyboardType="email-address"
                autoComplete="email"
                value={email}
                onChangeText={setEmail}
              />
              <Field
                id="password"
                label="Contraseña"
                secureTextEntry
                autoComplete="password"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => run('login')}
              />
              <ErrorText>{error}</ErrorText>
              <Button
                theme="brand"
                h={48}
                fontSize={17}
                fontWeight="600"
                disabled={busy !== null}
                icon={busy === 'login' ? <Spinner /> : undefined}
                onPress={() => run('login')}
              >
                Entrar
              </Button>
              <XStack justify="center" gap="1.5">
                <Paragraph color="color-10">¿No tenés cuenta?</Paragraph>
                <Link href="/register">
                  <Text fontWeight="700" color="color">
                    Creala
                  </Text>
                </Link>
              </XStack>
            </YStack>

            <XStack items="center" gap="3" aria-hidden>
              <Separator />
              <Paragraph color="color-10">o</Paragraph>
              <Separator />
            </XStack>

            <YStack gap="2">
              <Button
                h={48}
                fontSize={17}
                variant="outlined"
                fontWeight="600"
                disabled={busy !== null}
                icon={busy === 'demo' ? <Spinner /> : undefined}
                onPress={() => run('demo')}
              >
                Ver demo
              </Button>
              <Paragraph text="center" fontSize={14} lineHeight={20} color="color-10">
                Un grupo de ejemplo con partidos, temporadas y torneos. Solo lectura, sin cuenta.
              </Paragraph>
            </YStack>
          </YStack>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
}
