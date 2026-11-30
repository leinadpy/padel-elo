import { describe, expect, it } from 'vitest';
import { can } from './permissions';

describe('permisos', () => {
  it('solo admins y colaboradores cargan partidos', () => {
    expect(can('ADMIN', 'match.write')).toBe(true);
    expect(can('COLLABORATOR', 'match.write')).toBe(true);
    expect(can('PLAYER', 'match.write')).toBe(false);
  });
  it('solo el admin maneja temporadas, ELO, invitaciones y reclamos', () => {
    for (const p of ['season.manage', 'group.eloConfig', 'player.invite', 'player.claim.decide'] as const) {
      expect(can('ADMIN', p)).toBe(true);
      expect(can('COLLABORATOR', p)).toBe(false);
      expect(can('PLAYER', p)).toBe(false);
    }
  });
  it('un no miembro no puede nada', () => expect(can(null, 'group.view')).toBe(false));
});
