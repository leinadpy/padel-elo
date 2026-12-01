import { Button, Paragraph, Spinner, YStack } from 'tamagui';
import { errorMessage } from './form';

export function Loading() {
  return (
    <YStack flex={1} items="center" justify="center" p="6">
      <Spinner size="large" />
    </YStack>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <YStack flex={1} items="center" justify="center" p="6" gap="3">
      <Paragraph text="center" color="color-10">
        {errorMessage(error)}
      </Paragraph>
      <Button onPress={onRetry}>Reintentar</Button>
    </YStack>
  );
}
