CREATE TABLE "CollectiveRegistration" (
    "id" SERIAL NOT NULL,
    "department" TEXT NOT NULL,
    "assignedSection" TEXT NOT NULL,
    "detailId" INTEGER NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "CollectiveRegistration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CollectiveRegistration_detailId_key" ON "CollectiveRegistration"("detailId");
CREATE UNIQUE INDEX "CollectiveRegistration_id_tenantId_key" ON "CollectiveRegistration"("id", "tenantId");
CREATE INDEX "CollectiveRegistration_tenantId_department_idx" ON "CollectiveRegistration"("tenantId", "department");

ALTER TABLE "CollectiveRegistration"
ADD CONSTRAINT "CollectiveRegistration_detailId_fkey"
FOREIGN KEY ("detailId") REFERENCES "ProductDetail"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
