-- Pegar al final de la primera migración (prisma migrate dev --create-only).
-- PlayerRating: un único rating histórico (seasonId NULL) por jugador.
CREATE UNIQUE INDEX "PlayerRating_playerId_historic_key"
  ON "PlayerRating" ("playerId") WHERE "seasonId" IS NULL;
