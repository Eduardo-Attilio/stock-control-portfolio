CREATE COLLATION "public"."stock_pt_br" (provider = icu, locale = 'pt-BR-u-ks-level2', deterministic = false);--> statement-breakpoint
CREATE TABLE "move_valuations" (
	"move_id" uuid PRIMARY KEY NOT NULL,
	"quantity" numeric NOT NULL,
	"unit_price" numeric,
	CONSTRAINT "move_valuations_valid" CHECK ("move_valuations"."quantity" > 0 AND "move_valuations"."quantity" < 'Infinity'::numeric AND
        ("move_valuations"."unit_price" IS NULL OR ("move_valuations"."unit_price" >= 0 AND "move_valuations"."unit_price" < 'Infinity'::numeric)))
);
--> statement-breakpoint
ALTER TABLE "moves" DROP CONSTRAINT "moves_positive_quantity";--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_valid_operation";--> statement-breakpoint
ALTER TYPE "public"."permission_operation" RENAME TO "permission_operation_previous";--> statement-breakpoint
CREATE TYPE "public"."permission_operation" AS ENUM ('read', 'create', 'update', 'deactivate', 'adjust', 'correct', 'reverse', 'create_in', 'create_out');--> statement-breakpoint
ALTER TABLE "user_permissions" ALTER COLUMN "operation" TYPE "public"."permission_operation"
    USING "operation"::text::"public"."permission_operation";--> statement-breakpoint
ALTER TABLE "audit_events" ALTER COLUMN "permission_operation" TYPE "public"."permission_operation"
    USING "permission_operation"::text::"public"."permission_operation";--> statement-breakpoint
DROP TYPE "public"."permission_operation_previous";--> statement-breakpoint
INSERT INTO user_permissions (user_id, role, resource, operation)
SELECT user_id, role, resource, direction::permission_operation FROM user_permissions
CROSS JOIN (VALUES ('create_in'), ('create_out')) AS directions(direction)
WHERE resource = 'moves' AND operation = 'create';--> statement-breakpoint
DELETE FROM user_permissions WHERE resource = 'moves' AND operation = 'create';--> statement-breakpoint
WITH revoked AS (
    DELETE FROM user_permissions p USING users employee
    WHERE p.user_id = employee.id AND p.role = 'user' AND NOT EXISTS (
        SELECT FROM admin_sectors a JOIN users administrator ON administrator.id = a.admin_id
        JOIN sectors s ON s.id = a.sector_id JOIN user_permissions ceiling ON ceiling.user_id = a.admin_id
        WHERE a.sector_id = employee.sector_id AND s.deleted_at IS NULL AND administrator.deleted_at IS NULL
          AND NOT administrator.must_change_password AND ceiling.resource = p.resource AND ceiling.operation = p.operation
    ) RETURNING p.user_id, p.resource, p.operation
)
INSERT INTO audit_events (actor_id, operation, resource, record_id, changed_fields, permission_resource, permission_operation)
SELECT master.id, 'revoke', 'user_permissions', revoked.user_id, ARRAY['permissions']::audit_field[],
    revoked.resource, revoked.operation FROM revoked CROSS JOIN users master WHERE master.role = 'master';--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "unit_price" SET DATA TYPE numeric;--> statement-breakpoint
ALTER TABLE "moves" ALTER COLUMN "unit_price" SET DATA TYPE numeric;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "reference_unit_price" numeric;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "corrected_quantity" numeric;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "corrected_unit_price" numeric;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "legacy" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "moves" ALTER COLUMN "legacy" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "moves" ADD COLUMN "position" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "moves_position_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "move_valuations" ADD CONSTRAINT "move_valuations_move_id_moves_id_fk" FOREIGN KEY ("move_id") REFERENCES "public"."moves"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moves_product_chronology" ON "moves" USING btree ("product_id","created_at","position","id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_valid_costs" CHECK (("products"."unit_price" >= 0 AND "products"."unit_price" < 'Infinity'::numeric) AND
        ("products"."reference_unit_price" >= 0 AND "products"."reference_unit_price" < 'Infinity'::numeric));--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_valid_costs" CHECK (
        ("moves"."legacy" OR "moves"."unit_price" IS NOT NULL) AND
        ("moves"."unit_price" IS NULL OR ("moves"."unit_price" >= 0 AND "moves"."unit_price" < 'Infinity'::numeric)) AND
        ("moves"."corrected_quantity" IS NULL OR ("moves"."corrected_quantity" > 0 AND "moves"."corrected_quantity" < 'Infinity'::numeric)) AND
        ("moves"."corrected_unit_price" IS NULL OR ("moves"."corrected_unit_price" >= 0 AND "moves"."corrected_unit_price" < 'Infinity'::numeric AND
            trunc("moves"."corrected_unit_price", 4) = "moves"."corrected_unit_price")) AND
        (("moves"."corrected_quantity" IS NULL AND "moves"."corrected_unit_price" IS NULL) OR
            ("moves"."nature" = 'adjustment' AND "moves"."original_move_id" IS NOT NULL)) AND
        ("moves"."legacy" OR "moves"."nature" <> 'adjustment' OR "moves"."original_move_id" IS NULL OR
            "moves"."corrected_quantity" IS NOT NULL OR "moves"."corrected_unit_price" IS NOT NULL)
    );--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_positive_quantity" CHECK ("moves"."quantity" < 'Infinity'::numeric AND
        ("moves"."quantity" > 0 OR ("moves"."quantity" = 0 AND "moves"."corrected_unit_price" IS NOT NULL)));--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_valid_operation" CHECK (
        ("user_permissions"."resource" IN ('categories', 'products') AND "user_permissions"."operation" IN ('read', 'create', 'update', 'deactivate')) OR
        ("user_permissions"."resource" = 'dashboard' AND "user_permissions"."operation" = 'read') OR
        ("user_permissions"."resource" = 'moves' AND ("user_permissions"."operation" IN ('read', 'create_in', 'create_out') OR
            ("user_permissions"."role" = 'admin' AND "user_permissions"."operation" IN ('adjust', 'correct', 'reverse'))))
    );--> statement-breakpoint
CREATE FUNCTION stock_weighted_cost(balance numeric, average_cost numeric, amount numeric, incoming_cost numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN balance = 0 THEN incoming_cost
        ELSE trim_scale(round(((balance * average_cost + amount * incoming_cost) * 1.000000000000000000000000000000000000)
            / (balance + amount), 24)) END
$$;--> statement-breakpoint
CREATE FUNCTION stock_replay_product(target uuid, expected_balance numeric)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
    event record;
    balance numeric := 0;
    average_cost numeric;
    effective_cost numeric;
BEGIN
    FOR event IN
        SELECT m.*, coalesce(changes.quantity, m.quantity + coalesce(changes.legacy_delta, 0)) AS effective_quantity,
               coalesce(changes.cost, m.unit_price) AS acquisition_cost
        FROM moves m
        LEFT JOIN LATERAL (
            SELECT
                (array_agg(c.corrected_quantity ORDER BY c.position DESC)
                    FILTER (WHERE c.corrected_quantity IS NOT NULL))[1] AS quantity,
                (array_agg(c.corrected_unit_price ORDER BY c.position DESC)
                    FILTER (WHERE c.corrected_unit_price IS NOT NULL))[1] AS cost,
                sum(CASE WHEN c.type = m.type THEN c.quantity ELSE -c.quantity END)
                    FILTER (WHERE c.legacy) AS legacy_delta
            FROM moves c WHERE c.original_move_id = m.id AND c.nature = 'adjustment'
        ) changes ON true
        WHERE m.product_id = target AND (m.nature <> 'adjustment' OR m.original_move_id IS NULL)
        ORDER BY m.created_at, CASE WHEN NOT m.legacy THEN m.position END NULLS FIRST, m.id
    LOOP
        IF event.effective_quantity <= 0 OR (event.type = 'out' AND event.effective_quantity > balance) THEN
            RAISE EXCEPTION 'Invalid stock in movement history' USING ERRCODE = '23514', CONSTRAINT = 'stock_history_balance';
        END IF;
        IF event.type = 'out' THEN
            effective_cost := average_cost;
        ELSIF event.nature = 'normal' THEN
            effective_cost := event.acquisition_cost;
        ELSIF event.nature = 'reversal' THEN
            SELECT unit_price INTO effective_cost FROM move_valuations WHERE move_id = event.original_move_id;
        ELSE
            effective_cost := CASE WHEN balance > 0 THEN average_cost END;
        END IF;
        IF NOT event.legacy AND (effective_cost IS NULL OR
            (event.type = 'in' AND balance > 0 AND average_cost IS NULL)) THEN
            RAISE EXCEPTION 'No valid stock cost basis' USING ERRCODE = '23514', CONSTRAINT = 'stock_cost_basis';
        END IF;
        INSERT INTO move_valuations (move_id, quantity, unit_price)
        VALUES (event.id, event.effective_quantity, effective_cost)
        ON CONFLICT (move_id) DO UPDATE SET quantity = excluded.quantity, unit_price = excluded.unit_price;
        IF event.type = 'in' THEN
            average_cost := stock_weighted_cost(balance, average_cost, event.effective_quantity, effective_cost);
            balance := balance + event.effective_quantity;
        ELSE
            balance := balance - event.effective_quantity;
        END IF;
    END LOOP;
    IF balance <> expected_balance THEN
        RAISE EXCEPTION 'Movement history does not match stock' USING ERRCODE = '23514', CONSTRAINT = 'stock_history_mismatch';
    END IF;
    RETURN CASE WHEN balance > 0 THEN average_cost END;
END;
$$;--> statement-breakpoint
-- Keep the former product cost as reference and retain original movement records.
UPDATE products SET reference_unit_price = unit_price, unit_price = NULL;--> statement-breakpoint
INSERT INTO move_valuations (move_id, quantity, unit_price)
SELECT id, quantity, unit_price FROM moves WHERE nature <> 'adjustment' OR original_move_id IS NULL;--> statement-breakpoint
DO $$
DECLARE item record;
BEGIN
    FOR item IN SELECT id, quantity FROM products LOOP
        BEGIN
            UPDATE products SET unit_price = stock_replay_product(item.id, item.quantity) WHERE id = item.id;
        EXCEPTION WHEN check_violation THEN
            -- Preserve the original snapshots and balance when legacy history cannot be reconciled.
            NULL;
        END;
    END LOOP;
END;
$$;
