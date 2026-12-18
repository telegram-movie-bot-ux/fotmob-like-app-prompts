-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "searchName" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "coachName" TEXT,
ADD COLUMN     "founded" INTEGER,
ADD COLUMN     "searchName" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "SquadMember" (
    "teamId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "number" INTEGER,
    "position" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SquadMember_pkey" PRIMARY KEY ("teamId","playerId")
);

-- CreateTable
CREATE TABLE "PlayerSeasonStat" (
    "playerId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "seasonYear" INTEGER NOT NULL,
    "position" TEXT,
    "appearances" INTEGER NOT NULL DEFAULT 0,
    "starts" INTEGER NOT NULL DEFAULT 0,
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "goals" INTEGER NOT NULL DEFAULT 0,
    "assists" INTEGER NOT NULL DEFAULT 0,
    "rating" DOUBLE PRECISION,
    "shots" INTEGER NOT NULL DEFAULT 0,
    "shotsOnTarget" INTEGER NOT NULL DEFAULT 0,
    "keyPasses" INTEGER NOT NULL DEFAULT 0,
    "passes" INTEGER NOT NULL DEFAULT 0,
    "passAccuracy" DOUBLE PRECISION,
    "tackles" INTEGER NOT NULL DEFAULT 0,
    "interceptions" INTEGER NOT NULL DEFAULT 0,
    "duels" INTEGER NOT NULL DEFAULT 0,
    "duelsWon" INTEGER NOT NULL DEFAULT 0,
    "dribbles" INTEGER NOT NULL DEFAULT 0,
    "dribblesWon" INTEGER NOT NULL DEFAULT 0,
    "yellow" INTEGER NOT NULL DEFAULT 0,
    "red" INTEGER NOT NULL DEFAULT 0,
    "saves" INTEGER NOT NULL DEFAULT 0,
    "conceded" INTEGER NOT NULL DEFAULT 0,
    "cleanSheets" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerSeasonStat_pkey" PRIMARY KEY ("playerId","teamId","competitionId","seasonYear")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "fromTeamId" TEXT,
    "toTeamId" TEXT,
    "type" TEXT,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Injury" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "date" TIMESTAMP(3),
    "type" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "Injury_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerTrophy" (
    "playerId" TEXT NOT NULL,
    "league" TEXT NOT NULL,
    "country" TEXT,
    "season" TEXT NOT NULL,
    "place" TEXT NOT NULL,

    CONSTRAINT "PlayerTrophy_pkey" PRIMARY KEY ("playerId","league","season","place")
);

-- CreateIndex
CREATE INDEX "SquadMember_playerId_idx" ON "SquadMember"("playerId");

-- CreateIndex
CREATE INDEX "PlayerSeasonStat_competitionId_seasonYear_idx" ON "PlayerSeasonStat"("competitionId", "seasonYear");

-- CreateIndex
CREATE INDEX "Transfer_playerId_idx" ON "Transfer"("playerId");

-- CreateIndex
CREATE INDEX "Transfer_fromTeamId_idx" ON "Transfer"("fromTeamId");

-- CreateIndex
CREATE INDEX "Transfer_toTeamId_idx" ON "Transfer"("toTeamId");

-- CreateIndex
CREATE INDEX "Injury_teamId_idx" ON "Injury"("teamId");

-- CreateIndex
CREATE INDEX "Injury_playerId_idx" ON "Injury"("playerId");

-- Fuzzy search: trigram indexes on normalized names
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Team_searchName_trgm" ON "Team" USING gin ("searchName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Player_searchName_trgm" ON "Player" USING gin ("searchName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Competition_name_trgm" ON "Competition" USING gin (lower("name") gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Team_coachName_trgm" ON "Team" USING gin (lower("coachName") gin_trgm_ops);
-- Lineup lookups by player (match-by-match ratings)
CREATE INDEX IF NOT EXISTS "Lineup_players_gin" ON "Lineup" USING gin ("players" jsonb_path_ops);
