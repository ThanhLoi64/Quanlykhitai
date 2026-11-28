ALTER TABLE "User" ADD COLUMN "parentUserId" INTEGER;

CREATE INDEX "User_parentUserId_idx" ON "User"("parentUserId");

ALTER TABLE "User"
ADD CONSTRAINT "User_parentUserId_fkey"
FOREIGN KEY ("parentUserId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

WITH "ParentCandidates" AS (
    SELECT child."id" AS "childId", parent."id" AS "parentId", COUNT(parent."id") OVER (PARTITION BY child."id") AS "candidateCount"
    FROM "User" child
    JOIN "Tenant" childTenant ON childTenant."id" = child."tenantId"
    JOIN "User" parent ON parent."tenantId" = childTenant."parentId"
    WHERE (child."role" = 'ADMIN' AND parent."role" = 'SYSADMIN')
       OR (child."role" = 'STAFF' AND parent."role" = 'ADMIN')
       OR (child."role" = 'USER' AND parent."role" = 'STAFF')
)
UPDATE "User" child
SET "parentUserId" = candidates."parentId"
FROM "ParentCandidates" candidates
WHERE candidates."childId" = child."id"
  AND candidates."candidateCount" = 1;
