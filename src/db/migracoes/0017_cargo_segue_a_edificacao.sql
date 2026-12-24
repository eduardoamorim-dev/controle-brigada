ALTER TABLE "atribuicao_cargo" DROP CONSTRAINT "atribuicao_cargo_edificacao_fk";
--> statement-breakpoint
ALTER TABLE "permissao_avulsa" DROP CONSTRAINT "permissao_avulsa_edificacao_fk";
--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "permissao_avulsa" ADD CONSTRAINT "permissao_avulsa_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE cascade ON UPDATE cascade;