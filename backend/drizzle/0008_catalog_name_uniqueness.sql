CREATE UNIQUE INDEX "categories_catalog_name_unique" ON "categories" USING btree ((lower(btrim(regexp_replace("name" COLLATE "C", U&'[\0009-\000d\0020\0085\00a0\1680\2000-\200a\2028\2029\202f\205f\3000]+', ' ', 'g'))
        COLLATE public.stock_pt_br) COLLATE "C"));--> statement-breakpoint
CREATE UNIQUE INDEX "products_catalog_name_unique" ON "products" USING btree ((lower(btrim(regexp_replace("name" COLLATE "C", U&'[\0009-\000d\0020\0085\00a0\1680\2000-\200a\2028\2029\202f\205f\3000]+', ' ', 'g'))
        COLLATE public.stock_pt_br) COLLATE "C"));--> statement-breakpoint
CREATE UNIQUE INDEX "sectors_catalog_name_unique" ON "sectors" USING btree ((lower(btrim(regexp_replace("name" COLLATE "C", U&'[\0009-\000d\0020\0085\00a0\1680\2000-\200a\2028\2029\202f\205f\3000]+', ' ', 'g'))
        COLLATE public.stock_pt_br) COLLATE "C"));--> statement-breakpoint
ALTER TABLE "sectors" DROP CONSTRAINT "sectors_name_unique";
