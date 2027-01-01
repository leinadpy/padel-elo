import { LoginInput } from '@padel-elo/shared';
import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Separator, Spinner, Text, XStack, YStack } from 'tamagui';
import { PrimaryButton } from '@/components/buttons';
import { ErrorText, Field, errorMessage } from '@/components/form';
import { useAuth } from '@/lib/auth';
import { useAccent } from '@/lib/colors';
import { usePendingInvite } from '@/lib/pending-invite';

/** Pantalla 1 de la maqueta: login + "Ver demo". */
export default function LoginScreen() {
  const { login, enterDemo } = useAuth();
  const c = useAccent();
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

  const invited = !!usePendingInvite();

  return (
    <YStack flex={1} bg="background">
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {/* Arriba y no centrado: en pantallas altas el centro deja los campos muy abajo. */}
          <YStack px="6" pt="12" pb="8" gap="8" maxW={480} w="100%" self="center">
            <YStack gap="2">
              {/* Text y no H1/Paragraph: en Tamagui 3 + config v6 esos calculan un alto de línea enorme. */}
              <Text role="heading" fontSize={36} fontWeight="800">
                Padel ELO
              </Text>
              <Text fontSize={16} color="color-10">
                El ranking de tu grupo de pádel, partido a partido.
              </Text>
            </YStack>

            {invited && (
              <YStack p="4" rounded="xl" bg={c.bannerBg} gap="1">
                <Text fontSize={16} fontWeight="700" color={c.bannerTitle}>
                  Tenés una invitación
                </Text>
                <Text fontSize={15} color={c.bannerText}>
                  Entrá o creá tu cuenta y te llevamos a aceptarla.
                </Text>
              </YStack>
            )}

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
              <PrimaryButton
                h={48}
                fontSize={17}
                fontWeight="600"
                disabled={busy !== null}
                icon={busy === 'login' ? <Spinner color="white" /> : undefined}
                onPress={() => run('login')}
              >
                Entrar
              </PrimaryButton>
              <XStack justify="center" gap="1.5">
                <Text color="color-10">¿No tenés cuenta?</Text>
                <Link href="/register">
                  <Text fontWeight="700" color="color">
                    Creala
                  </Text>
                </Link>
              </XStack>
            </YStack>

            <XStack items="center" gap="3" aria-hidden>
              <Separator />
              <Text color="color-10">o</Text>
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
              <Text text="center" fontSize={14} color="color-10">
                Un grupo de ejemplo con partidos, temporadas y torneos. Solo lectura, sin cuenta.
              </Text>
            </YStack>
          </YStack>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
}
