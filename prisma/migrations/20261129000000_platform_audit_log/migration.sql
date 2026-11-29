-- Platform audit log (CONTEXT.md). Append-only.

-- CreateTable
CREATE TABLE "platform_audit_log" (
    "id" UUID NOT NULL,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_audit_log_target_type_target_id_created_at_idx" ON "platform_audit_log"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_log_actor_user_id_created_at_idx" ON "platform_audit_log"("actor_user_id", "created_at");


-- dugsiye_platform got full privileges by default (sign-in migration); take
-- back everything except reading and appending.
REVOKE UPDATE, DELETE, TRUNCATE ON "platform_audit_log" FROM dugsiye_platform;

-- Belt and braces: no role can rewrite history through normal statements.
CREATE FUNCTION platform_audit_log_is_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'platform_audit_log is append-only';
END $$;

CREATE TRIGGER platform_audit_log_append_only
  BEFORE UPDATE OR DELETE ON "platform_audit_log"
  FOR EACH ROW EXECUTE FUNCTION platform_audit_log_is_append_only();
