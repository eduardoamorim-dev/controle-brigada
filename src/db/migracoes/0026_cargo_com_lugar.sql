-- AVISO DE VOLTA: antes de voltar o código para uma versão sem cargo com lugar,
-- cancele os convites pendentes com unidade_id preenchido. O código antigo
-- ignora o lugar, e o convite aceito daria o cargo na empresa inteira.
ALTER TABLE "convite" ADD COLUMN "unidade_id" uuid;--> statement-breakpoint
ALTER TABLE "convite" ADD COLUMN "edificacao_id" uuid;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
-- Antes da restrição, sai o que já se repetia (nenhuma tela gravava assim). Quem
-- migra ignora o isolamento; se um dia não ignorar, a restrição falha à vista.
DELETE FROM "atribuicao_cargo" a USING "atribuicao_cargo" b
WHERE a."membro_id" = b."membro_id" AND a."cargo_id" = b."cargo_id"
  AND a."unidade_id" IS NOT DISTINCT FROM b."unidade_id"
  AND a."edificacao_id" IS NOT DISTINCT FROM b."edificacao_id"
  AND a."id" > b."id";--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_uq" UNIQUE NULLS NOT DISTINCT("membro_id","cargo_id","unidade_id","edificacao_id");--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_alcance_ck" CHECK ("convite"."edificacao_id" IS NULL OR "convite"."unidade_id" IS NOT NULL);