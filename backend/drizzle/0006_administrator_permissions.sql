ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_employee_only";--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_valid_operation";--> statement-breakpoint
-- Replace the enum so the new values can be backfilled in the same migration transaction.
ALTER TYPE "public"."permission_operation" RENAME TO "permission_operation_previous";--> statement-breakpoint
CREATE TYPE "public"."permission_operation" AS ENUM ('read', 'create', 'update', 'deactivate', 'adjust', 'correct', 'reverse');--> statement-breakpoint
ALTER TABLE "user_permissions" ALTER COLUMN "operation" TYPE "public"."permission_operation"
    USING "operation"::text::"public"."permission_operation";--> statement-breakpoint
ALTER TABLE "audit_events" ALTER COLUMN "permission_operation" TYPE "public"."permission_operation"
    USING "permission_operation"::text::"public"."permission_operation";--> statement-breakpoint
DROP TYPE "public"."permission_operation_previous";--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_managed_roles" CHECK ("user_permissions"."role" IN ('admin', 'user'));--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_valid_operation" CHECK (
        ("user_permissions"."resource" IN ('categories', 'products') AND "user_permissions"."operation" IN ('read', 'create', 'update', 'deactivate')) OR
        ("user_permissions"."resource" = 'dashboard' AND "user_permissions"."operation" = 'read') OR
        ("user_permissions"."resource" = 'moves' AND ("user_permissions"."operation" IN ('read', 'create') OR
            ("user_permissions"."role" = 'admin' AND "user_permissions"."operation" IN ('adjust', 'correct', 'reverse'))))
    );--> statement-breakpoint
-- Give existing administrators the operations previously available through their role.
WITH grants AS (
    INSERT INTO "user_permissions" ("user_id", "role", "resource", "operation")
    SELECT u."id", u."role", p.resource::"permission_resource", p.operation::"permission_operation"
    FROM "users" u
    CROSS JOIN (VALUES
        ('dashboard', 'read'),
        ('categories', 'read'), ('categories', 'create'), ('categories', 'update'), ('categories', 'deactivate'),
        ('products', 'read'), ('products', 'create'), ('products', 'update'), ('products', 'deactivate'),
        ('moves', 'read'), ('moves', 'create'), ('moves', 'adjust'), ('moves', 'correct'), ('moves', 'reverse')
    ) p(resource, operation)
    WHERE u."role" = 'admin'
    RETURNING "user_id", "resource", "operation"
)
INSERT INTO "audit_events" ("actor_id", "operation", "resource", "record_id", "changed_fields", "permission_resource", "permission_operation")
SELECT master."id", 'grant', 'user_permissions', grants."user_id", ARRAY['permissions']::"audit_field"[],
    grants."resource", grants."operation"
FROM grants CROSS JOIN "users" master WHERE master."role" = 'master';
