CREATE TABLE "Meetup" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" VARCHAR(100) NOT NULL,
  "destinationName" VARCHAR(180) NOT NULL,
  "destinationLat" DOUBLE PRECISION NOT NULL,
  "destinationLng" DOUBLE PRECISION NOT NULL,
  "creatorId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Meetup_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MeetupParticipant" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'joined',
  "sharing" BOOLEAN NOT NULL DEFAULT false,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "accuracy" DOUBLE PRECISION,
  "locationUpdatedAt" TIMESTAMP(3),
  "arrivedAt" TIMESTAMP(3),
  "etaAt" TIMESTAMP(3),
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MeetupParticipant_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SafetyAlert" (
  "id" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "message" VARCHAR(500),
  "status" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "SafetyAlert_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TrustedTripLink" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "meetupId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrustedTripLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Meetup_code_key" ON "Meetup"("code");
CREATE INDEX "Meetup_expiresAt_idx" ON "Meetup"("expiresAt");
CREATE INDEX "Meetup_creatorId_createdAt_idx" ON "Meetup"("creatorId","createdAt");
CREATE UNIQUE INDEX "MeetupParticipant_meetupId_userId_key" ON "MeetupParticipant"("meetupId","userId");
CREATE INDEX "MeetupParticipant_meetupId_sharing_idx" ON "MeetupParticipant"("meetupId","sharing");
CREATE INDEX "MeetupParticipant_userId_joinedAt_idx" ON "MeetupParticipant"("userId","joinedAt");
CREATE INDEX "SafetyAlert_meetupId_status_createdAt_idx" ON "SafetyAlert"("meetupId","status","createdAt");
CREATE UNIQUE INDEX "TrustedTripLink_tokenHash_key" ON "TrustedTripLink"("tokenHash");
CREATE INDEX "TrustedTripLink_meetupId_userId_expiresAt_idx" ON "TrustedTripLink"("meetupId","userId","expiresAt");
ALTER TABLE "Meetup" ADD CONSTRAINT "Meetup_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetupParticipant" ADD CONSTRAINT "MeetupParticipant_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetupParticipant" ADD CONSTRAINT "MeetupParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyAlert" ADD CONSTRAINT "SafetyAlert_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SafetyAlert" ADD CONSTRAINT "SafetyAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrustedTripLink" ADD CONSTRAINT "TrustedTripLink_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "Meetup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrustedTripLink" ADD CONSTRAINT "TrustedTripLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
