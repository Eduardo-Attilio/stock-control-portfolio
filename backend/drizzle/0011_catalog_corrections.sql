ALTER TABLE "audit_events" ADD COLUMN "corrections" jsonb;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.stock_protect_user_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.code IS DISTINCT FROM OLD.code THEN
        RAISE EXCEPTION 'Account UUID and code are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER stock_protect_user_identity ON public.users;
--> statement-breakpoint
CREATE TRIGGER stock_protect_user_identity BEFORE UPDATE OF id, code ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.stock_protect_user_identity();
