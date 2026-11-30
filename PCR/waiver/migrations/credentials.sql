-- =====================================================================
--  Deposit Waiver Control Center — login credentials
--  Run AFTER SQL_001.sql in the Supabase SQL Editor.
--
--  ► CHANGE THE PASSWORDS BELOW BEFORE RUNNING.
--  Passwords are hashed with bcrypt here — plain text is never stored.
--  Re-running this file resets the listed users' passwords / roles.
--
--  Roles:
--    admin   – everything (sync reports, settings, case work)
--    manager – sync reports, settings, case work
--    agent   – case work only (WhatsApp, payment links, notes, claims)
-- =====================================================================

insert into dw.app_users (username, password_hash, full_name, role, is_active)
values
  ('admin',  extensions.crypt('Waiver@2026', extensions.gen_salt('bf', 10)), 'Administrator', 'admin',   true),
  ('agent1', extensions.crypt('Agent1@2026', extensions.gen_salt('bf', 10)), 'Collections Agent 1', 'agent', true)
on conflict (username) do update
  set password_hash   = excluded.password_hash,
      full_name       = excluded.full_name,
      role            = excluded.role,
      is_active       = excluded.is_active,
      failed_attempts = 0,
      locked_until    = null;

-- ---------------------------------------------------------------------
-- Handy snippets (uncomment to use)
-- ---------------------------------------------------------------------
-- Add another user:
-- insert into dw.app_users (username, password_hash, full_name, role)
-- values ('sara', extensions.crypt('ChangeMe#123', extensions.gen_salt('bf', 10)), 'Sara', 'manager');

-- Disable a user and sign them out everywhere:
-- update dw.app_users set is_active = false where username = 'agent1';
-- delete from dw.app_sessions where user_id = (select id from dw.app_users where username = 'agent1');

-- Unlock an account after too many failed attempts:
-- update dw.app_users set failed_attempts = 0, locked_until = null where username = 'admin';
