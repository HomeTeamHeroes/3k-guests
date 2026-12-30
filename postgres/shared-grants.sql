-- Replace klubi_runtime with one restricted runtime role per campus.
GRANT USAGE ON SCHEMA klubi TO klubi_runtime;
GRANT SELECT ON klubi.binding, klubi.auth, klubi.staff_grants TO klubi_runtime;
GRANT UPDATE(hash,salt,setup,setup_expires,mfa_step) ON klubi.auth TO klubi_runtime;
GRANT SELECT, INSERT, DELETE ON klubi.sessions, klubi.klubi_sessions TO klubi_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON klubi.login_limits, klubi.klubi_members TO klubi_runtime;
GRANT SELECT, INSERT ON klubi.coupon_uses TO klubi_runtime;
GRANT INSERT ON klubi.activity TO klubi_runtime;
GRANT UPDATE(lock_anchor) ON klubi.staff_grants, klubi.sessions TO klubi_runtime;
