-- DEPRECATED: Consolidated into:
--   1. Fresh databases:   backend/sql/schema.sql
--   2. Existing databases: backend/sql/migrations/001_phase2_stabilize.sql
--
-- Kept as a pointer to avoid breaking older setup instructions.
NOTIFY pgrst, 'reload schema';
