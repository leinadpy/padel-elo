import { z } from 'zod';
import { GroupRole } from './enums';

/** Lo que alguien pega en "Unirme a un grupo": el código del grupo o el link de una invitación. */
export type JoinTarget = { kind: 'code'; code: string } | { kind: 'invite'; token: string } | null;

export const INVITE_CODE_LENGTH = 8;
export const INVITE_LINK_PREFIX = 'padelelo://invite/';

export function parseJoinInput(raw: string): JoinTarget {
  const text = raw.trim();
  const link = text.match(/invite\/([A-Za-z0-9_-]{20,})/);
  if (link) return { kind: 'invite', token: link[1] };
  if (/^[A-Za-z0-9_-]{20,}$/.test(text)) return { kind: 'invite', token: text };
  const code = text.replace(/[\s-]/g, '').toUpperCase();
  if (code.length === INVITE_CODE_LENGTH && /^[A-Z0-9]+$/.test(code)) return { kind: 'code', code };
  return null;
}

export const JoinGroupInput = z.object({
  code: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, '').toUpperCase())
    .pipe(z.string().length(INVITE_CODE_LENGTH, 'El código tiene 8 caracteres')),
});
export type JoinGroupInput = z.infer<typeof JoinGroupInput>;

export const CreateInviteInput = z.object({
  /** Si está, solo la cuenta con ese email puede aceptarla. */
  email: z.email('Email inválido').trim().toLowerCase().optional(),
});
export type CreateInviteInput = z.infer<typeof CreateInviteInput>;

export const ClaimInput = z.object({ playerId: z.string().min(1) });
export type ClaimInput = z.infer<typeof ClaimInput>;

export interface ClaimSummary {
  id: string;
  playerId: string;
  playerName: string;
  userName: string;
  createdAt: string;
  /** Es el pedido del usuario que consulta. */
  mine: boolean;
}

export interface InviteCreated {
  token: string;
  link: string;
  expiresAt: string;
  playerName: string;
}

export interface InvitePreview {
  groupId: string;
  groupName: string;
  playerName: string;
  expiresAt: string;
  /** El usuario ya es miembro del grupo. */
  alreadyMember: boolean;
}

export const UpdateMemberInput = z.object({ role: GroupRole });
export type UpdateMemberInput = z.infer<typeof UpdateMemberInput>;

export interface MemberSummary {
  userId: string;
  name: string;
  role: GroupRole;
  joinedAt: string;
  /** Jugador vinculado en este grupo, si tiene. */
  playerId: string | null;
  playerName: string | null;
  /** Dueño del grupo: siempre ADMIN, no se degrada ni se expulsa. */
  isOwner: boolean;
  isMe: boolean;
}

/** Solo el dueño: pasa el grupo a otro miembro, que queda como ADMIN. */
export const TransferOwnershipInput = z.object({ userId: z.string().min(1) });
export type TransferOwnershipInput = z.infer<typeof TransferOwnershipInput>;
