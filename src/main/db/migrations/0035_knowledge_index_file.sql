-- Product knowledge's index moved to its own file (db/knowledge-index.sql):
-- the copy an earlier build kept here goes, and the next run rebuilds it.

DROP TABLE IF EXISTS knowledge_concepts;
DROP TABLE IF EXISTS knowledge_concept_terms;
DROP TABLE IF EXISTS knowledge_passages;
DROP TABLE IF EXISTS knowledge_passage_search;
DROP TABLE IF EXISTS knowledge_mentions;
DROP TABLE IF EXISTS knowledge_statements;
DROP TABLE IF EXISTS knowledge_statement_concepts;
DROP TABLE IF EXISTS knowledge_code;
DROP TABLE IF EXISTS knowledge_code_concepts;
DROP TABLE IF EXISTS knowledge_runs;
