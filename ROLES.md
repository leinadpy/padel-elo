# Roles y permisos

> Fuente de verdad en código: `packages/shared/src/permissions.ts`.

## 1. Roles por grupo

Un usuario puede estar en varios grupos, con un rol distinto en cada uno (`GroupMember.role`).

| Acción | ADMIN | COLLABORATOR | PLAYER |
|---|:-:|:-:|:-:|
| Ver ranking, partidos e historial | ✅ | ✅ | ✅ |
| Cargar, editar y borrar partidos | ✅ | ✅ | ❌ |
| Crear y editar jugadores sin cuenta | ✅ | ✅ | ❌ |
| Armar y dirigir torneos | ✅ | ✅ | ❌ |
| Gestionar canchas | ✅ | ✅ | ❌ |
| Crear temporadas y editar su ELO | ✅ | ❌ | ❌ |
| Editar el ELO del grupo (histórico) | ✅ | ❌ | ❌ |
| Nombre, zona horaria y código de invitación | ✅ | ❌ | ❌ |
| Roles y expulsión de miembros | ✅ | ❌ | ❌ |
| Invitar a alguien a ocupar un jugador | ✅ | ❌ | ❌ |
| Aprobar o rechazar reclamos de jugadores | ✅ | ❌ | ❌ |
| Borrar el grupo o transferirlo | solo el dueño (`Group.ownerId`) | | |

- El dueño siempre es ADMIN.
- El grupo nunca se queda sin ADMIN: degradar o expulsar al último responde 409.
- El grupo demo (`isDemo`) es de solo lectura para todos.

## 2. Jugadores sin cuenta

Un `Player` puede existir sin `userId`: lo crea un ADMIN o un COLLABORATOR y suma ELO como cualquiera. Los jugadores no se borran; se desactivan (`active = false`) para no romper el historial.

## 3. Vincular un jugador con una cuenta

Un usuario tiene a lo sumo un jugador por grupo (`@@unique([groupId, userId])`). Hay dos caminos.

### a) Invitación del admin (`PlayerInvite`)

1. El ADMIN genera un link para un jugador sin cuenta. Opcionalmente lo ata a un email.
2. La persona lo abre, inicia sesión o crea su cuenta, y acepta.
3. Queda vinculada al jugador **sin aprobación extra**. Si no era miembro del grupo, entra como PLAYER.

La invitación vence (`expiresAt`), se puede revocar, y deja de valer si el jugador ya fue vinculado por otro camino.

### b) Reclamo del usuario (`PlayerClaim`)

1. El usuario entra al grupo con el código de invitación general y queda como PLAYER.
2. Elige un jugador sin cuenta y pide "Soy yo". El reclamo queda `PENDING`.
3. Un ADMIN lo aprueba o lo rechaza. Al aprobarlo se setea `Player.userId`, y los demás reclamos pendientes sobre ese jugador pasan a `REJECTED`.

Hay a lo sumo un reclamo pendiente por jugador y uno por usuario en cada grupo (índices parciales). El usuario puede cancelar el suyo.

Al vincularse, la persona hereda todo el historial y el ELO del jugador: los partidos ya apuntan al `Player`, no al `User`.
