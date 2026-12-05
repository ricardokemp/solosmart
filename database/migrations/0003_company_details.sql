-- Migração 0003 — detalhes da empresa
--
-- A tabela companies já possui (criadas pela 0001):
--   id, name, legal_name, tax_id, email, phone, status, created_at, updated_at
--
-- A coluna cnpj foi adicionada na primeira execução parcial desta migração.
-- Faltam apenas city e state_code.
--
-- SQLite não suporta ADD COLUMN IF NOT EXISTS. A idempotência é garantida
-- pelo PRAGMA table_info(companies) no apply-migrations.mjs.

ALTER TABLE companies ADD COLUMN city TEXT;
ALTER TABLE companies ADD COLUMN state_code TEXT;

CREATE INDEX IF NOT EXISTS idx_companies_cnpj ON companies(cnpj);