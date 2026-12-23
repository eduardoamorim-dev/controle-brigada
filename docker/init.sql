-- Dois usuários de banco: o dono roda as migrações; o da aplicação não é
-- superusuário e por isso obedece às regras de isolamento por empresa (RLS).
CREATE ROLE brigada_app LOGIN PASSWORD 'dev_app' NOSUPERUSER NOBYPASSRLS;
GRANT CONNECT ON DATABASE brigada TO brigada_app;
GRANT USAGE ON SCHEMA public TO brigada_app;
ALTER DEFAULT PRIVILEGES FOR ROLE brigada_dono IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO brigada_app;
ALTER DEFAULT PRIVILEGES FOR ROLE brigada_dono IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO brigada_app;
