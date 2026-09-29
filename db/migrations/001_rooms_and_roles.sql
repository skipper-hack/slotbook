CREATE TABLE rooms (
  slug text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  floor text NOT NULL,
  capacity smallint NOT NULL CHECK (capacity > 0),
  amenities text[] NOT NULL
);

CREATE TABLE workspace_admins (
  user_id text PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE
);

INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES
  ('the-boardroom', 'The Boardroom', 'A shared table for workshops, presentations and team decisions.', 'Floor 2', 10, ARRAY['Display', 'Whiteboard']),
  ('the-nook', 'The Nook', 'A quieter room for project catch-ups and one-to-ones.', 'Floor 1', 4, ARRAY['Display', 'Video calls']),
  ('the-studio', 'The Studio', 'A flexible space for planning sessions and small group work.', 'Floor 3', 6, ARRAY['Whiteboard', 'Video calls']);
