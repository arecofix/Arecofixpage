\pset pager off
SELECT p.id, p.email, p.role, p.tenant_id, u.email AS auth_email
FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id
WHERE p.tenant_id='bba26ccd-59ce-471c-aac0-4c1f5513de3b'
  AND p.role IN ('admin','staff','tenant_owner','super_admin')
ORDER BY p.role, p.id LIMIT 10;
SELECT p.id, p.email, p.role, p.tenant_id, u.email AS auth_email
FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id
WHERE p.id IN ('147d8218-5720-4f4b-8b03-363a70ade514','c7259aab-db07-4648-bb11-acc543137af0');
