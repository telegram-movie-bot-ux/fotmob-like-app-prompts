-- AlterTable
ALTER TABLE "User" ADD COLUMN     "chatMutedUntil" TIMESTAMP(3),
ADD COLUMN     "proUntil" TIMESTAMP(3),
ADD COLUMN     "recapToken" TEXT;

-- CreateTable
CREATE TABLE "Insight" (
    "id" TEXT NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "factsKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Insight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "reports" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatReport" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatReport_pkey" PRIMARY KEY ("messageId","userId")
);

-- CreateTable
CREATE TABLE "FanRating" (
    "userId" TEXT NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FanRating_pkey" PRIMARY KEY ("userId","fixtureId","playerId")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "userId" TEXT NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "home" INTEGER NOT NULL,
    "away" INTEGER NOT NULL,
    "points" INTEGER,
    "exact" BOOLEAN,
    "outcome" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("userId","fixtureId")
);

-- CreateTable
CREATE TABLE "PredictionLeague" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PredictionLeague_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PredictionLeagueMember" (
    "leagueId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PredictionLeagueMember_pkey" PRIMARY KEY ("leagueId","userId")
);

-- CreateTable
CREATE TABLE "FantasyEntry" (
    "userId" TEXT NOT NULL,
    "gameweek" TEXT NOT NULL,
    "playerIds" JSONB NOT NULL,
    "captainId" TEXT NOT NULL,
    "prices" JSONB NOT NULL,
    "points" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FantasyEntry_pkey" PRIMARY KEY ("userId","gameweek")
);

-- CreateTable
CREATE TABLE "Watched" (
    "userId" TEXT NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Watched_pkey" PRIMARY KEY ("userId","fixtureId")
);

-- CreateTable
CREATE TABLE "LiveActivityToken" (
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fixtureId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "LiveActivityToken_pkey" PRIMARY KEY ("token")
);

-- CreateIndex
CREATE INDEX "Insight_fixtureId_kind_lang_createdAt_idx" ON "Insight"("fixtureId", "kind", "lang", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Insight_fixtureId_kind_lang_factsKey_key" ON "Insight"("fixtureId", "kind", "lang", "factsKey");

-- CreateIndex
CREATE INDEX "ChatMessage_fixtureId_createdAt_idx" ON "ChatMessage"("fixtureId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_userId_createdAt_idx" ON "ChatMessage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FanRating_fixtureId_playerId_idx" ON "FanRating"("fixtureId", "playerId");

-- CreateIndex
CREATE INDEX "Prediction_fixtureId_idx" ON "Prediction"("fixtureId");

-- CreateIndex
CREATE UNIQUE INDEX "PredictionLeague_code_key" ON "PredictionLeague"("code");

-- CreateIndex
CREATE INDEX "PredictionLeagueMember_userId_idx" ON "PredictionLeagueMember"("userId");

-- CreateIndex
CREATE INDEX "FantasyEntry_gameweek_idx" ON "FantasyEntry"("gameweek");

-- CreateIndex
CREATE INDEX "LiveActivityToken_fixtureId_kind_idx" ON "LiveActivityToken"("fixtureId", "kind");

-- CreateIndex
CREATE INDEX "LiveActivityToken_userId_kind_idx" ON "LiveActivityToken"("userId", "kind");

-- CreateIndex
-- Give existing users a token before the column becomes required.
UPDATE "User" SET "recapToken" = replace(gen_random_uuid()::text, '-', '') WHERE "recapToken" IS NULL;
ALTER TABLE "User" ALTER COLUMN "recapToken" SET NOT NULL;

CREATE UNIQUE INDEX "User_recapToken_key" ON "User"("recapToken");

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatReport" ADD CONSTRAINT "ChatReport_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FanRating" ADD CONSTRAINT "FanRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PredictionLeagueMember" ADD CONSTRAINT "PredictionLeagueMember_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "PredictionLeague"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FantasyEntry" ADD CONSTRAINT "FantasyEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Watched" ADD CONSTRAINT "Watched_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveActivityToken" ADD CONSTRAINT "LiveActivityToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

