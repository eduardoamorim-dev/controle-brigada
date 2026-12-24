CREATE TABLE "aviso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"prioridade" text DEFAULT 'normal' NOT NULL,
	"vale_de" date NOT NULL,
	"vale_ate" date,
	"unidade_id" uuid,
	"edificacao_id" uuid,
	"arquivado_em" timestamp with time zone,
	"publicado_por" text NOT NULL,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"versao_do_texto" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aviso_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "aviso_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "aviso_titulo_ck" CHECK (char_length("aviso"."titulo") <= 120),
	CONSTRAINT "aviso_texto_ck" CHECK (char_length("aviso"."texto") <= 4000),
	CONSTRAINT "aviso_alcance_ck" CHECK ("aviso"."edificacao_id" IS NULL OR "aviso"."unidade_id" IS NOT NULL),
	CONSTRAINT "aviso_prioridade_ck" CHECK ("aviso"."prioridade" IN ('normal', 'importante')),
	CONSTRAINT "aviso_vigencia_ck" CHECK ("aviso"."vale_ate" IS NULL OR "aviso"."vale_ate" >= "aviso"."vale_de")
);
--> statement-breakpoint
CREATE TABLE "leitura_de_aviso" (
	"organizacao_id" uuid NOT NULL,
	"aviso_id" uuid NOT NULL,
	"membro_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"lido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leitura_de_aviso_uq" UNIQUE("organizacao_id","aviso_id","membro_id","versao")
);
--> statement-breakpoint
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "leitura_de_aviso" ADD CONSTRAINT "leitura_de_aviso_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leitura_de_aviso" ADD CONSTRAINT "leitura_de_aviso_aviso_fk" FOREIGN KEY ("organizacao_id","aviso_id") REFERENCES "public"."aviso"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leitura_de_aviso" ADD CONSTRAINT "leitura_de_aviso_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aviso_vigencia_idx" ON "aviso" USING btree ("organizacao_id","vale_de","id");--> statement-breakpoint
CREATE INDEX "leitura_de_aviso_membro_idx" ON "leitura_de_aviso" USING btree ("organizacao_id","membro_id");--> statement-breakpoint
ALTER TABLE "aviso" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "aviso" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "aviso"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "leitura_de_aviso" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "leitura_de_aviso" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "leitura_de_aviso"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Aviso se arquiva. A leitura só se acrescenta: "li" não se desfaz.
REVOKE DELETE, TRUNCATE ON aviso FROM brigada_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON leitura_de_aviso FROM brigada_app;
