-- Renti con IA por tienda. Con FALSE no se manda nada a Anthropic: ni el chat ni «Renti te avisa».
-- ai_updated_at/ai_updated_by: cuándo y quién lo cambió (email o id de Clerk), como constancia.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ai_updated_at TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ai_updated_by TEXT;
