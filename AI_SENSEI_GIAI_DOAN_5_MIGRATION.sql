-- Apply after AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql, once per database.
-- The JSON payload is server-owned and revalidated with current ownership at confirmation.
ALTER TABLE ai_action_proposals
    ADD COLUMN payload_json JSON DEFAULT NULL AFTER folder_name;
