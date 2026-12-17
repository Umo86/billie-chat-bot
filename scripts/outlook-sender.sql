-- Optional setup on the isolated Billie database only, as its schema owner.
-- Grant SELECT, INSERT, UPDATE, DELETE on this table to the Billie runtime role.
CREATE TABLE IF NOT EXISTS billie.outlook_sender (
 id integer PRIMARY KEY CHECK (id = 1),
 credentials text NOT NULL
);
REVOKE ALL ON billie.outlook_sender FROM PUBLIC;
