ALTER TABLE "Transfer"
ADD COLUMN "batchId" TEXT;

CREATE INDEX "Transfer_batchId_idx" ON "Transfer"("batchId");
