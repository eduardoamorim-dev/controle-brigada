-- APLIQUE ANTES de subir o código novo: criar empresa passa a gravar os tipos
-- de treinamento, e sem estas tabelas nenhuma empresa nova nasce.
CREATE TABLE "participacao" (
	"organizacao_id" uuid NOT NULL,
	"treinamento_id" uuid NOT NULL,
	"membro_id" uuid NOT NULL,
	"presenca" text,
	"marcada_por" text,
	"marcada_em" timestamp with time zone,
	CONSTRAINT "participacao_uq" UNIQUE("organizacao_id","treinamento_id","membro_id"),
	CONSTRAINT "participacao_presenca_ck" CHECK ("participacao"."presenca" IS NULL OR "participacao"."presenca" IN ('presente', 'ausente'))
);
--> statement-breakpoint
CREATE TABLE "tipo_de_treinamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"validade_meses" integer DEFAULT 12,
	"arquivado_em" timestamp with time zone,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tipo_de_treinamento_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "tipo_de_treinamento_validade_ck" CHECK ("tipo_de_treinamento"."validade_meses" IS NULL OR "tipo_de_treinamento"."validade_meses" BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE TABLE "treinamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"tipo_id" uuid NOT NULL,
	"data" date NOT NULL,
	"carga_horaria" integer NOT NULL,
	"instrutor_id" uuid,
	"instrutor_nome" text,
	"unidade_id" uuid,
	"edificacao_id" uuid,
	"validade_meses" integer,
	"situacao" text DEFAULT 'aberto' NOT NULL,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treinamento_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "treinamento_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "treinamento_alcance_ck" CHECK ("treinamento"."edificacao_id" IS NULL OR "treinamento"."unidade_id" IS NOT NULL),
	CONSTRAINT "treinamento_instrutor_ck" CHECK ("treinamento"."instrutor_id" IS NULL OR "treinamento"."instrutor_nome" IS NULL),
	CONSTRAINT "treinamento_situacao_ck" CHECK ("treinamento"."situacao" IN ('aberto', 'fechado', 'cancelado'))
);
--> statement-breakpoint
ALTER TABLE "participacao" ADD CONSTRAINT "participacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participacao" ADD CONSTRAINT "participacao_treinamento_fk" FOREIGN KEY ("organizacao_id","treinamento_id") REFERENCES "public"."treinamento"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participacao" ADD CONSTRAINT "participacao_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tipo_de_treinamento" ADD CONSTRAINT "tipo_de_treinamento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treinamento" ADD CONSTRAINT "treinamento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treinamento" ADD CONSTRAINT "treinamento_tipo_fk" FOREIGN KEY ("organizacao_id","tipo_id") REFERENCES "public"."tipo_de_treinamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treinamento" ADD CONSTRAINT "treinamento_instrutor_fk" FOREIGN KEY ("organizacao_id","instrutor_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE set null ("instrutor_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treinamento" ADD CONSTRAINT "treinamento_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treinamento" ADD CONSTRAINT "treinamento_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "participacao_membro_idx" ON "participacao" USING btree ("organizacao_id","membro_id");--> statement-breakpoint
CREATE INDEX "treinamento_data_idx" ON "treinamento" USING btree ("organizacao_id","data","id");--> statement-breakpoint
ALTER TABLE "tipo_de_treinamento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tipo_de_treinamento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "tipo_de_treinamento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "treinamento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "treinamento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "treinamento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "participacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "participacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "participacao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Tipo se arquiva e treinamento se cancela. Participação sai da lista.
REVOKE DELETE, TRUNCATE ON tipo_de_treinamento, treinamento FROM brigada_app;
--> statement-breakpoint
REVOKE TRUNCATE ON participacao FROM brigada_app;
--> statement-breakpoint
-- Os tipos iniciais nas empresas que já existem (as novas os ganham ao nascer).
INSERT INTO tipo_de_treinamento (organizacao_id, nome)
SELECT o.id, t.nome FROM organizacao o
CROSS JOIN (VALUES ('Reciclagem anual'), ('Primeiros socorros'), ('Combate prático'),
  ('Simulado de abandono'), ('Uso de extintores e hidrantes')) AS t(nome);
--> statement-breakpoint
-- Se o dono do banco não tiver BYPASSRLS (acontece em banco hospedado), o FORCE
-- de "organizacao" esconde as empresas dele, a carga acima não grava nada e não
-- reclama. Aqui a migração para com erro. Sem o FORCE o dono enxerga a tabela;
-- o erro desfaz tudo, inclusive isto.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM tipo_de_treinamento) THEN
    ALTER TABLE organizacao NO FORCE ROW LEVEL SECURITY;
    IF EXISTS (SELECT 1 FROM organizacao) THEN
      RAISE EXCEPTION 'A carga dos tipos de treinamento não gravou nada: rode a migração com um papel que tenha BYPASSRLS.';
    END IF;
    ALTER TABLE organizacao FORCE ROW LEVEL SECURITY;
  END IF;
END $$;
