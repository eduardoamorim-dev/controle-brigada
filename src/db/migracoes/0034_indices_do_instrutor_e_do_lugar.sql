-- Dois índices que começam pela empresa, para consultas que hoje leem linhas
-- de todas as empresas e descartam as dos outros. Não mudam dado nem regra.
--
-- Sem CONCURRENTLY: o migrador roda tudo numa transação, e CONCURRENTLY não
-- roda dentro de uma. Cada CREATE INDEX segura a tabela contra ESCRITA (não
-- contra leitura) enquanto monta o índice: medido com 300 mil linhas, cerca
-- de 0,2 s na atribuicao_cargo e menos de 0,1 s no treinamento.

-- A árvore da brigada, as pessoas de um lugar e "quem tem este cargo". Um
-- índice só serve as quatro consultas; outro, por cargo, foi medido e não
-- acrescenta.
CREATE INDEX "atribuicao_lugar_idx" ON "atribuicao_cargo" USING btree ("organizacao_id","unidade_id","edificacao_id");--> statement-breakpoint
-- "Esta pessoa é instrutora de algum treinamento?": o menu pergunta em toda
-- página, e a chave que esvazia o instrutor ao apagar um membro procura o
-- mesmo par. Parcial: treinamento sem instrutor da casa nunca é procurado.
CREATE INDEX "treinamento_instrutor_idx" ON "treinamento" USING btree ("organizacao_id","instrutor_id") WHERE "treinamento"."instrutor_id" IS NOT NULL;
