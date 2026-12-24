ALTER TABLE "programacao" ADD COLUMN "conferida_ate" text;--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" ADD COLUMN "lugar_incerto" boolean DEFAULT false NOT NULL;