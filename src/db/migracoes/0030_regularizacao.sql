-- Só cria a tabela dos documentos de regularização: pode ser aplicada antes
-- ou depois de subir o código novo.
CREATE TABLE "documento_de_regularizacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"numero" text,
	"orgao" text,
	"emitido_em" date,
	"vence_em" date,
	"observacao" text,
	"substituido_por" uuid,
	"arquivado_em" timestamp with time zone,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documento_de_regularizacao_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "documento_de_regularizacao_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "documento_de_regularizacao_tipo_ck" CHECK ("documento_de_regularizacao"."tipo" IN ('avcb', 'clcb', 'pscip', 'art', 'laudo', 'atestado_de_brigada', 'outro')),
	CONSTRAINT "documento_de_regularizacao_tamanhos_ck" CHECK (char_length("documento_de_regularizacao"."numero") <= 60 AND char_length("documento_de_regularizacao"."orgao") <= 120 AND char_length("documento_de_regularizacao"."observacao") <= 500),
	CONSTRAINT "documento_de_regularizacao_datas_ck" CHECK ("documento_de_regularizacao"."emitido_em" IS NULL OR "documento_de_regularizacao"."vence_em" IS NULL OR "documento_de_regularizacao"."vence_em" > "documento_de_regularizacao"."emitido_em"),
	CONSTRAINT "documento_de_regularizacao_substituido_ck" CHECK ("documento_de_regularizacao"."substituido_por" IS NULL OR "documento_de_regularizacao"."substituido_por" <> "documento_de_regularizacao"."id")
);
--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" ADD CONSTRAINT "documento_de_regularizacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" ADD CONSTRAINT "documento_de_regularizacao_edificacao_fk" FOREIGN KEY ("organizacao_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" ADD CONSTRAINT "documento_de_regularizacao_substituido_fk" FOREIGN KEY ("organizacao_id","substituido_por") REFERENCES "public"."documento_de_regularizacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documento_de_regularizacao_edificacao_idx" ON "documento_de_regularizacao" USING btree ("organizacao_id","edificacao_id");--> statement-breakpoint
CREATE INDEX "documento_de_regularizacao_vence_idx" ON "documento_de_regularizacao" USING btree ("organizacao_id","vence_em");--> statement-breakpoint
CREATE INDEX "documento_de_regularizacao_substituido_idx" ON "documento_de_regularizacao" USING btree ("organizacao_id","substituido_por");
--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "documento_de_regularizacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "documento_de_regularizacao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Documento não se apaga: arquiva-se.
REVOKE DELETE, TRUNCATE ON documento_de_regularizacao FROM brigada_app;
