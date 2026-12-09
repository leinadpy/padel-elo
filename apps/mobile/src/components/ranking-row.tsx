import type { RankingRow as Row } from '@padel-elo/shared';
import { Text, XStack, YStack } from 'tamagui';
import { useAccent } from '@/lib/colors';

/** Una fila del ranking (maquetas 3 y 4). */
export function RankingRow({ row }: { row: Row }) {
  const c = useAccent();
  const losses = row.gamesPlayed - row.wins;
  const pct = row.gamesPlayed ? Math.round((row.wins / row.gamesPlayed) * 100) : 0;
  const delta = row.lastDelta;

  return (
    <XStack
      items="center"
      gap="3"
      py="3"
      px="2"
      borderBottomWidth={1}
      borderColor="border-color"
      rounded="lg"
      bg={row.mine ? 'color-3' : 'transparent'}
      aria-label={`${row.position}. ${row.displayName}, ${row.rating} puntos`}
    >
      <Text w={28} text="right" fontWeight="700" color="color-10" fontVariant={['tabular-nums']}>
        {row.position}
      </Text>
      <YStack flex={1} minW={0} gap="0.5">
        <XStack items="center" gap="2">
          <Text fontSize={18} fontWeight="600" numberOfLines={1} shrink={1}>
            {row.displayName}
          </Text>
          {row.mine && (
            // El borde va en un contenedor: sobre un Text, Android no lo dibuja.
            <XStack borderWidth={1} borderColor={c.badgeBorder} rounded="sm" px="1.5">
              <Text fontSize={12} color={c.badgeText}>
                Vos
              </Text>
            </XStack>
          )}
        </XStack>
        <Text fontSize={14} color="color-10">
          {row.gamesPlayed} PJ · {row.wins}G {losses}P · {pct}%
        </Text>
      </YStack>
      <YStack items="flex-end">
        <Text fontSize={20} fontWeight="800" fontVariant={['tabular-nums']}>
          {row.rating}
        </Text>
        {delta !== null && delta !== 0 && (
          <Text fontSize={14} fontWeight="600" color={delta > 0 ? c.up : c.down} fontVariant={['tabular-nums']}>
            {delta > 0 ? `▲ ${delta}` : `▼ ${-delta}`}
          </Text>
        )}
      </YStack>
    </XStack>
  );
}
