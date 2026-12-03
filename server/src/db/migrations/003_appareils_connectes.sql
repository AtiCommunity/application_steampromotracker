-- Les appareils connectés sont les sessions : elles portent un identifiant, un nom et leur dernière activité.
ALTER TABLE sessions
  ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  ADD COLUMN device_name text,
  ADD COLUMN last_seen_at timestamptz;
UPDATE sessions s SET device_name = p.device_name, last_seen_at = COALESCE(p.last_seen_at, s.created_at)
  FROM push_subscriptions p WHERE p.session_hash = s.token_hash;
UPDATE sessions SET last_seen_at = created_at WHERE last_seen_at IS NULL;
-- Message prêt pour un appareil dont l'envoi a échoué : repris toutes les heures jusqu'à retry_until.
ALTER TABLE push_subscriptions
  ADD COLUMN retry_payload text,
  ADD COLUMN retry_at timestamptz,
  ADD COLUMN retry_until timestamptz;
