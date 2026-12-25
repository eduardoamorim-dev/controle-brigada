-- A dispensa de AVCB de um prédio: quem e quando. Vazio quer dizer que o
-- prédio precisa de AVCB ou CLCB. Aplicar ANTES do código novo: toda leitura
-- de edificação passa a pedir estas colunas. Só acrescenta, sem reescrever a
-- tabela; a ligação com o usuário é conferida sobre colunas vazias.
ALTER TABLE "edificacao" ADD COLUMN "avcb_dispensado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "edificacao" ADD COLUMN "avcb_dispensado_por" text;--> statement-breakpoint
ALTER TABLE "edificacao" ADD CONSTRAINT "edificacao_avcb_dispensado_por_user_id_fk" FOREIGN KEY ("avcb_dispensado_por") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;