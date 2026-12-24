CREATE TABLE "envio_de_equipamentos" (
	"organizacao_id" uuid NOT NULL,
	"chave" uuid NOT NULL,
	"ids" jsonb NOT NULL,
	"codigos" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "envio_de_equipamentos_organizacao_id_chave_pk" PRIMARY KEY("organizacao_id","chave")
);
--> statement-breakpoint
CREATE TABLE "equipamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"local_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"codigo" text NOT NULL,
	"codigo_chave" text NOT NULL,
	"codigo_ordem" text NOT NULL,
	"situacao" text DEFAULT 'em_uso' NOT NULL,
	"referencia" text,
	"observacao" text,
	"atributos" jsonb NOT NULL,
	"qr" text NOT NULL,
	"manutencao_desde" date,
	"manutencao_empresa" text,
	"retirado_em" date,
	"retirado_motivo" text,
	"retirado_observacao" text,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipamento_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "equipamento_codigo_uq" UNIQUE("organizacao_id","codigo_chave"),
	CONSTRAINT "equipamento_qr_uq" UNIQUE("qr"),
	CONSTRAINT "equipamento_tipo_ck" CHECK ("equipamento"."tipo" IN ('extintor','hidrante','iluminacao','sinalizacao','alarme','rota')),
	CONSTRAINT "equipamento_situacao_ck" CHECK ("equipamento"."situacao" IN ('em_uso','manutencao','retirado'))
);
--> statement-breakpoint
CREATE TABLE "equipamento_evento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"acao" text NOT NULL,
	"dados" jsonb,
	"ator_usuario_id" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prazo" (
	"organizacao_id" uuid NOT NULL,
	"equipamento_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"feito_em" date,
	"vence_em" date,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "prazo_equipamento_id_tipo_pk" PRIMARY KEY("equipamento_id","tipo")
);
--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" ADD CONSTRAINT "envio_de_equipamentos_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamento" ADD CONSTRAINT "equipamento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamento" ADD CONSTRAINT "equipamento_local_fk" FOREIGN KEY ("organizacao_id","edificacao_id","local_id") REFERENCES "public"."local"("organizacao_id","edificacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamento_evento" ADD CONSTRAINT "equipamento_evento_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamento_evento" ADD CONSTRAINT "equipamento_evento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prazo" ADD CONSTRAINT "prazo_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prazo" ADD CONSTRAINT "prazo_equipamento_fk" FOREIGN KEY ("organizacao_id","equipamento_id") REFERENCES "public"."equipamento"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "equipamento_tipo_idx" ON "equipamento" USING btree ("organizacao_id","tipo","codigo_ordem");--> statement-breakpoint
CREATE INDEX "equipamento_local_idx" ON "equipamento" USING btree ("organizacao_id","edificacao_id","local_id");--> statement-breakpoint
CREATE INDEX "equipamento_evento_idx" ON "equipamento_evento" USING btree ("organizacao_id","equipamento_id","criado_em");--> statement-breakpoint
CREATE INDEX "local_pai_idx" ON "local" USING btree ("pai_id");
--> statement-breakpoint
ALTER TABLE "equipamento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "equipamento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "equipamento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "prazo" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "prazo" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "prazo"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "equipamento_evento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "equipamento_evento" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "equipamento_evento"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "envio_de_equipamentos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "envio_de_equipamentos"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint

-- Nada se apaga: o que sai é retirado de uso. O histórico só se acrescenta.
REVOKE DELETE, TRUNCATE ON equipamento, prazo FROM brigada_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON equipamento_evento, envio_de_equipamentos FROM brigada_app;
