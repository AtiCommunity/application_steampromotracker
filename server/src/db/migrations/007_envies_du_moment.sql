-- Envies du moment : les étiquettes filtrées dans « Tout » (compte décompté dans le temps, 40 par compte au plus)
-- et les choix du compte sur les étiquettes détectées (épinglée ou retirée).
CREATE TABLE account_interests (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  tag_id int NOT NULL,
  weight real NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, tag_id)
);

CREATE TABLE account_tag_choices (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  tag_id int NOT NULL,
  choice text NOT NULL CHECK (choice IN ('pin', 'drop')),
  PRIMARY KEY (account_id, tag_id)
);
