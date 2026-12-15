-- Postly: add indexes for public-schema foreign keys that lack a valid
-- non-partial B-tree index with the FK columns as their leading key columns.
-- Additive only: no rows, constraints, policies, or existing indexes are removed.
DO $$
DECLARE
  r record;
  v_cols text;
  v_idx text;
BEGIN
  FOR r IN
    SELECT c.conrelid, c.conname, c.conkey
    FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE c.contype = 'f'
      AND n.nspname = 'public'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND i.indisvalid
          AND i.indisready
          AND i.indpred IS NULL
          AND i.indexprs IS NULL
          AND i.indnkeyatts >= cardinality(c.conkey)
          AND (
            SELECT array_agg(k.attnum::smallint ORDER BY k.ord)
            FROM unnest(i.indkey::smallint[]) WITH ORDINALITY k(attnum, ord)
            WHERE k.ord <= cardinality(c.conkey)
          ) = c.conkey
      )
  LOOP
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY k.ord)
      INTO v_cols
    FROM unnest(r.conkey) WITH ORDINALITY k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = r.conrelid AND a.attnum = k.attnum;
    v_idx := replace(left('idx_' || (r.conrelid::regclass)::text || '_' || r.conname, 63), '.', '_');
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%s)', v_idx, r.conrelid::regclass, v_cols);
  END LOOP;
END $$;
