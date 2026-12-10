CREATE TYPE "public"."user_role" AS ENUM('master', 'admin', 'user');--> statement-breakpoint
CREATE TYPE "public"."move_nature" AS ENUM('normal', 'adjustment', 'reversal');--> statement-breakpoint
CREATE TYPE "public"."permission_operation" AS ENUM('read', 'create', 'update', 'deactivate');--> statement-breakpoint
CREATE TYPE "public"."permission_resource" AS ENUM('dashboard', 'categories', 'products', 'moves');--> statement-breakpoint
CREATE TYPE "public"."audit_field" AS ENUM('name', 'email', 'avatar', 'role', 'sector', 'status', 'permissions', 'category', 'unit', 'price', 'quantity', 'limits', 'nature', 'credential_status');--> statement-breakpoint
CREATE TYPE "public"."audit_operation" AS ENUM('create', 'update', 'deactivate', 'reactivate', 'grant', 'revoke');--> statement-breakpoint
CREATE TYPE "public"."audit_resource" AS ENUM('users', 'sectors', 'admin_sectors', 'user_permissions', 'categories', 'products', 'moves', 'user_sessions', 'password_reset_codes');--> statement-breakpoint
CREATE TABLE "sectors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "sectors_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "admin_sectors" (
	"admin_id" uuid NOT NULL,
	"role" "user_role" DEFAULT 'admin' NOT NULL,
	"sector_id" uuid NOT NULL,
	CONSTRAINT "admin_sectors_admin_id_sector_id_pk" PRIMARY KEY("admin_id","sector_id"),
	CONSTRAINT "admin_sectors_admin_only" CHECK ("admin_sectors"."role" = 'admin')
);
--> statement-breakpoint
CREATE TABLE "user_permissions" (
	"user_id" uuid NOT NULL,
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"resource" "permission_resource" NOT NULL,
	"operation" "permission_operation" NOT NULL,
	CONSTRAINT "user_permissions_user_id_resource_operation_pk" PRIMARY KEY("user_id","resource","operation"),
	CONSTRAINT "user_permissions_employee_only" CHECK ("user_permissions"."role" = 'user'),
	CONSTRAINT "user_permissions_valid_operation" CHECK (
        ("user_permissions"."resource" <> 'dashboard' OR "user_permissions"."operation" = 'read') AND
        ("user_permissions"."resource" <> 'moves' OR "user_permissions"."operation" IN ('read', 'create'))
    )
);
--> statement-breakpoint
CREATE TABLE "password_reset_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '15 minutes' NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "reset_code_digest" CHECK ("password_reset_codes"."code_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "reset_code_lifetime" CHECK ("password_reset_codes"."expires_at" = "password_reset_codes"."created_at" + interval '15 minutes'),
	CONSTRAINT "reset_code_consumption" CHECK ("password_reset_codes"."consumed_at" IS NULL OR
        ("password_reset_codes"."consumed_at" >= "password_reset_codes"."created_at" AND "password_reset_codes"."consumed_at" < "password_reset_codes"."expires_at"))
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "user_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "sessions_token_digest" CHECK ("user_sessions"."token_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "sessions_expiry" CHECK ("user_sessions"."expires_at" > "user_sessions"."created_at"),
	CONSTRAINT "sessions_revocation" CHECK ("user_sessions"."revoked_at" IS NULL OR "user_sessions"."revoked_at" >= "user_sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"operation" "audit_operation" NOT NULL,
	"resource" "audit_resource" NOT NULL,
	"record_id" uuid NOT NULL,
	"changed_fields" "audit_field"[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" "user_role" DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sector_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "nature" "move_nature" DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "justification" text;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "original_move_id" uuid;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "is_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Keep old employee inserts valid and preserve every legacy administrator.
INSERT INTO "sectors" ("id", "name") VALUES ('00000000-0000-4000-8000-000000000001', 'Geral');--> statement-breakpoint
UPDATE "users" SET "role" = 'admin', "sector_id" = NULL WHERE "is_admin";--> statement-breakpoint
-- PostgreSQL requires the composite unique keys before their foreign keys.
ALTER TABLE "users" ADD CONSTRAINT "users_id_role_unique" UNIQUE("id","role");--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_id_product_unique" UNIQUE("id","product_id");--> statement-breakpoint
ALTER TABLE "sectors" ADD CONSTRAINT "sectors_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sectors" ADD CONSTRAINT "sectors_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_sectors" ADD CONSTRAINT "admin_sectors_sector_id_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sectors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_sectors" ADD CONSTRAINT "admin_sectors_admin_id_role_users_id_role_fk" FOREIGN KEY ("admin_id","role") REFERENCES "public"."users"("id","role") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_role_users_id_role_fk" FOREIGN KEY ("user_id","role") REFERENCES "public"."users"("id","role") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_codes" ADD CONSTRAINT "password_reset_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_sector_id_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sectors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_original_same_product" FOREIGN KEY ("original_move_id","product_id") REFERENCES "public"."moves"("id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_single_master" ON "users" USING btree ("role") WHERE "users"."role" = 'master';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_legacy_role" CHECK ("users"."is_admin" = ("users"."role" IN ('admin', 'master')));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_master_active" CHECK ("users"."role" <> 'master' OR "users"."deleted_at" IS NULL);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_employee_sector" CHECK ("users"."role" <> 'user' OR "users"."sector_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_require_justification" CHECK ("moves"."nature" = 'normal' OR
        ("moves"."justification" IS NOT NULL AND "moves"."justification" ~ '[^[:space:]]'));--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_original_reference" CHECK (
        ("moves"."nature" <> 'reversal' OR "moves"."original_move_id" IS NOT NULL) AND
        ("moves"."original_move_id" IS NULL OR ("moves"."nature" <> 'normal' AND "moves"."original_move_id" <> "moves"."id"))
    );--> statement-breakpoint

CREATE FUNCTION protect_installation_master() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR NEW.role <> 'master' OR NEW.id <> OLD.id THEN
        RAISE EXCEPTION 'The installation master must be preserved' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER users_protect_master BEFORE UPDATE OR DELETE ON users
    FOR EACH ROW WHEN (OLD.role = 'master') EXECUTE FUNCTION protect_installation_master();--> statement-breakpoint

CREATE FUNCTION preserve_move_justification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR ROW(NEW.id, NEW.nature, NEW.justification, NEW.original_move_id)
        IS DISTINCT FROM ROW(OLD.id, OLD.nature, OLD.justification, OLD.original_move_id) THEN
        RAISE EXCEPTION 'The movement and its justification must be preserved' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER moves_preserve_justification BEFORE UPDATE OR DELETE ON moves
    FOR EACH ROW WHEN (OLD.justification IS NOT NULL) EXECUTE FUNCTION preserve_move_justification();
