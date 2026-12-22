#!/bin/sh
# Checks the database rules on a throwaway local Postgres. Needs DATABASE_URL pointing at a server
# where you may create databases. Never point it at your Supabase project.
set -e
cd "$(dirname "$0")"
for t in payments learning_and_certificates reminders; do
  psql "$DATABASE_URL/postgres" -q -c "drop database if exists t_$t" -c "create database t_$t"
  psql "$DATABASE_URL/t_$t" -q -v ON_ERROR_STOP=1 -f stub.sql -f ../schema.sql -f ../stage2.sql -f ../stage3.sql -f ../stage4.sql -f ../stage5.sql
  echo "== $t (errors marked 'expect' in the output are intended)"
  psql "$DATABASE_URL/t_$t" -f "$t.sql" 2>&1
done
