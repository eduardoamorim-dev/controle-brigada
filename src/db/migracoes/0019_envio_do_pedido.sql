ALTER TABLE "envio_de_equipamentos" ADD COLUMN "acao" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" ADD COLUMN "ator_usuario_id" text;--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" ADD COLUMN "destino_id" uuid;--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" ADD COLUMN "resumo" text DEFAULT '' NOT NULL;