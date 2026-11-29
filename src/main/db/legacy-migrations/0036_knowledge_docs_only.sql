-- Product knowledge reads only Markdown docs at HEAD now (links come from
-- commits and trees, not code): the code and config files an earlier build
-- read, and every file read at a release tag, are never read again.

DELETE FROM knowledge_items
WHERE kind = 'git.file'
  AND NOT (
    id GLOB 'git:*#HEAD/*'
    AND (
      lower(id) GLOB '*.md'
      OR lower(id) GLOB '*.mdx'
      OR lower(id) GLOB '*.markdown'
    )
  );
