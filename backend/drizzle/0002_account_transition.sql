ALTER TABLE "audit_events" ADD COLUMN "sector_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "permission_resource" "permission_resource";--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "permission_operation" "permission_operation";--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_sector_id_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sectors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Stage 2 marked existing password holders as pending. Preserve their bcrypt
-- hashes and retire plaintext bearer tokens at cutover. New accounts use '!'.
UPDATE "users" SET "must_change_password" = false, "token" = NULL
WHERE "password" <> '!' AND ("must_change_password" OR "token" IS NOT NULL);
