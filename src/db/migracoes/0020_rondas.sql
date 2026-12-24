CREATE TABLE "checklist" (
	"organizacao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"versao" integer NOT NULL,
	"itens" jsonb NOT NULL,
	"publicado_por" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checklist_organizacao_id_tipo_versao_pk" PRIMARY KEY("organizacao_id","tipo","versao")
);
--> statement-breakpoint
CREATE TABLE "checklist_rascunho" (
	"organizacao_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"itens" jsonb,
	"alterado_por" text,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "checklist_rascunho_organizacao_id_tipo_pk" PRIMARY KEY("organizacao_id","tipo")
);
--> statement-breakpoint
CREATE TABLE "falha_dispensada" (
	"organizacao_id" uuid NOT NULL,
	"inspecao_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"por_usuario_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "falha_dispensada_inspecao_id_item_id_pk" PRIMARY KEY("inspecao_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "foto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"enviada_por" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"da_galeria" boolean DEFAULT false NOT NULL,
	"usada_em" timestamp with time zone,
	"inspecao_id" uuid,
	"justificativa_id" uuid,
	"nao_conformidade_id" uuid,
	"descartada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foto_org_id_uq" UNIQUE("organizacao_id","id")
);
--> statement-breakpoint
CREATE TABLE "inspecao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"ronda_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"pavimento_id" uuid NOT NULL,
	"checklist_versao" integer NOT NULL,
	"respostas" jsonb NOT NULL,
	"nao_conformes" integer NOT NULL,
	"observacao" text,
	"ator_usuario_id" text NOT NULL,
	"comecou_em" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"aberta" text NOT NULL,
	"resumo" text NOT NULL,
	"substituida_por" uuid,
	"motivo_da_substituicao" text,
	CONSTRAINT "inspecao_org_id_uq" UNIQUE("organizacao_id","id")
);
--> statement-breakpoint
CREATE TABLE "justificativa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"ronda_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"observacao" text,
	"situacao" text DEFAULT 'pendente' NOT NULL,
	"por_usuario_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"respondida_por" text,
	"respondida_em" timestamp with time zone,
	"recado" text,
	"resumo" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nao_conformidade" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"item_id" text,
	"titulo" text NOT NULL,
	"gravidade" text NOT NULL,
	"situacao" text DEFAULT 'aberta' NOT NULL,
	"responsavel_id" uuid,
	"prazo" date,
	"inspecao_id" uuid,
	"ronda_id" uuid,
	"observacao" text,
	"conclusao" text,
	"o_que_foi_feito" text,
	"aberta_por" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluida_em" timestamp with time zone,
	"versao" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "nc_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "nc_numero_uq" UNIQUE("organizacao_id","numero")
);
--> statement-breakpoint
CREATE TABLE "nc_andamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"nao_conformidade_id" uuid NOT NULL,
	"acao" text NOT NULL,
	"dados" jsonb,
	"texto" text,
	"ator_usuario_id" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "programacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"edificacao_ids" jsonb,
	"repeticao" integer NOT NULL,
	"dia" integer,
	"mes_inicial" text NOT NULL,
	"definir_por_pavimento" boolean DEFAULT false NOT NULL,
	"parada_em" timestamp with time zone,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "programacao_org_id_uq" UNIQUE("organizacao_id","id")
);
--> statement-breakpoint
CREATE TABLE "ronda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"programacao_id" uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"mes" text NOT NULL,
	"fazer_ate" date NOT NULL,
	"edificacao_ids" jsonb,
	"fechada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ronda_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "ronda_mes_uq" UNIQUE("organizacao_id","unidade_id","tipo","mes")
);
--> statement-breakpoint
CREATE TABLE "ronda_item_fechado" (
	"organizacao_id" uuid NOT NULL,
	"ronda_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"descricao" text NOT NULL,
	"caminho" jsonb NOT NULL,
	"resultado" text NOT NULL,
	CONSTRAINT "ronda_item_fechado_ronda_id_equipamento_id_pk" PRIMARY KEY("ronda_id","equipamento_id")
);
--> statement-breakpoint
CREATE TABLE "ronda_pavimento" (
	"organizacao_id" uuid NOT NULL,
	"ronda_id" uuid NOT NULL,
	"pavimento_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"definido" boolean DEFAULT false NOT NULL,
	"membro_ids" jsonb NOT NULL,
	CONSTRAINT "ronda_pavimento_ronda_id_pavimento_id_pk" PRIMARY KEY("ronda_id","pavimento_id")
);
--> statement-breakpoint
ALTER TABLE "checklist" ADD CONSTRAINT "checklist_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_rascunho" ADD CONSTRAINT "checklist_rascunho_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "falha_dispensada" ADD CONSTRAINT "falha_dispensada_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "falha_dispensada" ADD CONSTRAINT "falha_dispensada_inspecao_fk" FOREIGN KEY ("organizacao_id","inspecao_id") REFERENCES "public"."inspecao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "foto" ADD CONSTRAINT "foto_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "foto" ADD CONSTRAINT "foto_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_ronda_fk" FOREIGN KEY ("organizacao_id","ronda_id") REFERENCES "public"."ronda"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspecao" ADD CONSTRAINT "inspecao_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificativa" ADD CONSTRAINT "justificativa_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificativa" ADD CONSTRAINT "justificativa_ronda_fk" FOREIGN KEY ("organizacao_id","ronda_id") REFERENCES "public"."ronda"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificativa" ADD CONSTRAINT "justificativa_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nao_conformidade" ADD CONSTRAINT "nao_conformidade_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nao_conformidade" ADD CONSTRAINT "nc_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nc_andamento" ADD CONSTRAINT "nc_andamento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nc_andamento" ADD CONSTRAINT "nc_andamento_fk" FOREIGN KEY ("organizacao_id","nao_conformidade_id") REFERENCES "public"."nao_conformidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacao" ADD CONSTRAINT "programacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programacao" ADD CONSTRAINT "programacao_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda" ADD CONSTRAINT "ronda_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda" ADD CONSTRAINT "ronda_programacao_fk" FOREIGN KEY ("organizacao_id","programacao_id") REFERENCES "public"."programacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda" ADD CONSTRAINT "ronda_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" ADD CONSTRAINT "ronda_item_fechado_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" ADD CONSTRAINT "ronda_item_ronda_fk" FOREIGN KEY ("organizacao_id","ronda_id") REFERENCES "public"."ronda"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" ADD CONSTRAINT "ronda_item_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_pavimento" ADD CONSTRAINT "ronda_pavimento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_pavimento" ADD CONSTRAINT "ronda_pavimento_ronda_fk" FOREIGN KEY ("organizacao_id","ronda_id") REFERENCES "public"."ronda"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ronda_pavimento" ADD CONSTRAINT "ronda_pavimento_edificacao_fk" FOREIGN KEY ("organizacao_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "foto_solta_idx" ON "foto" USING btree ("organizacao_id","criado_em") WHERE usada_em is null and descartada_em is null;--> statement-breakpoint
CREATE UNIQUE INDEX "inspecao_valida_uq" ON "inspecao" USING btree ("organizacao_id","ronda_id","equipamento_id") WHERE substituida_por is null;--> statement-breakpoint
CREATE INDEX "inspecao_equipamento_idx" ON "inspecao" USING btree ("organizacao_id","equipamento_id","criado_em");--> statement-breakpoint
CREATE UNIQUE INDEX "justificativa_pendente_uq" ON "justificativa" USING btree ("organizacao_id","ronda_id","equipamento_id") WHERE situacao = 'pendente';--> statement-breakpoint
CREATE UNIQUE INDEX "nc_aberta_uq" ON "nao_conformidade" USING btree ("organizacao_id","equipamento_id","item_id") WHERE situacao <> 'concluida' and item_id is not null;--> statement-breakpoint
CREATE INDEX "nc_situacao_idx" ON "nao_conformidade" USING btree ("organizacao_id","situacao");--> statement-breakpoint
CREATE INDEX "nc_andamento_idx" ON "nc_andamento" USING btree ("organizacao_id","nao_conformidade_id");--> statement-breakpoint
CREATE UNIQUE INDEX "programacao_ativa_uq" ON "programacao" USING btree ("organizacao_id","unidade_id","tipo") WHERE parada_em is null;--> statement-breakpoint
CREATE INDEX "ronda_por_mes_idx" ON "ronda" USING btree ("organizacao_id","mes");--> statement-breakpoint
CREATE INDEX "ronda_item_equipamento_idx" ON "ronda_item_fechado" USING btree ("organizacao_id","equipamento_id");
--> statement-breakpoint
-- Isolamento por empresa, como nas demais tabelas.
--> statement-breakpoint
ALTER TABLE "programacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "programacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "programacao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ronda" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ronda" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ronda"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ronda_pavimento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ronda_pavimento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ronda_pavimento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ronda_item_fechado" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ronda_item_fechado"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "checklist" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "checklist" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "checklist"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "checklist_rascunho" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "checklist_rascunho" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "checklist_rascunho"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "inspecao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "inspecao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "inspecao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "foto" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "foto" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "foto"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "justificativa" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "justificativa" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "justificativa"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "nao_conformidade" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "nao_conformidade" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "nao_conformidade"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "nc_andamento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "nc_andamento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "nc_andamento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "falha_dispensada" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "falha_dispensada" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "falha_dispensada"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Nada se apaga.
REVOKE DELETE, TRUNCATE ON programacao, ronda, ronda_pavimento, ronda_item_fechado, checklist, checklist_rascunho, inspecao, foto, justificativa, nao_conformidade, nc_andamento, falha_dispensada FROM brigada_app;
--> statement-breakpoint
-- Versões publicadas, andamento e a lista do mês fechado só se acrescentam.
REVOKE UPDATE ON checklist, nc_andamento, ronda_item_fechado, falha_dispensada FROM brigada_app;
--> statement-breakpoint
-- Da inspeção salva só muda a marca de que outra a substituiu.
REVOKE UPDATE ON inspecao FROM brigada_app;
--> statement-breakpoint
GRANT UPDATE (substituida_por, motivo_da_substituicao) ON inspecao TO brigada_app;
