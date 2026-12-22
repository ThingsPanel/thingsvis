CREATE TABLE "widget_ai_settings" (
  "tenantId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "model" TEXT NOT NULL,
  "sealedKey" TEXT NOT NULL,
  PRIMARY KEY ("tenantId", "ownerId")
);
