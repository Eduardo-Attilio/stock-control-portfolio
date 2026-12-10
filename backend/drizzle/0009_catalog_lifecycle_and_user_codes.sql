ALTER TYPE "public"."audit_operation" ADD VALUE 'purge';--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "record_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "code" integer;--> statement-breakpoint
WITH ordered_users AS (
    SELECT id, 9999 + row_number() OVER (ORDER BY (role = 'master') DESC, created_at, id) AS code
    FROM public.users
)
UPDATE public.users AS account SET code = ordered_users.code
FROM ordered_users WHERE account.id = ordered_users.id;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "code" ADD GENERATED ALWAYS AS IDENTITY
    (sequence name "users_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 10000 CACHE 1);--> statement-breakpoint
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.users', 'code')::regclass,
    coalesce(max(code), 10000), count(*) > 0) FROM public.users;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_code_unique" UNIQUE("code");--> statement-breakpoint
CREATE FUNCTION public.stock_protect_user_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.code IS DISTINCT FROM OLD.code OR NEW.name IS DISTINCT FROM OLD.name THEN
        RAISE EXCEPTION 'Account name and code are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER stock_protect_user_identity BEFORE UPDATE OF name, code ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.stock_protect_user_identity();
