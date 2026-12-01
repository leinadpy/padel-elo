-- DropForeignKey
ALTER TABLE "Group" DROP CONSTRAINT "Group_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "MatchParticipant" DROP CONSTRAINT "MatchParticipant_playerId_fkey";

-- DropForeignKey
ALTER TABLE "PlayerInvite" DROP CONSTRAINT "PlayerInvite_createdById_fkey";

-- DropForeignKey
ALTER TABLE "TournamentEntry" DROP CONSTRAINT "TournamentEntry_playerId_fkey";

-- DropForeignKey
ALTER TABLE "TournamentPair" DROP CONSTRAINT "TournamentPair_player1Id_fkey";

-- DropForeignKey
ALTER TABLE "TournamentPair" DROP CONSTRAINT "TournamentPair_player2Id_fkey";

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerInvite" ADD CONSTRAINT "PlayerInvite_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchParticipant" ADD CONSTRAINT "MatchParticipant_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentEntry" ADD CONSTRAINT "TournamentEntry_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentPair" ADD CONSTRAINT "TournamentPair_player1Id_fkey" FOREIGN KEY ("player1Id") REFERENCES "Player"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentPair" ADD CONSTRAINT "TournamentPair_player2Id_fkey" FOREIGN KEY ("player2Id") REFERENCES "Player"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
