-- Les scores « Pour vous » des semaines passées ne sont plus lus : seul le classement de la semaine la plus récente
-- de chaque compte est gardé. Ni catalog_games ni l'historique des prix ne sont touchés.
DELETE FROM account_scores s
WHERE s.week_start < (SELECT max(m.week_start) FROM account_scores m WHERE m.account_id = s.account_id);
