ALTER TABLE "inspecao" ADD COLUMN "origem" text DEFAULT 'tela' NOT NULL;--> statement-breakpoint
ALTER TABLE "inspecao" ADD COLUMN "feita_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_origem_ck" CHECK ("inspecao"."origem" in ('tela', 'fila'));--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_feita_so_da_fila_ck" CHECK ("inspecao"."feita_em" is null or "inspecao"."origem" = 'fila');--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_feita_antes_da_chegada_ck" CHECK ("inspecao"."feita_em" is null or ("inspecao"."feita_em" <= "inspecao"."criado_em" and "inspecao"."feita_em" >= "inspecao"."criado_em" - interval '8 days'));