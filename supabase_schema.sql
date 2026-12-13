-- Optional Supabase (PostgreSQL) reference schema.
-- Note: SQLAlchemy creates these tables automatically when DATABASE_URL points to Supabase!
-- Run this in Supabase SQL Editor only if you want pgvector enabled upfront for future vector indexing.

CREATE EXTENSION IF NOT EXISTS vector;

-- Tables are auto-created by FastAPI on first startup via app/database.py (Base.metadata.create_all).
-- Recommended Supabase Free Tier connection string format for DATABASE_URL:
-- postgresql+psycopg://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres
