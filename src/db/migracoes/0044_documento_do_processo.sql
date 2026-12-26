-- Liga o documento de regularização ao processo de que ele saiu. Aplicar ANTES
-- do código novo. As linhas que já existem ficam com processo_id vazio: a
-- coluna é opcional e sem valor padrão, então a tabela não é reescrita.
ALTER TABLE "documento_de_regularizacao" ADD COLUMN "processo_id" uuid;--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" ADD CONSTRAINT "documento_de_regularizacao_processo_fk" FOREIGN KEY ("organizacao_id","processo_id") REFERENCES "public"."processo_de_regularizacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Um documento não arquivado por processo. Serve também para achá-lo.
CREATE UNIQUE INDEX "documento_de_regularizacao_processo_uq" ON "documento_de_regularizacao" USING btree ("organizacao_id","processo_id") WHERE "documento_de_regularizacao"."processo_id" IS NOT NULL AND "documento_de_regularizacao"."arquivado_em" IS NULL;
