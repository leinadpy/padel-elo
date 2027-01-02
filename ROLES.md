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

- El dueño siempre es ADMIN. Puede pasarle el grupo a cualquier miembro, que queda como ADMIN; el dueño anterior sigue como ADMIN.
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

## 4. Endpoints

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /groups/join` `{code}` | cualquier usuario | Entra como PLAYER. Idempotente. El demo no acepta código (404). |
| `PATCH /groups/:id` `{name, description, timezone}` | ADMIN | Si cambia la zona, las temporadas conservan sus días y se recalcula. |
| `PUT /groups/:id/elo-config` `{eloConfig, applyToSeasons}` | ADMIN | ELO del histórico. Con `applyToSeasons`, también las temporadas que tenían los mismos valores. Recalcula. |
| `DELETE /groups/:id` | dueño | Borra el grupo con todo su contenido. El demo no (403). |
| `POST /groups/:id/transfer` `{userId}` | dueño | Pasa el grupo a otro miembro, que queda como ADMIN. 403 si no sos el dueño; 409 si sos vos. |
| `GET /groups/:id/members` | miembro | Miembros con su rol y su jugador. Admins primero. |
| `PATCH /groups/:id/members/:userId` `{role}` | ADMIN | Cambia el rol. 409 si es el dueño o si el grupo se quedaría sin admin. |
| `DELETE /groups/:id/members/:userId` | ADMIN | Expulsa. 409 si es el dueño o el último admin. |
| `POST /groups/:id/leave` | miembro | Salir del grupo. El dueño no puede; del demo tampoco (403). |
| `GET /groups/:id/players/:playerId/profile` | miembro | Ficha: ELO y puesto en el histórico y cada temporada, y sus últimos 30 cambios. |
| `PATCH /groups/:id/players/:playerId` `{displayName?, side?, active?}` | ADMIN, COLLABORATOR | Renombra o da de baja / reactiva. 409 si el nombre ya existe. |
| `GET /groups/:id/inactive-players` | ADMIN, COLLABORATOR | Los dados de baja, para reactivarlos. |
| `POST /groups/:id/invite-code` | ADMIN | Regenera el código; el anterior deja de servir. |
| `GET /groups/:id/claims` | miembro | Pendientes: todos para un ADMIN, el propio para el resto. |
| `POST /groups/:id/claims` `{playerId}` | miembro sin jugador | Pide "Soy yo". 409 si ya hay un pedido del usuario o sobre el jugador. |
| `DELETE /groups/:id/claims/:claimId` | quien lo pidió | Lo cancela. |
| `POST /groups/:id/claims/:claimId/approve` \| `reject` | ADMIN | Decide. Aprobar vincula y cierra lo que quedó colgado. |
| `POST /groups/:id/players/:playerId/invites` `{email?}` | ADMIN | Link `padelelo://invite/<token>`, vence a los 7 días. Revoca la invitación anterior del jugador. |
| `DELETE /groups/:id/players/:playerId/invites` | ADMIN | Revoca la invitación vigente. |
| `GET /invites/:token` | cualquier usuario | Vista previa. 410 si se usó, se revocó o venció; 403 si es para otro email. |
| `POST /invites/:token/accept` | cualquier usuario | Vincula y, si hace falta, lo suma al grupo como PLAYER. |

Al vincular un jugador, por cualquier camino: los demás pedidos sobre ese jugador pasan a `REJECTED`, los pedidos pendientes del usuario en el grupo a `CANCELLED`, y las invitaciones abiertas del jugador se revocan. Del token solo se guarda el SHA-256.

Al salir o ser expulsado, el jugador de esa persona queda en el grupo sin cuenta (con todo su historial) y sus pedidos pendientes pasan a `CANCELLED`. Si vuelve, se vincula de nuevo por invitación o con "Soy yo". Los cambios de roles y salidas se serializan por grupo con un advisory lock, así dos admins degradándose a la vez no dejan el grupo sin admin.

## 5. Canchas

Dónde se jugó cada partido (`Match.venueId`, opcional). No afecta el ELO. Las gestiona un ADMIN o un COLLABORATOR (`venue.manage`). Al cargar un partido nuevo, la app propone la cancha más usada.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /groups/:id/venues` | miembro | Las más usadas primero, con su cantidad de partidos. |
| `POST /groups/:id/venues` `{name, address?}` | ADMIN, COLLABORATOR | 409 si ya hay una con ese nombre (sin distinguir mayúsculas). |
| `PATCH /groups/:id/venues/:vid` `{name, address?}` | ADMIN, COLLABORATOR | Renombra o cambia la dirección. |
| `DELETE /groups/:id/venues/:vid` | ADMIN, COLLABORATOR | Sus partidos quedan, sin cancha. |

## 6. Notificaciones

Avisos push por el servicio de Expo (`exp.host`). Se mandan después de guardar y nunca frenan ni rompen la acción: si Expo falla, solo queda en el log. Un token que Expo da por muerto (`DeviceNotRegistered`) se borra.

| Qué pasó | A quién le llega |
|---|---|
| Partido nuevo (también de torneo) | A los jugadores del partido con cuenta, menos quien lo cargó: resultado visto desde cada uno y su delta. |
| Pedido "Soy yo" | A los ADMIN del grupo. |
| Pedido aprobado o rechazado | A quien lo pidió. |
| Sorteo de un torneo | A cada inscripto con cuenta, con su pareja. |
| Grupo transferido | Al nuevo dueño. |

| Ruta | Quién | Qué hace |
|---|---|---|
| `PUT /me/push-token` `{token}` | cualquier usuario | Registra el teléfono. Si el token era de otra cuenta (otra sesión en el mismo teléfono), pasa a esta. |
| `DELETE /me/push-token` `{token}` | cualquier usuario | La app lo llama al cerrar sesión. |

La app registra el teléfono al entrar, salvo en el demo. Necesita un proyecto de EAS (`extra.eas.projectId` en `app.json`) y una build propia: Expo Go para Android no recibe push. Sin eso, la app no pide permiso y sigue funcionando igual. `EXPO_ACCESS_TOKEN` en la API es opcional (solo si se activa la seguridad de push en EAS).

## 7. Torneos relámpago

Eliminación directa por parejas. Los arma y dirige un ADMIN o un COLLABORATOR (`tournament.manage`); cualquier miembro los ve.

1. **Inscripción** (`DRAFT`): nombre, formato (a un set o al mejor de 3), bonus de campeones y subcampeones, y al menos 4 inscriptos. Se puede editar o borrar.
2. **Sorteo** (`IN_PROGRESS`): las parejas salen `BALANCED` (el mejor con el peor según el ELO histórico), `RANDOM` o `MANUAL`. Con inscriptos impares hace falta un comodín: un jugador del grupo que no está inscripto. El cuadro se completa a la potencia de 2 siguiente; los mejores sembrados pasan directo (bye).
3. **Resultados**: cada resultado crea un partido normal (cuenta para el ELO) y arma el cruce siguiente cuando sus dos lados tienen ganador. Se puede corregir mientras la ronda siguiente no se jugó.
4. **Final** (`FINISHED`): campeones y subcampeones suman su bonus en el histórico y en la temporada vigente.

Cancelar un torneo en juego (`CANCELLED`) deja los partidos jugados y no reparte bonus.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /groups/:id/tournaments` | miembro | Del más nuevo al más viejo, con campeones si terminó. |
| `GET /groups/:id/tournaments/:tid` | miembro | Inscriptos con su ELO, parejas, cuadro y resultados. |
| `POST /groups/:id/tournaments` `{name, matchFormat, bonusChampion, bonusRunnerUp, playerIds}` | ADMIN, COLLABORATOR | Crea en inscripción. |
| `PATCH` / `DELETE /groups/:id/tournaments/:tid` | ADMIN, COLLABORATOR | Solo en inscripción (409 si no). |
| `POST /groups/:id/tournaments/:tid/draw` `{pairingMode, pairs?, wildcardPlayerId?}` | ADMIN, COLLABORATOR | Sortea y arma el cuadro. |
| `PUT /groups/:id/tournaments/:tid/slots/:slotId/result` `{sets}` | ADMIN, COLLABORATOR | Carga o corrige un cruce. 409 si la ronda siguiente ya se jugó. |
| `POST /groups/:id/tournaments/:tid/cancel` | ADMIN, COLLABORATOR | Cancela un torneo en juego. |
