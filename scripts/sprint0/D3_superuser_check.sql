\pset pager off
SELECT current_user AS current_user,
       session_user AS session_user,
       (SELECT usesuper FROM pg_user WHERE usename = current_user) AS is_superuser;
