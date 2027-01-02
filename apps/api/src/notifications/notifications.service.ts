import { Injectable, Logger } from '@nestjs/common';
import type { PushData } from '@padel-elo/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PushSender } from './push.sender';

export interface Notice {
  userId: string;
  title: string;
  body: string;
  data: PushData;
}

/**
 * Avisos push a los usuarios. Nunca frena ni rompe la acción que los origina:
 * se mandan después de que la transacción terminó y los errores solo se loguean.
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: PushSender,
  ) {}

  /** Guarda el token del dispositivo. Si estaba a nombre de otra cuenta (otra sesión en el mismo teléfono), pasa a esta. */
  async register(userId: string, token: string) {
    await this.prisma.pushToken.upsert({ where: { token }, create: { userId, token }, update: { userId } });
  }

  async unregister(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { userId, token } });
  }

  /** Arma y manda los avisos en segundo plano: quien llama no espera ni se entera si fallan. */
  send(build: () => Promise<Notice[]>): void {
    const p = build()
      .then((notices) => this.deliver(notices))
      .catch((e: Error) => this.log.warn(`Avisos fallidos: ${e.message}`))
      .finally(() => this.inFlight.delete(p));
    this.inFlight.add(p);
  }

  /** Para los tests: espera a que salgan los avisos pendientes. */
  async flush() {
    await Promise.all([...this.inFlight]);
  }

  // ---------- Avisos del dominio ----------

  /** Partido nuevo: a los 4 jugadores con cuenta, menos quien lo cargó. */
  matchLoaded(groupId: string, matchId: string, byUserId: string) {
    this.send(async () => {
      const match = await this.prisma.match.findUnique({
        where: { id: matchId },
        include: {
          group: { select: { name: true } },
          participants: { include: { player: { select: { displayName: true, userId: true } } } },
          ratingChanges: { where: { seasonId: null, kind: 'MATCH' }, select: { playerId: true, delta: true } },
        },
      });
      if (!match) return [];
      const sets = match.sets as { a: number; b: number }[];
      return match.participants
        .filter((p) => p.player.userId && p.player.userId !== byUserId)
        .map((me) => {
          const mine = me.team === 'A';
          const partner = match.participants.find((p) => p.team === me.team && p.playerId !== me.playerId)?.player.displayName;
          const rivals = match.participants.filter((p) => p.team !== me.team).map((p) => p.player.displayName);
          const score = sets.map((s) => (mine ? `${s.a}-${s.b}` : `${s.b}-${s.a}`)).join(' ');
          const delta = match.ratingChanges.find((c) => c.playerId === me.playerId)?.delta;
          const points = delta === undefined ? '' : ` · ${delta >= 0 ? '+' : ''}${Math.round(delta)}`;
          return {
            userId: me.player.userId!,
            title: match.group.name,
            body: `${match.winner === me.team ? 'Ganaste' : 'Perdiste'} ${score} con ${partner} contra ${rivals.join(' y ')}${points}`,
            data: { kind: 'match', groupId, matchId },
          };
        });
    });
  }

  /** Alguien pidió "Soy yo": a los admins. */
  claimRequested(groupId: string, claimId: string) {
    this.send(async () => {
      const claim = await this.prisma.playerClaim.findUnique({
        where: { id: claimId },
        include: { user: { select: { name: true } }, player: { select: { displayName: true } }, group: { select: { name: true } } },
      });
      if (!claim) return [];
      const admins = await this.prisma.groupMember.findMany({ where: { groupId, role: 'ADMIN' }, select: { userId: true } });
      return admins.map((a) => ({
        userId: a.userId,
        title: claim.group.name,
        body: `${claim.user.name} dice ser ${claim.player.displayName}. Aprobalo o rechazalo.`,
        data: { kind: 'claim', groupId },
      }));
    });
  }

  /** Un admin decidió un pedido: a quien lo pidió. */
  claimDecided(groupId: string, claimId: string) {
    this.send(async () => {
      const claim = await this.prisma.playerClaim.findUnique({
        where: { id: claimId },
        include: { player: { select: { displayName: true } }, group: { select: { name: true } } },
      });
      if (!claim || (claim.status !== 'APPROVED' && claim.status !== 'REJECTED')) return [];
      return [
        {
          userId: claim.userId,
          title: claim.group.name,
          body:
            claim.status === 'APPROVED'
              ? `Ya sos ${claim.player.displayName}: su ELO y su historial son tuyos.`
              : `Un admin rechazó tu pedido de ser ${claim.player.displayName}.`,
          data: { kind: 'group', groupId },
        },
      ];
    });
  }

  /** Sorteo hecho: a cada inscripto con cuenta, con su pareja. */
  tournamentDrawn(groupId: string, tournamentId: string, byUserId: string) {
    this.send(async () => {
      const t = await this.prisma.tournament.findUnique({
        where: { id: tournamentId },
        include: {
          pairs: {
            include: {
              player1: { select: { displayName: true, userId: true } },
              player2: { select: { displayName: true, userId: true } },
            },
          },
        },
      });
      if (!t) return [];
      return t.pairs.flatMap((pair) =>
        [
          [pair.player1, pair.player2],
          [pair.player2, pair.player1],
        ]
          .filter(([me]) => me.userId && me.userId !== byUserId)
          .map(([me, partner]) => ({
            userId: me.userId!,
            title: t.name,
            body: `Arrancó el torneo. Jugás con ${partner.displayName}.`,
            data: { kind: 'tournament', groupId, tournamentId },
          })),
      );
    });
  }

  private async deliver(notices: Notice[]) {
    if (!notices.length) return;
    const tokens = await this.prisma.pushToken.findMany({
      where: { userId: { in: [...new Set(notices.map((n) => n.userId))] } },
      select: { userId: true, token: true },
    });
    const messages = notices.flatMap((n) =>
      tokens.filter((t) => t.userId === n.userId).map((t) => ({ to: t.token, title: n.title, body: n.body, data: n.data })),
    );
    if (!messages.length) return;
    const results = await this.sender.send(messages);
    const invalid = messages.filter((_, i) => results[i] === 'invalid').map((m) => m.to);
    if (invalid.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: invalid } } });
  }
}
