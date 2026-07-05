-- Row-Level Security defense-in-depth for society isolation (Tech Spec §4.2).
-- Even if application code forgets a WHERE clause, the database refuses to
-- return society rows to non-members. The app sets app.user_id per request
-- (see server/db/pool.js withUserContext / server/lib/auth.js).
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY society_read_isolation ON posts
FOR SELECT USING (
    visibility = 'public_radius'
    OR society_id IN (
        SELECT society_id FROM society_members
        WHERE user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND status = 'approved'
    )
);

-- Writes are always allowed at the RLS layer (author checks happen in the
-- service layer); RLS here exists specifically to guard SELECT leakage.
CREATE POLICY society_write_allowed ON posts
FOR INSERT WITH CHECK (true);

CREATE POLICY society_update_own ON posts
FOR UPDATE USING (author_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY society_delete_own ON posts
FOR DELETE USING (author_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
