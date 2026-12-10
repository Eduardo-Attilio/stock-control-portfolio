CREATE UNIQUE INDEX "moves_single_reversal" ON "moves" USING btree ("original_move_id") WHERE "moves"."nature" = 'reversal';--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_nonnegative_stock" CHECK ("products"."quantity" >= 0 AND "products"."quantity" < 'Infinity'::numeric);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_limits" CHECK ("products"."minimum_quantity" >= 0 AND
        "products"."maximum_quantity" >= "products"."minimum_quantity" AND "products"."maximum_quantity" < 'Infinity'::numeric);--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_positive_quantity" CHECK ("moves"."quantity" > 0 AND "moves"."quantity" < 'Infinity'::numeric);--> statement-breakpoint
ALTER TABLE "moves" ADD CONSTRAINT "moves_justification_length" CHECK ("moves"."nature" = 'normal' OR
        char_length(btrim("moves"."justification")) BETWEEN 10 AND 1000);--> statement-breakpoint
CREATE OR REPLACE FUNCTION preserve_move_justification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Recorded movements are immutable' USING ERRCODE = '23514';
END;
$$;--> statement-breakpoint
DROP TRIGGER moves_preserve_justification ON moves;--> statement-breakpoint
CREATE TRIGGER moves_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON moves
    FOR EACH STATEMENT EXECUTE FUNCTION preserve_move_justification();
