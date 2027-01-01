import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable } from 'react-native';
import { Label, Text, XStack, YStack } from 'tamagui';
import { dateToDay, dayToDate, formatCalendarDay } from '@/lib/format';

/** Elegir un día de calendario (YYYY-MM-DD) con el selector nativo. */
export function DateField({
  label,
  value,
  onChange,
  disabled,
  maximumDate,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  disabled?: boolean;
  maximumDate?: Date;
}) {
  if (Platform.OS === 'ios') {
    return (
      <XStack items="center" justify="space-between" minH={44}>
        <Label fontSize={14} fontWeight="500">
          {label}
        </Label>
        <DateTimePicker
          value={dayToDate(value)}
          mode="date"
          display="compact"
          locale="es-AR"
          maximumDate={maximumDate}
          disabled={disabled}
          onChange={(_, d) => d && onChange(dateToDay(d))}
        />
      </XStack>
    );
  }
  const open = () =>
    DateTimePickerAndroid.open({
      value: dayToDate(value),
      mode: 'date',
      maximumDate,
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange(dateToDay(d));
      },
    });
  return (
    <YStack gap="1">
      <Label fontSize={14} fontWeight="500">
        {label}
      </Label>
      <Pressable role="button" aria-label={`${label}: ${formatCalendarDay(value)}. Tocá para cambiarla.`} onPress={open} disabled={disabled}>
        <XStack h={44} px="3" items="center" rounded="md" borderWidth={1} borderColor="border-color" bg="background">
          <Text fontSize={16}>{formatCalendarDay(value)}</Text>
        </XStack>
      </Pressable>
    </YStack>
  );
}
