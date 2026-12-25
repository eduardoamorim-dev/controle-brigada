-- O processo de regularização junto aos bombeiros. Só cria a tabela: aplicar
-- ANTES do código novo, porque os Alertas e o Painel passam a lê-la.
CREATE TABLE "processo_de_regularizacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"protocolo" text,
	"orgao" text,
	"protocolado_em" date,
	"situacao" text DEFAULT 'em_elaboracao' NOT NULL,
	"arquivado_em" timestamp with time zone,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "processo_de_regularizacao_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "processo_de_regularizacao_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "processo_de_regularizacao_tipo_ck" CHECK ("processo_de_regularizacao"."tipo" IN ('pscip', 'avcb', 'clcb')),
	CONSTRAINT "processo_de_regularizacao_situacao_ck" CHECK ("processo_de_regularizacao"."situacao" IN ('em_elaboracao', 'em_analise', 'concluido', 'encerrado')),
	CONSTRAINT "processo_de_regularizacao_tamanhos_ck" CHECK (char_length("processo_de_regularizacao"."protocolo") <= 60 AND char_length("processo_de_regularizacao"."orgao") <= 120)
);
--> statement-breakpoint
ALTER TABLE "processo_de_regularizacao" ADD CONSTRAINT "processo_de_regularizacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_de_regularizacao" ADD CONSTRAINT "processo_de_regularizacao_edificacao_fk" FOREIGN KEY ("organizacao_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "processo_de_regularizacao_edificacao_idx" ON "processo_de_regularizacao" USING btree ("organizacao_id","edificacao_id");--> statement-breakpoint
CREATE UNIQUE INDEX "processo_de_regularizacao_um_aberto_uq" ON "processo_de_regularizacao" USING btree ("organizacao_id","edificacao_id","tipo") WHERE "processo_de_regularizacao"."situacao" IN ('em_elaboracao', 'em_analise') AND "processo_de_regularizacao"."arquivado_em" IS NULL;
--> statement-breakpoint
ALTER TABLE "processo_de_regularizacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "processo_de_regularizacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "processo_de_regularizacao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Processo não se apaga: arquiva-se.
REVOKE DELETE, TRUNCATE ON processo_de_regularizacao FROM brigada_app;
