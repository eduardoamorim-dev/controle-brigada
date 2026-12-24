CREATE INDEX "foto_inspecao_idx" ON "foto" USING btree ("organizacao_id","inspecao_id");--> statement-breakpoint
CREATE INDEX "foto_justificativa_idx" ON "foto" USING btree ("organizacao_id","justificativa_id");--> statement-breakpoint
CREATE INDEX "foto_nc_idx" ON "foto" USING btree ("organizacao_id","nao_conformidade_id");--> statement-breakpoint
CREATE INDEX "inspecao_ronda_idx" ON "inspecao" USING btree ("organizacao_id","ronda_id");--> statement-breakpoint
CREATE INDEX "justificativa_ronda_idx" ON "justificativa" USING btree ("organizacao_id","ronda_id");