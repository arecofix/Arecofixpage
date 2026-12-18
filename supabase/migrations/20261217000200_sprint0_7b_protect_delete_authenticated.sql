-- Sprint 0.7b (T1 follow-up): real DELETE test without session_replication_role=replica.
--
-- Problem: storage.protect_delete() is a BEFORE DELETE FOR EACH STATEMENT trigger
-- on storage.objects that unconditionally raises unless storage.allow_delete_query
-- is 'true'. The previous T1 test disabled triggers with
-- session_replication_role=replica, so it never proved that an authenticated owner
-- can delete their own object while the trigger is active. In production, the
-- owner-scoped RLS DELETE policy (public_assets_delete_own) was dead letter.
--
-- Decision: keep the trigger for direct SQL / service-role protection, but allow
-- the `authenticated` database role to reach RLS. For that role, owner-scoped RLS
-- policies are the authorization boundary; RLS hides/denies non-owned rows and
-- the policy only permits owner/admin-tenant rows. anon and privileged roles
-- (service_role, supabase_admin, supabase_storage_admin, etc.) remain blocked
-- from direct DELETE unless storage.allow_delete_query='true' (Storage API).
--
-- Rollback (copy of function body before this migration):
--   CREATE OR REPLACE FUNCTION storage.protect_delete()
--   RETURNS trigger LANGUAGE plpgsql AS $function$
--   BEGIN
--       IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true' THEN
--           RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
--               USING HINT = 'This prevents accidental data loss from orphaned objects.',
--                     ERRCODE = '42501';
--       END IF;
--       RETURN NULL;
--   END;
--   $function$;

CREATE OR REPLACE FUNCTION storage.protect_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    -- Storage API deletes set storage.allow_delete_query=true for the statement.
    -- Direct SQL as `authenticated` is allowed through to RLS (owner/tenant
    -- scoped policies in storage.objects). Everything else stays fail-closed.
    IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true'
       AND current_user <> 'authenticated' THEN
        RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
            USING HINT = 'This prevents accidental data loss from orphaned objects.',
                  ERRCODE = '42501';
    END IF;
    RETURN NULL;
END;
$function$;

COMMENT ON FUNCTION storage.protect_delete() IS
  'Blocks direct DELETE except Storage API (storage.allow_delete_query=true) and authenticated role (subject to storage.objects RLS). Sprint 0.7b.';
