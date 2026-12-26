-- Os anunciantes: cadastro da PLATAFORMA, sem empresa. Só cria três tabelas, que
-- a aplicação não lê nem grava; quem grava são os comandos anunciantes:*, pela
-- conexão do dono. Pode ir antes ou depois do código novo: só os comandos usam.
CREATE TABLE "anunciante" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"razao_social" text NOT NULL,
	"cnpj" text NOT NULL,
	"site" text,
	"contato_nome" text,
	"telefone" text,
	"email_de_pedidos" text,
	"aceite_em" date,
	"ativo" boolean DEFAULT true NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anunciante_cnpj_uq" UNIQUE("cnpj"),
	CONSTRAINT "anunciante_cnpj_ck" CHECK ("anunciante"."cnpj" ~ '^[0-9A-Z]{12}[0-9]{2}$'),
	CONSTRAINT "anunciante_tamanhos_ck" CHECK (char_length("anunciante"."nome") BETWEEN 2 AND 80 AND char_length("anunciante"."razao_social") BETWEEN 2 AND 160 AND char_length("anunciante"."contato_nome") BETWEEN 2 AND 80 AND char_length("anunciante"."email_de_pedidos") BETWEEN 6 AND 254),
	CONSTRAINT "anunciante_site_ck" CHECK ("anunciante"."site" LIKE 'https://%' AND char_length("anunciante"."site") <= 200),
	CONSTRAINT "anunciante_telefone_ck" CHECK ("anunciante"."telefone" ~ '^[0-9]{10,13}$'),
	CONSTRAINT "anunciante_ativo_ck" CHECK (NOT "anunciante"."ativo" OR ("anunciante"."email_de_pedidos" IS NOT NULL AND "anunciante"."aceite_em" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "anunciante_area" (
	"anunciante_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	CONSTRAINT "anunciante_area_pk" PRIMARY KEY("anunciante_id","codigo"),
	CONSTRAINT "anunciante_area_ck" CHECK ("anunciante_area"."codigo" IN ('RO', 'AC', 'AM', 'RR', 'PA', 'AP', 'TO', 'MA', 'PI', 'CE', 'RN', 'PB', 'PE', 'AL', 'SE', 'BA', 'MG', 'ES', 'RJ', 'SP', 'PR', 'SC', 'RS', 'MS', 'MT', 'GO', 'DF') OR ("anunciante_area"."codigo" ~ '^[0-9]{7}$' AND left("anunciante_area"."codigo", 2) IN ('11', '12', '13', '14', '15', '16', '17', '21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '32', '33', '35', '41', '42', '43', '50', '51', '52', '53')))
);
--> statement-breakpoint
CREATE TABLE "anunciante_categoria" (
	"anunciante_id" uuid NOT NULL,
	"categoria" text NOT NULL,
	CONSTRAINT "anunciante_categoria_pk" PRIMARY KEY("anunciante_id","categoria"),
	CONSTRAINT "anunciante_categoria_ck" CHECK ("anunciante_categoria"."categoria" IN ('extintores', 'teste_hidrostatico', 'mangueiras_hidrantes', 'iluminacao_emergencia', 'sinalizacao', 'alarme_deteccao', 'portas_corta_fogo', 'treinamento_brigada', 'regularizacao', 'epi'))
);
--> statement-breakpoint
ALTER TABLE "anunciante_area" ADD CONSTRAINT "anunciante_area_anunciante_id_anunciante_id_fk" FOREIGN KEY ("anunciante_id") REFERENCES "public"."anunciante"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anunciante_categoria" ADD CONSTRAINT "anunciante_categoria_anunciante_id_anunciante_id_fk" FOREIGN KEY ("anunciante_id") REFERENCES "public"."anunciante"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Tabela nova nasce gravável pela aplicação (privilégio padrão, docker/init.sql).
-- Sai TUDO, pelo nome, e também o que vier por PUBLIC.
REVOKE ALL ON "anunciante", "anunciante_categoria", "anunciante_area" FROM brigada_app;--> statement-breakpoint
REVOKE ALL ON "anunciante", "anunciante_categoria", "anunciante_area" FROM PUBLIC;--> statement-breakpoint
-- A segunda tranca, se um dia alguém rodar um GRANT geral: isolamento LIGADO e
-- sem regra nenhuma, então quem não é o dono das tabelas não vê nem grava
-- linha. Sem FORCE, de propósito: o dono passa, mesmo não sendo superusuário.
ALTER TABLE "anunciante" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anunciante_categoria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anunciante_area" ENABLE ROW LEVEL SECURITY;
