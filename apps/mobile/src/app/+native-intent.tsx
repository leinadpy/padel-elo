import { parseJoinInput } from '@padel-elo/shared';
import { setPendingInvite } from '@/lib/pending-invite';

/** expo-router lo llama con cada link entrante, antes de navegar. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const target = parseJoinInput(path);
  if (target?.kind === 'invite') setPendingInvite(target.token);
  return path;
}
