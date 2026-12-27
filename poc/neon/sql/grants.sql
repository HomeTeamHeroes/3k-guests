-- The preview login starts as a non-owner with SELECT on this schema only.
GRANT USAGE ON SCHEMA pajulahti_poc TO pajulahti_demo;
GRANT SELECT ON ALL TABLES IN SCHEMA pajulahti_poc TO pajulahti_demo;
GRANT UPDATE (draft, version) ON pajulahti_poc.docs TO pajulahti_demo;
GRANT INSERT (doc, version, original), UPDATE (closed_version)
  ON pajulahti_poc.draft_snapshots TO pajulahti_demo;
