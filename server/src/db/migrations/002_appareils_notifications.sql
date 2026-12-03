-- Un appareil abonné garde un nom lisible, sa dernière activité et un état : désactivé, il reste listé mais ne reçoit rien.
ALTER TABLE push_subscriptions
  ADD COLUMN device_name text,
  ADD COLUMN last_seen_at timestamptz,
  ADD COLUMN enabled boolean NOT NULL DEFAULT true;
UPDATE push_subscriptions SET last_seen_at = created_at;
