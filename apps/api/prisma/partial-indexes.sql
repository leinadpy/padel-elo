-- Pegar al final de la primera migración (prisma migrate dev --create-only). Ver ROLES.md §3.
-- PlayerRating: un único rating histórico (seasonId NULL) por jugador.
CREATE UNIQUE INDEX "PlayerRating_playerId_historic_key"
  ON "PlayerRating" ("playerId") WHERE "seasonId" IS NULL;

-- PlayerClaim: a lo sumo un reclamo pendiente por jugador y uno por usuario en cada grupo.
CREATE UNIQUE INDEX "PlayerClaim_player_pending_key"
  ON "PlayerClaim" ("playerId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "PlayerClaim_group_user_pending_key"
  ON "PlayerClaim" ("groupId", "userId") WHERE "status" = 'PENDING';
