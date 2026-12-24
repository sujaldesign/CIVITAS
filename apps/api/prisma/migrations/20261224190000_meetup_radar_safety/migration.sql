CREATE TABLE "Meetup" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(100) NOT NULL,
  "destinationName" VARCHAR(160) NOT NULL,
  "destinationLat" DOUBLE PRECISION NOT NULL,
  "destinationLng" DOUBLE PRECISION NOT NULL,
  "inviteCode" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Meetup_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MeetupParticipant" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "status" TEXT NOT NULL DEFAULT 'joined',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MeetupParticipant_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LiveLocationShare" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "accuracy" DOUBLE PRECISION,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LiveLocationShare_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SafetyCheckIn" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'safe',
  "note" VARCHAR(240),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SafetyCheckIn_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SafetyAlert" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'sos',
  "message" VARCHAR(240),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "SafetyAlert_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Meetup_inviteCode_key" ON "Meetup"("inviteCode");
CREATE INDEX "Meetup_createdById_expiresAt_idx" ON "Meetup"("createdById","expiresAt");
CREATE INDEX "Meetup_expiresAt_idx" ON "Meetup"("expiresAt");
CREATE UNIQUE INDEX "MeetupParticipant_meetupId_userId_key" ON "MeetupParticipant"("meetupId","userId");
CREATE INDEX "MeetupParticipant_userId_joinedAt_idx" ON "MeetupParticipant"("userId","joinedAt");
CREATE UNIQUE INDEX "LiveLocationShare_meetupId_userId_key" ON "LiveLocationShare"("meetupId","userId");
CREATE INDEX "LiveLocationShare_meetupId_expiresAt_idx" ON "LiveLocationShare"("meetupId","expiresAt");
CREATE INDEX "SafetyCheckIn_meetupId_createdAt_idx" ON "SafetyCheckIn"("meetupId","createdAt");
CREATE INDEX "SafetyAlert_meetupId_createdAt_idx" ON "SafetyAlert"("meetupId","createdAt");
ALTER TABLE "Meetup" ADD CONSTRAINT "Meetup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetupParticipant" ADD CONSTRAINT "MeetupParticipant_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetupParticipant" ADD CONSTRAINT "MeetupParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveLocationShare" ADD CONSTRAINT "LiveLocationShare_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveLocationShare" ADD CONSTRAINT "LiveLocationShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyCheckIn" ADD CONSTRAINT "SafetyCheckIn_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyCheckIn" ADD CONSTRAINT "SafetyCheckIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyAlert" ADD CONSTRAINT "SafetyAlert_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyAlert" ADD CONSTRAINT "SafetyAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
