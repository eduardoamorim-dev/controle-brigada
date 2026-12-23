ALTER TABLE "rate_limit" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "rate_limit" CASCADE;--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" DROP CONSTRAINT "atribuicao_cargo_membro_id_membro_id_fk";
--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" DROP CONSTRAINT "atribuicao_cargo_cargo_id_cargo_id_fk";
--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" DROP CONSTRAINT "atribuicao_cargo_unidade_id_unidade_id_fk";
--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" DROP CONSTRAINT "atribuicao_cargo_edificacao_id_edificacao_id_fk";
--> statement-breakpoint
ALTER TABLE "cargo_permissao" DROP CONSTRAINT "cargo_permissao_cargo_id_cargo_id_fk";
--> statement-breakpoint
ALTER TABLE "edificacao" DROP CONSTRAINT "edificacao_unidade_id_unidade_id_fk";
--> statement-breakpoint
ALTER TABLE "permissao_avulsa" DROP CONSTRAINT "permissao_avulsa_membro_id_membro_id_fk";
--> statement-breakpoint
ALTER TABLE "permissao_avulsa" DROP CONSTRAINT "permissao_avulsa_unidade_id_unidade_id_fk";
--> statement-breakpoint
ALTER TABLE "permissao_avulsa" DROP CONSTRAINT "permissao_avulsa_edificacao_id_edificacao_id_fk";
--> statement-breakpoint
ALTER TABLE "tentativa_entrada" ADD COLUMN "janela_inicio" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "cargo" ADD CONSTRAINT "cargo_org_id_uq" UNIQUE("organizacao_id","id");--> statement-breakpoint
ALTER TABLE "edificacao" ADD CONSTRAINT "edificacao_org_id_uq" UNIQUE("organizacao_id","id");--> statement-breakpoint
ALTER TABLE "edificacao" ADD CONSTRAINT "edificacao_org_unidade_id_uq" UNIQUE("organizacao_id","unidade_id","id");--> statement-breakpoint
ALTER TABLE "membro" ADD CONSTRAINT "membro_org_id_uq" UNIQUE("organizacao_id","id");--> statement-breakpoint
ALTER TABLE "unidade" ADD CONSTRAINT "unidade_org_id_uq" UNIQUE("organizacao_id","id");--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_cargo_fk" FOREIGN KEY ("organizacao_id","cargo_id") REFERENCES "public"."cargo"("organizacao_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cargo_permissao" ADD CONSTRAINT "cargo_permissao_cargo_fk" FOREIGN KEY ("organizacao_id","cargo_id") REFERENCES "public"."cargo"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edificacao" ADD CONSTRAINT "edificacao_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissao_avulsa" ADD CONSTRAINT "permissao_avulsa_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissao_avulsa" ADD CONSTRAINT "permissao_avulsa_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissao_avulsa" ADD CONSTRAINT "permissao_avulsa_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atribuicao_cargo" ADD CONSTRAINT "atribuicao_cargo_alcance_ck" CHECK ("atribuicao_cargo"."edificacao_id" IS NULL OR "atribuicao_cargo"."unidade_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "permissao_avulsa" ADD CONSTRAINT "permissao_avulsa_alcance_ck" CHECK ("permissao_avulsa"."edificacao_id" IS NULL OR "permissao_avulsa"."unidade_id" IS NOT NULL);--> statement-breakpoint
-- O ramo "os meus vínculos" só vale antes de a empresa ser escolhida. Dentro
-- de uma empresa, a pessoa que também está em outra não a enxerga mais.
ALTER POLICY membro_ver ON membro USING (
  organizacao_id = app_organizacao_id()
  OR (app_organizacao_id() IS NULL AND usuario_id = app_usuario_id())
);
--> statement-breakpoint
ALTER POLICY organizacao_ver ON organizacao USING (
  id = app_organizacao_id()
  OR (
    app_organizacao_id() IS NULL
    AND id IN (SELECT m.organizacao_id FROM membro m WHERE m.usuario_id = app_usuario_id())
  )
);
