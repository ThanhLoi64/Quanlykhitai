DROP INDEX "CollectiveRegistration_detailId_key";

ALTER TABLE "CollectiveRegistration"
ADD COLUMN "ownerId" INTEGER;

CREATE INDEX "CollectiveRegistration_ownerId_idx" ON "CollectiveRegistration"("ownerId");
CREATE INDEX "CollectiveRegistration_detailId_idx" ON "CollectiveRegistration"("detailId");

ALTER TABLE "CollectiveRegistration"
ADD CONSTRAINT "CollectiveRegistration_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "Owner"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
