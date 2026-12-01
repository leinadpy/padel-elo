import type { Prisma } from '../generated/prisma/client';

/**
 * Borra un grupo con todo su contenido.
 *
 * Las FK hacia Player (participantes, inscripciones, parejas) no tienen cascada a propósito:
 * un jugador nunca se borra suelto (se desactiva) y la base lo impide. Por eso el grupo no
 * puede borrarse con un solo DELETE: primero se va lo que apunta a jugadores, después el resto.
 */
export async function deleteGroup(tx: Prisma.TransactionClient, groupId: string): Promise<void> {
  await tx.tournament.deleteMany({ where: { groupId } }); // arrastra slots, parejas, inscripciones y sus partidos
  await tx.match.deleteMany({ where: { groupId } }); // arrastra participantes y cambios de rating
  await tx.group.delete({ where: { id: groupId } }); // arrastra jugadores, temporadas, canchas, miembros…
}
