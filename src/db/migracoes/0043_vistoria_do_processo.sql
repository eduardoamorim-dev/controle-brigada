-- As vistorias de um processo junto aos bombeiros. Só cria a tabela: aplicar
-- ANTES do código novo, porque os Alertas e o Painel passam a lê-la.
CREATE TABLE "vistoria_do_processo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"processo_id" uuid NOT NULL,
	"data" date NOT NULL,
	"tipo" text NOT NULL,
	"resultado" text,
	"observacao" text,
	"arquivado_em" timestamp with time zone,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vistoria_do_processo_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "vistoria_do_processo_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "vistoria_do_processo_tipo_ck" CHECK ("vistoria_do_processo"."tipo" IN ('interna', 'bombeiros', 'retorno')),
	CONSTRAINT "vistoria_do_processo_resultado_ck" CHECK ("vistoria_do_processo"."resultado" IN ('aprovada', 'com_exigencia', 'reprovada', 'nao_realizada')),
	CONSTRAINT "vistoria_do_processo_observacao_ck" CHECK (char_length("vistoria_do_processo"."observacao") <= 500)
);
--> statement-breakpoint
ALTER TABLE "vistoria_do_processo" ADD CONSTRAINT "vistoria_do_processo_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vistoria_do_processo" ADD CONSTRAINT "vistoria_do_processo_processo_fk" FOREIGN KEY ("organizacao_id","processo_id") REFERENCES "public"."processo_de_regularizacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vistoria_do_processo_processo_idx" ON "vistoria_do_processo" USING btree ("organizacao_id","processo_id");--> statement-breakpoint
CREATE INDEX "vistoria_do_processo_data_idx" ON "vistoria_do_processo" USING btree ("organizacao_id","data") WHERE "vistoria_do_processo"."resultado" IS NULL AND "vistoria_do_processo"."arquivado_em" IS NULL;
--> statement-breakpoint
ALTER TABLE "vistoria_do_processo" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "vistoria_do_processo" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "vistoria_do_processo"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Vistoria não se apaga: arquiva-se.
REVOKE DELETE, TRUNCATE ON vistoria_do_processo FROM brigada_app;
