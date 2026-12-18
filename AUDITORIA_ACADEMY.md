# Auditoría profunda del módulo Academia (Arecofix)

**Fecha:** 2026-12-16
**Alcance:** `src/app/features/courses/**`, `src/app/public/cursos/**`, `src/app/admin/courses/**`, `src/app/instructor/**`, `src/app/core/services/{courses,academy-subscription,supabase-storage}.service.ts`, `server/routes/academy-subscription.routes.ts`, `server/routes/mercadopago.routes.ts`, `server/services/academy-*.ts`, `supabase/functions/generate-certificate/index.ts`, `supabase/migrations/2026121*`, `cloudflare/workers/r2-proxy/src/index.js`, y dump SQL post-remediación `docs/assets/db/schema_post_remediation_20261020.sql` + `policies_post_20261020.csv` + `all_permissive_policies.txt` + `residual_functions_definitions.txt` + `linter_post_20261020.csv`.
**Fuera de alcance:** `release-artifacts/**` (copias empaquetadas).

> **Advertencia de vigencia de fuentes SQL:** el dump `schema_post_remediation_20261020.sql` es del 2026-10-20. Las migraciones `20261211*`, `20261215*` y `20261216*` agregan/corrigEN objetos posteriores (p. ej. políticas de `academy_payment_proofs`, columnas `payment_plan_status`, `installment_amount`, RPCs de pagos). Donde el dump no permite confirmar un objeto, se indica explícitamente.

**Metodología:** 3 ciclos recursivos (mapeo → lectura profunda → trazado → hipótesis → verificación → hallazgos parciales → recursión). El ciclo 3 no arrojó hallazgos nuevos respecto del ciclo 2; se cierra la auditoría.

---

## 1. Resumen ejecutivo

### Veredicto

**NO APTO PARA PRODUCCIÓN.** El módulo Academia presenta fallas críticas de seguridad, integridad académica y legalidad que permiten emitir certificados sin aprobación docente, sin rendir examen (o rindiéndolo de forma fraudulenta), sin matrícula válida, y descargar certificados revocados. Además existen endpoints de servidor sin autenticación, un secreto de webhook hardcodeado, aislamiento multi-tenant roto en RLS y numerosos valores hardcodeados de negocio (precios, horas, cupones, UUID de admin, reseñas falsas).

### Respuesta directa al foco crítico

**¿El certificado se emite automáticamente o requiere aprobación del profesor?**
**Se emite automáticamente, sin aprobación docente y sin control real de examen.** La emisión está hardcodeada en la base de datos dentro de `public.mark_content_completed` (`residual_functions_definitions.txt:1412-1428`): cuando el alumno marca el 100% de los contenidos, la función hace `INSERT INTO public.course_certificates (tenant_id, course_id, email, student_name)` y devuelve `certificate_id`. El frontend invoca ese RPC directamente al tocar el botón "completado" de cada lección (`src/app/public/cursos/campus/student-campus-page.ts:634-670`). La aprobación manual del docente (`approveStudentAndGenerateCertificate` vía Edge Function `generate-certificate`) es una segunda vía paralela, pero no es requisito. No hay ninguna decisión de negocio documentada que autorice la emisión automática; por lo tanto se reporta como **BUG CRÍTICO** con impacto legal/académico (diplomas emitidos sin evaluación ni aval docente).

**¿Hay lógica hardcodeada?** Sí, de forma extensa y crítica: horas de certificado por nombre de curso, URL de verificación, número de registro `count+1`, precios y cuotas por coincidencia de texto en slug/título, UUID de administrador, secret de webhook, defaults de alumno/curso, planes de 30/7 días, reseñas y métricas falsas en la página pública, `GRACE_PERIOD_DAYS = 7` en frontend, etc. (ver sección 4).

### Top 5 hallazgos críticos

1. **Emisión automática de certificados sin aprobación docente ni examen obligatorio** (`mark_content_completed` inserta en `course_certificates`, `residual_functions_definitions.txt:1412-1428`; `submit_exam` lo invoca al aprobar, `residual:1621-1624`; frontend `student-campus-page.ts:634-670`).
2. **Edge Function `generate-certificate` sin autenticación** con `SERVICE_ROLE_KEY`, CORS `*`, datos del alumno/curso tomados del body y escritura directa en `course_certificates` + bucket público (`supabase/functions/generate-certificate/index.ts:6-9,17-31,178-210`).
3. **Webhook de Mercado Pago con secreto hardcodeado de fallback** (`server/routes/academy-subscription.routes.ts:371`), sin validar monto/moneda y activando suscripciones aunque no se registre el pago (`:406-527`).
4. **Bypass total del examen**: `submit_exam` acepta respuestas duplicadas/parciales sin validar contra el total de preguntas ni `max_attempts` (`residual_functions_definitions.txt:1600-1616`), y `get_exam_questions` no verifica fechas de desbloqueo (`:1127-1174`).
5. **RLS multi-tenant roto + exposición de PII**: `is_admin()` global en políticas de pagos/suscripciones/matrículas/certificados (`all_permissive_policies.txt:2,6,65,71`), y política pública de `course_certificates` que expone todas las columnas (email, DNI, user_id, pdf_url) de cualquier certificado válido (`policies_post_20261020.csv:73`), más descarga de PDF de certificados revocados (`schema_post:3378-3387`, `academy-subscription.routes.ts:624-658`).

---

## 2. Tabla de hallazgos

Severidades: 🔴 Crítica · 🟠 Alta · 🟡 Media · 🔵 Baja

| # | Sev | Hallazgo | Evidencia (`archivo:línea`) | Impacto | Refactor sugerido | Test requerido |
|---|-----|----------|-----------------------------|---------|-------------------|----------------|
| 1 | 🔴 | Emisión automática de certificado al completar contenidos, sin aprobación docente ni examen | `docs/assets/db/residual_functions_definitions.txt:1412-1428` (`mark_content_completed` inserta en `course_certificates`); `residual:1621-1624` (`submit_exam` llama a `mark_content_completed`); `src/app/public/cursos/campus/student-campus-page.ts:634-670` | Diplomas emitidos sin evaluación ni aval docente; fraude académico; riesgo legal | Eliminar el INSERT de `mark_content_completed`; estados de certificado `pending_approval/approved/issued`; RPC separado `request_certificate` y aprobación docente/admin con auditoría | SQL/pgTAP: completar 100% no crea certificado; RPC de aprobación exige rol docente del curso; E2E campus: 100% muestra "pendiente de aprobación" |
| 2 | 🔴 | Bypass de examen: respuestas duplicadas, sin validar cantidad, intentos, tiempo ni desbloqueo | `residual:1600-1616` (`submit_exam` itera `p_answers` sin unicidad vs `v_total_questions`); `residual:1127-1174` (`get_exam_questions` sin `unlock_date` ni estado de membresía); `student-campus-page.ts` (timer/answers en cliente/localStorage) | Aprobar cualquier examen enviando la misma pregunta con índices 0..N; intentos ilimitados | Validar en servidor: `DISTINCT question_id`, obligatoriedad de todas, `max_attempts`, `attempt_started_at`/`expires_at` server-side, `unlock_date` y matrícula activa; tabla de intentos con `user_id` y score calculado server-side | SQL: envío duplicado → error; envío incompleto → error; intento 2 tras `max_attempts` → error; preguntas de módulo bloqueado → 0 filas |
| 3 | 🔴 | Edge Function `generate-certificate` sin autenticación, con service role y datos del body | `supabase/functions/generate-certificate/index.ts:6-9` (CORS `*`), `:17-31` (body sin JWT, service key), `:178-210` (upload público + insert directo), `:39` URL hardcodeada, `:91-95` horas hardcodeadas, `:81-89` `count+1` | Cualquiera con la URL emite certificados a nombre de cualquiera y sube PDFs sobrescribiendo (`upsert:true` línea 185) | Eliminar la función o exigir JWT + rol docente/admin con scoping de tenant; verificar matrícula/aprobación; no exponer service role en endpoint público; subir a bucket privado y firmar URLs | Integración: POST anónimo → 401; POST alumno → 403; POST docente de otro tenant → 403; verificar horas desde DB (`courses.hours_*`) |
| 4 | 🔴 | Certificados revocados siguen siendo consultables y descargables en PDF | `schema_post:3378-3387` (`get_public_certificate_data` devuelve `success:true` y `pdf_url` para `status='revoked'`); `server/routes/academy-subscription.routes.ts:624-658` (endpoint PDF no chequea `is_valid`/`status`); `src/app/public/cursos/certificate/certificate-page.component.ts:92` | Certificado revocado conserva apariencia de validez; el PDF público persiste en bucket público | Endpoint PDF debe exigir `is_valid===true` (404/410 si revocado); RPC público no debe devolver `pdf_url` ni `success:true` para revocados; borrar/mover PDF al revocar | Cypress/API: revocar certificado → `GET /pdf` 404; RPC devuelve `status:'revoked', is_valid:false`; validación UI muestra inválido |
| 5 | 🔴 | Webhook Mercado Pago con secreto hardcodeado de fallback | `server/routes/academy-subscription.routes.ts:371` (`getMpWebhookSecret() \|\| 'arecofix_academy_wh_secret_2026'`); `:378` verificación HMAC | Si falta `MP_WEBHOOK_SECRET`, cualquiera firma y activa suscripciones/pagos | Fail-closed: rechazar 500/401 si no hay secreto configurado; rotar secreto actual; agregar test de firma inválida | Unit: sin env var → rechazo; firma con `'arecofix_academy_wh_secret_2026'` → 401 |
| 6 | 🔴 | Webhook Academia no valida monto/moneda, no verifica INSERT de pago y no es idempotente en transición pending→approved | `academy-subscription.routes.ts:406-527` (sin `currency_id`/monto vs plan; `:462-479` ignora resultado del INSERT; `:431-442` idempotencia por `mp_payment_id+status`, `:431` contra UNIQUE sin `on_conflict`), `:482-504` activa suscripción aunque falle el registro, `:483-484` default 30/7 días | Suscripción activa sin pago registrado o con monto arbitrario; duplicados/errores 409 en transiciones; usuarios gratuitos | Procesar en transacción/RPC `process_academy_payment_webhook` con `SELECT ... FOR UPDATE` sobre pago/preferencia; validar `currency_id` y monto contra plan/amount pactado; idempotency key `mp_payment_id` únicos; activar solo tras pago persistido | Integración: pago con monto menor → rechazado; webhook duplicado → 200 idempotente sin duplicar; fallo de insert → no activa |
| 7 | 🟠 | `/api/academy/subscribe` sin autenticación; confía en `userId/payerEmail/payerName` del body | `academy-subscription.routes.ts:172-263` (sin middleware auth; `:224-233` PATCH de suscripción por id del body con service key) | Modificar plan/suscripción de otro usuario, iniciar checkout con identidad ajena, suplantación | Exigir JWT (`requireUserAuth`) y derivar `userId`/email del token; validar ownership de suscripción | API: body con otro `userId` → 403; usuario B modifica suscripción de A → 403 |
| 8 | 🟠 | Endpoint cron de gracia sin autenticación | `academy-subscription.routes.ts:534-579` (`POST /notifications/cron-grace-period`, RPC service role + envío de emails) | Cualquiera dispara notificaciones masivas/abuso de costo de email y cambios de estado | Proteger con secreto de cron (`CRON_SECRET` header) o solo red interna; rate limit | API: sin header → 401; con secreto → 200 |
| 9 | 🟠 | Endpoints admin de certificados con autorización global sin tenant, sin validar progreso/matrícula e insert que omite `tenant_id` NOT NULL | `academy-subscription.routes.ts:83-165` (`requireAdminAuth` solo rol), `:669-720` (`/issue` sin chequeo de tenant/progreso; `:683,704-705` defaults hardcodeados; `:700-708` INSERT sin `tenant_id`), `:753-772` (`GET /certificates` sin filtro), `:778-843` (fallback PATCH directo) | Admin/staff de un tenant emite/lista certificados de otro; funcionalidad probablemente rota (500 por `tenant_id`); certificados con datos por defecto | Scoping por `tenant_id` en todas las queries; verificar matrícula confirmada + aprobación; exigir `studentEmail` válido; derivar `tenant_id` del admin; eliminar fallback directo | API: admin tenant A intenta emitir curso tenant B → 404; issue sin progreso → 400; INSERT incluye `tenant_id` |
| 10 | 🟠 | Hardcodes de negocio en admin de suscripciones: precios/cuotas por nombre de curso y UUID de admin | `src/app/admin/courses/subscriptions/admin-academy-subscriptions-page.ts:242-259` (`carrera`→720000/6, `android`→270000/3, default `sale_price*6`), `:129` (`enrollPrice=120000`), `:297,384` UUID `'9da10a3a-e000-4a5e-8671-4f4c55266dbe'`, `:420` `720000` | Precios incorrectos según curso; cobros erróneos; trazabilidad atribuida a usuario inexistente/hardcodeado | Mover planes/precios a tabla `academy_plans`/configuración por curso; prohibir UUID fijo; validar monto contra catálogo | Unit: precio viene de DB; fallback sin `currentProfile` lanza error en vez de UUID fijo |
| 11 | 🟠 | CSV export sin escape de comillas ni neutralización de fórmulas | `admin-academy-subscriptions-page.ts:478-511` | CSV/Formula Injection (=, +, -, @) al abrir export en Excel/Sheets; corrupción de columnas | Función `escapeCsvCell`: prefijar `'` a celdas que inician con `= + - @`, duplicar comillas y envolver | Unit: celda `=CMD()` → `"'=CMD()"`; comillas escapadas |
| 12 | 🟠 | RLS cross-tenant por `is_admin()` global | `docs/assets/db/schema_post_remediation_20261020.sql:4149-4159` (`is_admin()` sin tenant); `all_permissive_policies.txt:2,4,6,65,71,92,112` (políticas `ALL` con `is_admin() OR is_super_admin()` sobre `academy_payments`, `academy_plans`, `academy_subscriptions`, `course_certificates`, `course_enrollments`, `course_exam_questions`, `course_modules`); `:74-111` (exam/lessons con EXISTS por rol sin tenant) | Staff/tenant_owner/admin de un tenant lee/modifica/borra pagos, suscripciones, matrículas, certificados y exámenes de otros tenants vía PostgREST | Reemplazar `is_admin()` por `is_admin_of_tenant(tenant_id)` en todas las políticas del módulo; unificar patrón RLS tenant-scoped; agregar `tenant_id` a todas las tablas del módulo y verificar con tests RLS | Suite RLS: usuario admin tenant A no puede SELECT/UPDATE/DELETE filas de tenant B en cada tabla; alumno nunca ve exámenes/respuestas |
| 13 | 🟠 | `course_certificates_public_verify` expone PII de todos los certificados válidos | `policies_post_20261020.csv:73` (`TO anon,authenticated USING (status='valid' AND id IS NOT NULL)`); `all_permissive_policies.txt:70`; `schema_post:8493-8505` (columnas `email`, `student_dni`, `user_id`, `tenant_id`, `pdf_url`) | Cualquier anónimo con PostgREST puede listar certificados válidos y cosechar PII (emails, DNI, user_id) | Reemplazar SELECT público por RPC `get_public_certificate_data(p_cert_id)` `SECURITY DEFINER` que devuelva solo campos no sensibles; eliminar policy pública de SELECT | RLS test: `anon` SELECT directo a `course_certificates` → 0 filas/permiso denegado; RPC solo devuelve nombre/curso/fecha/estado |
| 14 | 🟠 | Storage abierto: cualquier authenticated sube/sobrescribe/borra en `academy_certificates` y `public-assets`; anon sube comprobantes a `public-assets` | `schema_post:17959-17987` (policies `Authenticated Uploads/Updates` sin ownership ni path), `:18043` (invitados suben a `%/payment-proofs/%`), `storage_buckets_pre_20261020.csv:2,9` (buckets públicos) | Cualquier usuario logueado sobrescribe el PDF de cualquier certificado o la plantilla; anon inyecta archivos en bucket público | Buckets privados; policies por path `${tenant_id}/${user_id}/...` y rol; allowlist MIME/tamaño; eliminar policy de invitados | Test storage RLS: usuario B no puede update/delete objeto de A; anon upload → 403 |
| 15 | 🟠 | `check_and_update_membership_status(p_user_id)` IDOR | `residual_functions_definitions.txt:215-301` (`SECURITY DEFINER`, acepta `p_user_id` arbitrario sin `auth.uid()=p_user_id`) | Enumerar plan/estado/expiración de otro usuario y mutar su estado | Hacer que la función use siempre `auth.uid()` (o validar igualdad salvo service_role); devolver solo boolean/estado propio | SQL: usuario A llama con id B → error/permiso; devuelve solo datos propios |
| 16 | 🟡 | Hardcodes de horas/URL/registro en Edge Function | `supabase/functions/generate-certificate/index.ts:39` (`https://arecofix.com.ar/...`), `:81-89` (`count+1` registro), `:91-95` (24/20/32 hs por nombre) | Certificados con carga horaria falsa; URLs rotas en otro entorno; números duplicados por concurrencia | Leer horas de `courses.hours_content/practice`; URL desde env; secuencia DB `certificate_registry_seq` por tenant | Test: curso con 12 hs emite 12; dos emisiones concurrentes no repiten número |
| 17 | 🟡 | Hardcodes/fake data en página pública de curso | `src/app/public/cursos/course-detail/course-detail.component.ts:75-150,202-203,210,214,220-225,233-237,302-324` (reseñas y rating 5/120 hardcodeados, reseñas falsas, comentarios solo en memoria) | Publicidad engañosa (reseñas inexistentes), pérdida de comentarios | Cargar reseñas reales desde tabla con moderación; mostrar 0/“sin reseñas” si no hay datos; eliminar comentarios si no persiste | Unit: sin reseñas en DB → lista vacía y rating vacío; `submitComment` persiste o deshabilita |
| 18 | 🟡 | Importación de pagos NO ENCONTRADA | Búsqueda en `src/app/{admin,public,features}/courses`, `server/`, `Back-End/`, `scripts/` sin CSV/XLSX/bancaria de pagos (solo registro manual `RegisterAcademyPaymentUseCase` y `register_academy_payment`/`void_academy_payment`) | Funcionalidad del checklist inexistente; carga manual propensa a error | Implementar importación server-side con validación de duplicados, montos, tenant y auditoría (o documentar ausencia) | Test de importación: fila inválida reportada, duplicado rechazado |
| 19 | 🟡 | Cancelación de suscripción por el alumno NO ENCONTRADA | Sin flujo de baja en `src/app/public/cursos/**`, `server/**` ni `admin/courses/**` (solo admin `suspendSubscription`/`forceRenewSubscription`, `academy-subscription.service.ts:188-222`, y estados `cancelled` en UI) | Alumno no puede darse de baja; posible incumplimiento de derecho de arrepentimiento/consumidor | Endpoint autenticado `POST /api/academy/subscription/cancel` con regla de negocio (fin de período), cancelación de preapproval MP y auditoría | E2E: alumno cancela → estado `cancelled` al vencimiento; no puede reactivar sin pago |
| 20 | 🟡 | Inscripción de alumno sin verificación de curso gratis/activo y estados de inscripción inconsistentes con CHECK | `src/app/core/services/courses.service.ts:189` (INSERT `admin_notifications` con columnas de vista, funciona vía trigger INSTEAD OF), `:231` filtra `in_progress/completed`; `schema_post:8525` CHECK solo permite `pending/confirmed/rejected`; `student-campus-page.ts:406` filtra `confirmed/in_progress/completed` | Si se persiste `in_progress/completed/cancelled` falla CHECK; `academy_payment_proofs` INSERT sin `tenant_id` (`student-my-courses-page.ts:764-773`) puede violar policy `tenant_id = get_my_tenant()` si no hay default | Definir máquina de estados única (SQL CHECK/ENUM + enum TS); agregar `tenant_id` en el INSERT de comprobante; validar `is_active`/precio 0 en inscripción | SQL test CHECK acepta estados canónicos; INSERT de comprobante con `tenant_id` pasa policy |
| 21 | 🟡 | `getCourseProgress` mezcla progreso entre alumnos para staff/admin y falla con múltiples certificados | `courses.service.ts:541-587` (consulta `course_progress` sin filtro de usuario/email, confía en RLS; `certQuery.maybeSingle()`), `all_permissive_policies.txt:127` (policy solo `user_id=uid`, rompe filas legacy `user_id NULL`) | Progreso incorrecto en aula para staff/ex-alumnos por email; error de query si hay >1 certificado | RPC `get_my_course_progress(course_id)` con `auth.uid()`/email del JWT; `ORDER BY issued_at DESC LIMIT 1` o `limit(1)` | SQL/Unit: usuario con 2 certificados no rompe; staff ve progreso propio y no ajeno |
| 22 | 🟡 | Uploads sin validación real de MIME/magic bytes/tamaño en servidor | `cloudflare/workers/r2-proxy/src/index.js:244-290` (`contentType` del cliente sin allowlist), `src/app/admin/courses/materials/admin-course-materials-page.ts:250-301` (solo extensión/tamaño en cliente), `course-builder.component.ts:217-319` (sin validación) | Subida de HTML/SVG/ejecutables a bucket público → XSS/stored malware | Validar en Worker: allowlist MIME, magic bytes, tamaño máximo, extensión coherente; servir con `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff` | Test Worker: `.html` con type `image/png` rechazado; archivo > límite rechazado |
| 23 | 🟡 | RPCs admin de certificados sin auditoría real y con `v_is_admin := true` si `auth.uid()` es NULL | `residual_functions_definitions.txt:67-180` (`admin_revoke_certificate`/`admin_reactivate_certificate` sin filtro tenant; `reason` a `admin_notifications` en try/catch silencioso, `:152-171`; `v_is_admin` con uid nulo) | Revocaciones/reactivaciones cross-tenant sin trazabilidad | Exigir `auth.uid()` no nulo y rol con tenant; insertar en `audit_logs` con `changed_by/tenant_id/course_id/record_id`; eliminar catch silencioso | SQL: revoke sin uid falla; fila en `audit_logs` creada; tenant ajeno no afectado |
| 24 | 🟡 | Guards/rutas y aprobación de cursos inconsistentes | `src/app/admin/admin.routes.ts:94-96` (cursos sin `moduleGuard`), `src/app/admin/courses/admin-course-form-page.ts:271-281` (guarda `status` solo en review), `src/app/admin/courses/review/admin-course-review.component.ts:99-100` (filtra `PENDING`), `src/app/features/courses/application/usecases/submit-course-proposal.usecase.ts:29-44` (`author_id` en INSERT; policies `all_permissive:128-131` exigen `instructor_id=uid OR is_admin` → propuesta de usuario común falla), `src/app/core/guards/instructor.guard.ts:17-23,34-48` (SSR true; bypass localStorage solo fuera de prod) | Propuestas de instructores no-admin pueden ser rechazadas por RLS; aprobación no cambia `status` a APPROVED si se usa botón rápido | Alinear columna de autoría y policies (`author_id` o `instructor_id`); usar una única transición de estados; test RLS de propuesta | RLS/Cypress: instructor envía propuesta → insert permitido; admin aprueba → `status='APPROVED', is_active=true` |
| 25 | 🟡 | Métrica de ingresos engañosa y columnas no verificables en dump | `src/app/admin/courses/admin-courses-page.ts:74-79` (suma `price` de cursos activos como "ingreso mensual"), `:94-121` (usa `installment_amount`, `payment_plan_status` ausentes del dump 2026-10-20) | Decisiones basadas en ingreso falso; posible error de carga si migración no aplicada | Calcular ingresos desde `academy_payments` aprobados del período; verificar migraciones aplicadas | Unit: métrica suma pagos aprobados, no precios de catálogo |
| 26 | 🟡 | Edge/RLS: `course_lessons_select_policy` permite anon/auth ver contenidos de módulos desbloqueados de cursos activos, incluido examen sin matrícula si `unlock_date` vencido o nulo | `all_permissive_policies.txt:103-111` (EXISTS `course_enrollments` con status confirmed o author; una rama usa `status='confirmed'` pero también `is_admin()` global); `get_exam_questions` sin control de membresía | Fuga de material pago y preguntas de examen | Restringir SELECT de `course_lessons`/contenidos a matrícula vigente o rol docente del tenant; separar preguntas de examen en tabla sin SELECT directo | RLS test: usuario sin matrícula → 0 filas de lessons/exam questions |
| 27 | 🔵 | `rate`/límites y SSR de autenticación | `src/app/core/guards/auth.guard.ts:17-19`, `module.guard.ts:48-50`, `instructor.guard.ts:17-19` (SSR devuelve true) | Rutas protegidas renderizadas en SSR sin sesión (datos sensibles dependen de RLS) | Mantener SSR seguro por RLS y mover redirects a guards de plataforma/cliente | E2E SSR: request sin cookie a `/admin/courses` no filtra datos |

---

## 3. Diagrama ASCII del flujo real del certificado

```
                           ┌───────────────────────────────────────────────┐
                           │                 ALUMNO (aula)                 │
                           │  student-campus-page.ts (Angular)             │
                           └───────────────┬───────────────────────────────┘
                                           │
          ┌────────────────────────────────┼────────────────────────────────────────┐
          │ VÍA A (AUTOMÁTICA - BUG CRÍTICO)                                        │ VÍA B (MANUAL / DOCENTE)               │
          ▼                                ▼                                        ▼                                        │
 Botón "Completar"               Botón "Enviar examen"                 Docente en /instructor/students                     │
 markContentAsCompleted()        submitExam()                           (course-students.page.ts)                           │
 student-campus-page.ts:634      student-campus-page.ts                 approve-student-modal                               │
          │                                │                                        │                                        │
          ▼                                ▼                                        ▼                                        │
 supabase.rpc(                   supabase.rpc(                           Invoca RPC/certificado manual o                    │
 'mark_content_completed',        'submit_exam', p_answers)             approveStudentAndGenerateCertificate                 │
 p_content_id)                           │                               (Posible vía: CertificatesService)                 │
          │                                ├─ submit_exam itera p_answers                   │                                  │
          │                                │  SIN validar unicidad/oxig total                  │                                  │
          │                                │  (:1600-1616)                                      │                                  │
          │                                ▼                                                    ▼                                  │
          │                       get_exam_questions                                  Edge Function 'generate-certificate'    │
          │                       (sin unlock_date/membresía)                        supabase/functions/generate-certificate│
          │                       (:1127-1174)                                       SIN AUTH + SERVICE_ROLE + CORS *       │
          │                                │                                        body: courseId/studentName/email/...  │
          │                                │                                        horas hardcodeadas, count+1, URL fija │
          │                                │                                        (:6-9,17-31,81-95,178-210)             │
          │                                │                                        INSERT course_certificates             │
          │                                │                                        + upload PDF a bucket público          │
          │                                │                                        (upsert:true, línea 185)               │
          ▼                                ▼                                                    │                                  │
 ┌─────────────────────────────────────────────────────────────────────────────────────────▼──────────────────────────────┐
 │  PostgreSQL: public.mark_content_completed (SECURITY DEFINER, residual:1362-1428)                                      │
 │  1. Verifica matrícula 'confirmed' (o admin/staff)                                                                     │
 │  2. Marca contenido completado en course_progress (user_id)                                                            │
 │  3. Si completed_contents >= total_contents (y > 0):                                                                   │
 │        INSERT INTO public.course_certificates (tenant_id, course_id, email, student_name)   ◄── SIN aprobación docente │
 │        (sin exigir examen, sin validar unlock_date ni secuencia)                                                       │
 │  4. Devuelve { progress, certificate_id }                                                                              │
 └───────────────────────────────────────────────────┬────────────────────────────────────────────────────────────────────┘
                                                     │
                                                     ▼
                                   course_certificates (status DEFAULT 'valid')
                                                     │
              ┌──────────────────────────────────────┼──────────────────────────────────────┐
              ▼                                      ▼                                      ▼
 Alumno ve certificate_id              GET /api/academy/certificates/:id/pdf        Validación pública
 (progressPercent = 100)              academy-subscription.routes.ts:624-658        /academy/verify/:id
              │                          llama get_public_certificate_data          certificate-validation.page.ts
              ▼                          (schema_post:3344-3390)                     RPC get_public_certificate_data
 certificate-page.component.ts:92        NO chequea status===valid                    devuelve status/is_valid
 getCertificate() SELECT directo         genera PDF aunque esté revoked               (pero RPC devuelve success:true
 (courses.service.ts:602-616)            (pdf_url público persiste)                   y pdf_url también para revocados)
              │                                      │                                      │
              └──────────────────────────────────────┴──────────────────────────────────────┘

  VÍA C (fuera del aula, rota/insegura):
  POST /api/academy/certificates/issue (requireAdminAuth solo rol, :669-720)
    → inserta course_certificates SIN tenant_id (NOT NULL, schema_post:8495) → probable 500
    → defaults 'alumno@arecofix.com.ar' / 'Alumno Arecofix' / 'Curso de Academia'
    → no valida progreso 100% ni matrícula; admin de cualquier tenant.
```

---

## 4. Código hardcodeado (inventario)

| Ubicación | Valor hardcodeado | Riesgo |
|-----------|-------------------|--------|
| `supabase/functions/generate-certificate/index.ts:91-95` | Horas por nombre de curso: `barber`→24, `soldadura`→20, default 32 | 🔴 Diploma con carga horaria falsa |
| `generate-certificate/index.ts:39` | `https://arecofix.com.ar/academy/certificado/${certificateId}` | 🔴 URL fija (entornos no-prod rompen QR) |
| `generate-certificate/index.ts:81-89` | Número de registro = `count(*) + 1` por tenant | 🔴 Duplicados por concurrencia; borrar un cert reutiliza número |
| `generate-certificate/index.ts:6-9,30` | CORS `*` + `SUPABASE_SERVICE_ROLE_KEY` | 🔴 Endpoint público privilegiado |
| `server/routes/academy-subscription.routes.ts:371` | Fallback secreto webhook `'arecofix_academy_wh_secret_2026'` | 🔴 Falsificación de webhooks |
| `server/routes/academy-subscription.routes.ts:483-484` | Default 30 días / 7 gracia si falta plan | 🟠 Suscripción gratuita |
| `server/routes/academy-subscription.routes.ts:683,704-705` | `'Curso de Academia'`, `'alumno@arecofix.com.ar'`, `'Alumno Arecofix'` | 🟠 Certificados con identidad falsa |
| `src/app/admin/courses/subscriptions/admin-academy-subscriptions-page.ts:242-259` | `carrera`→720000/6 cuotas, `android`→270000/3, default `sale_price*6` | 🔴 Precios por coincidencia de texto |
| `admin-academy-subscriptions-page.ts:129,420` | `enrollPrice = 120000`, reset a `720000` | 🔴 Precio de matrícula fijo |
| `admin-academy-subscriptions-page.ts:297,384` | UUID admin `'9da10a3a-e000-4a5e-8671-4f4c55266dbe'` | 🔴 Trazabilidad hardcodeada |
| `src/app/admin/courses/admin-courses-page.ts:74-79` | "Ingreso mensual" = suma de `price` de cursos activos | 🟠 Métrica engañosa |
| `src/app/public/cursos/course-detail/course-detail.component.ts:104-150,202-203,210,214,220-225,233-237` | Rating 5.0, 120 reseñas, 3 reseñas ficticias, textos/avatares/fallbacks fijos | 🟠 Publicidad engañosa / datos falsos |
| `src/app/public/cursos/campus/student-campus-page.ts:40-42,230` | Imagen default, máx. bloques/longitud, "Certificado digital con validación QR" | 🔵 Menor |
| `src/app/features/courses/domain/services/enrollment-status.calculator.ts:8` | `GRACE_PERIOD_DAYS = 7` (regla de negocio en cliente) | 🟡 Debe venir de plan/config DB |
| `src/app/features/courses/domain/entities/*` / `enrollment-status.calculator.ts` | Estados (`pending_payment`, `active`, `grace_period`, `suspended`, `cancelled`, `scholarship`, `completed`) vs CHECK SQL solo `pending/confirmed/rejected` | 🟡 Inconsistencia de dominio |
| `src/app/core/guards/instructor.guard.ts:21-23` | `localStorage.getItem('cypress-test') === 'true'` (solo `!production`) | 🔵 Riesgo si se despliega build no-prod |
| `admin-academy-subscriptions-page.ts:478-511` | Export CSV sin escape ni neutralización de fórmulas | 🟠 CSV/Formula injection |
| SQL `mark_content_completed` (`residual:1412-1428`) | Emisión automática de certificado si 100% contenidos (regla de negocio hardcodeada en plpgsql) | 🔴 Emisión sin aprobación docente |

---

## 5. Refactor propuesto (SOLID / DRY / KISS) y tests

### 5.1 Principios aplicados

- **SRP:** separar autenticación/autorización, reglas académicas (progreso/examen/aprobación), emisión de certificado, generación de PDF y persistencia.
- **OCP:** eliminar `if (nombre.includes('barber'))` y `if (slug.includes('carrera'))`; usar configuración/tabla (`courses.hours_content`, `academy_plans`).
- **DIP:** repositorios/interfaces para certificados, pagos y suscripciones; los controladores Express no hablan PostgREST con service role directamente.
- **DRY:** una única función SQL/RPC de verificación de acceso/matrícula reutilizada por contenidos, exámenes, progreso y certificados; una única calculadora de estado efectivo (SQL como fuente de verdad, replica TS solo para UI).
- **KISS:** transacciones SQL atómicas para webhook/emisión; sin fallbacks mágicos ni secretos por defecto.

### 5.2 Refactor #1 — Certificado con aprobación docente (SQL + Edge)

**Antes** (`residual_functions_definitions.txt:1412-1428`):
```sql
IF v_completed_contents >= v_total_contents AND v_total_contents > 0 THEN
  INSERT INTO public.course_certificates (tenant_id, course_id, email, student_name)
  VALUES (...) RETURNING id INTO v_cert_id;
END IF;
```
**Después:**
```sql
-- mark_content_completed SOLO marca progreso y devuelve { progress, ready_for_approval }
-- No inserta en course_certificates.

CREATE OR REPLACE FUNCTION public.approve_course_completion(
  p_enrollment_id uuid,
  p_feedback text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_enrollment public.course_enrollments;
  v_course public.courses;
  v_cert_id uuid;
BEGIN
  SELECT * INTO v_enrollment FROM public.course_enrollments WHERE id = p_enrollment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Matrícula inexistente'; END IF;
  SELECT * INTO v_course FROM public.courses WHERE id = v_enrollment.course_id;
  -- Autorización: docente del curso o admin del MISMO tenant
  IF NOT (
    v_course.author_id = auth.uid()
    OR v_course.instructor_id = auth.uid()
    OR public.is_admin_of_tenant(v_enrollment.tenant_id)
  ) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  IF v_enrollment.status NOT IN ('confirmed','in_progress','completed') THEN
    RAISE EXCEPTION 'Matrícula no activa';
  END IF;
  -- Debe tener 100% contenidos Y exámenes aprobados (si existen)
  IF NOT public.enrollment_meets_requirements(p_enrollment_id) THEN
    RAISE EXCEPTION 'El alumno no completó todos los requisitos';
  END IF;
  INSERT INTO public.course_certificates (tenant_id, course_id, user_id, email, student_name, status)
  SELECT v_enrollment.tenant_id, v_enrollment.course_id, v_enrollment.user_id,
         v_enrollment.email, v_enrollment.full_name, 'valid'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.course_certificates
    WHERE course_id = v_enrollment.course_id
      AND (user_id = v_enrollment.user_id OR lower(email) = lower(v_enrollment.email))
  )
  RETURNING id INTO v_cert_id;
  INSERT INTO public.audit_logs(tenant_id, table_name, record_id, action, changed_by, new_data)
  VALUES (v_enrollment.tenant_id, 'course_certificates', v_cert_id, 'issue', auth.uid(),
          jsonb_build_object('enrollment_id', p_enrollment_id, 'feedback', p_feedback));
  PERFORM public.enqueue_certificate_pdf(v_cert_id); -- job asíncrono server-side
  RETURN v_cert_id;
END; $$;
```
- Eliminar `generate-certificate` como endpoint público o exigir `Authorization: Bearer <JWT>` + verificar rol/tenant/curso; mover generación PDF a job con `service_role` interno.
- URL de verificación y horas desde configuración/DB (`courses.hours_content + hours_practice`); número de registro con secuencia `GENERATED ALWAYS AS IDENTITY` por tenant.

### 5.3 Refactor #2 — Examen server-side

```sql
CREATE OR REPLACE FUNCTION public.submit_exam(p_content_id uuid, p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_exam public.course_module_contents;
  v_total int; v_attempt int; v_correct int; v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Autenticación requerida' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_exam FROM public.course_module_contents WHERE id = p_content_id AND type = 'exam';
  IF NOT FOUND THEN RAISE EXCEPTION 'Examen inexistente'; END IF;
  -- verificar matrícula confirmada + módulo desbloqueado + membresía no suspendida
  IF NOT public.can_access_content(v_uid, p_content_id) THEN
    RAISE EXCEPTION 'Sin acceso al examen' USING ERRCODE='42501';
  END IF;
  -- validar forma: array de objetos únicos con question_id + selected_index
  IF jsonb_typeof(p_answers) <> 'array' THEN RAISE EXCEPTION 'Formato inválido'; END IF;
  IF (SELECT count(DISTINCT (a->>'question_id')) FROM jsonb_array_elements(p_answers) a)
     <> (SELECT count(*) FROM public.course_exam_questions q WHERE q.content_id = p_content_id) THEN
    RAISE EXCEPTION 'Debe responder todas las preguntas exactamente una vez';
  END IF;
  SELECT count(*) INTO v_attempt FROM public.course_exam_submissions
   WHERE user_id = v_uid AND content_id = p_content_id;
  IF v_attempt >= COALESCE(v_exam.max_attempts, 3) THEN
    RAISE EXCEPTION 'Máximo de intentos alcanzado';
  END IF;
  -- calcular puntaje en servidor contra course_exam_questions.correct_index
  SELECT count(*) INTO v_correct
  FROM jsonb_array_elements(p_answers) a
  JOIN public.course_exam_questions q ON q.id = (a->>'question_id')::uuid
  WHERE q.content_id = p_content_id AND q.correct_index = (a->>'selected_index')::int;
  INSERT INTO public.course_exam_submissions(user_id, content_id, email, score, answers, passed)
  VALUES (v_uid, p_content_id, (auth.jwt()->>'email'),
          round(v_correct::numeric / GREATEST(v_total,1) * 100), p_answers,
          v_correct::numeric / GREATEST(v_total,1) >= COALESCE(v_exam.pass_threshold, 0.7));
  -- NO emite certificado; solo registra aprobación del examen
  RETURN jsonb_build_object('correct_answers', v_correct, 'total_questions', v_total,
                            'score', ..., 'passed', ...);
END; $$;
```
- `get_exam_questions`: no devolver `correct_index`; filtrar por `can_access_content` y `unlock_date`.
- Timer: `exam_started_at`/`exam_expires_at` guardados en servidor al iniciar intento; `submit_exam` rechaza si expiró.

### 5.4 Refactor #3 — Webhook MP y endpoints Express

- Middleware `requireUserAuth` (JWT Supabase) y `requireAdminOfTenant` (rol admin + `tenant_id` coincidente con el recurso).
- `getMpWebhookSecret()` sin fallback: si falta, responder 503 y loguear error; validar firma, `type`, `data.id`, luego consultar pago en MP (no confiar solo en body), validar `currency_id === 'ARS'` y `transaction_amount === expected_amount`.
- Procesar en una RPC transaccional `private.process_academy_payment_webhook(p_payment jsonb)` con `INSERT ... ON CONFLICT (mp_payment_id) DO NOTHING`, `SELECT ... FOR UPDATE` y activación de suscripción en la misma transacción.
- `POST /notifications/cron-grace-period`: header `x-cron-secret` comparado en tiempo constante.
- `GET /certificates`: filtrar por `tenant_id` del admin.
- `POST /certificates/issue`: eliminar (usar RPC aprobación); o exigir tenant, matrícula, aprobación y datos reales.
- `GET /certificates/:id/pdf`: si `is_valid !== true` → 404; no devolver PDF público de revocados.

### 5.5 Refactor #4 — RLS tenant-scoped y storage

```sql
-- Reemplazar is_admin() por is_admin_of_tenant(tenant_id) en todas las policies del módulo
DROP POLICY IF EXISTS "Admins can manage all certificates" ON public.course_certificates;
CREATE POLICY "course_certificates_admin_tenant" ON public.course_certificates
  FOR ALL TO authenticated
  USING (public.is_admin_of_tenant(tenant_id))
  WITH CHECK (public.is_admin_of_tenant(tenant_id));

DROP POLICY IF EXISTS "academy_payments_admin_manage_policy" ON public.academy_payments;
CREATE POLICY "academy_payments_admin_tenant" ON public.academy_payments
  FOR ALL TO authenticated
  USING (public.is_admin_of_tenant(tenant_id))
  WITH CHECK (public.is_admin_of_tenant(tenant_id));
-- idem academy_plans, academy_subscriptions, course_enrollments, course_exam_questions, course_modules, course_lessons
-- course_certificates_public_verify: DROP POLICY; reemplazar por RPC get_public_certificate_data (sin PII)
```
```sql
-- Storage academy_certificates: privado + path por tenant/usuario y solo service_role/admin escribe
DROP POLICY IF EXISTS "Authenticated Uploads" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Updates" ON storage.objects;
CREATE POLICY "academy_certificates_read_own"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'academy_certificates'
    AND (storage.foldername(name))[1] = (SELECT public.get_my_tenant())::text
    AND (storage.foldername(name))[2] = (SELECT auth.uid())::text);
```

### 5.6 Refactor #5 — Frontend (servicios/componentes)

- `CertificateService` (domain + infra) con métodos `requestApproval`, `approve`, `revoke`, `getPublicData`; componentes sin lógica de negocio.
- `AcademyPricingService` que lea planes de DB (`academy_plans`/`course_plans`), elimine `includes('carrera')`, `720000`, `9da10a...`.
- `csv.util.ts` con `escapeCsvCell` y tests.
- `CourseDetailComponent`: reseñas desde `course_reviews` (o estado vacío), sin arrays ficticios; `submitComment` persiste vía servicio o se elimina.
- `AdminCoursesPage`: `monthlyRevenue` calculado desde RPC `academy_revenue_summary(tenant_id, period)`.
- `student-campus-page`: estados de progreso derivados de RPC; bloqueo de UI no es seguridad (la seguridad vive en SQL).

### 5.7 Plan de tests

**Jest (unit):**
- `enrollment-status.calculator.spec.ts`: fechas vencidas, gracia 7 días, estados `cancelled/scholarship`, fecha inválida.
- `certificates.service.spec.ts`: emisión solo vía RPC aprobación; no invoca Edge Function pública; manejo de revocado.
- `admin-academy-subscriptions-page.spec.ts`: precios desde DB; sin UUID hardcodeado; CSV escape.
- `student-campus-page.spec.ts`: 100% contenidos → estado "pendiente de aprobación" (no 100% certificado); respuestas duplicadas bloqueadas en UI y servidor; examen expirado.
- `courses.service.spec.ts`: `getCourseProgress` con 2 certificados devuelve el más reciente; comprobante envía `tenant_id`.
- `csv.util.spec.ts`: `=CMD()`, `+1`, `-2`, `@SUM`, comillas, saltos de línea.
- `edge-function` tests (Deno): request sin Authorization → 401; horas desde DB; número de registro secuencial.

**Cypress (E2E/API):**
- API: `/api/academy/subscribe` sin token → 401; con token A y body `userId:B` → 403.
- API: webhook sin `MP_WEBHOOK_SECRET` → 401; con secreto hardcodeado → 401; monto manipulado → 400; duplicado → 200 idempotente (un solo pago).
- API: `/certificates/issue` admin tenant A sobre curso tenant B → 404; sin progreso → 400.
- API/UI: completar lecciones no genera certificado; docente aprueba y recién entonces aparece; revocar → `/pdf` 404 y validación pública muestra INVÁLIDO sin `pdf_url`.
- RLS (Cypress contra Supabase REST): admin tenant A no lee/edita payments/subscriptions/enrollments/certificates de tenant B; anon SELECT `course_certificates` → 403/[]; `get_public_certificate_data` no devuelve email/DNI/user_id.
- Storage: usuario B no sobrescribe PDF de A; anon no sube a `public-assets`; archivo HTML disfrazado de PNG rechazado.
- Aula: examen con preguntas duplicadas o incompletas rechazado; `unlock_date` futuro no accesible vía API directa; `max_attempts` respetado.
- Importación de pagos (cuando exista): CSV válido, duplicado, monto inválido, tenant cruzado.
- Cancelación de suscripción: flujo alumno, estado final y bloqueo de acceso.

**pgTAP/SQL (recomendado):**
- `mark_content_completed` no inserta en `course_certificates`.
- Policies `is_admin_of_tenant` por tenant.
- CHECK de estados de `course_enrollments` coherente con dominio.

---

## 6. Matriz de ataques red-team

| # | Vector | Superficie | Explotación paso a paso | Resultado actual | Mitigación |
|---|--------|-----------|-------------------------|------------------|-----------|
| 1 | **Emitir certificado sin aprobación docente** | RPC `mark_content_completed` + frontend aula | Alumno con matrícula confirmada marca cada contenido (`markContentAsCompleted`) hasta 100% → RPC inserta certificado y devuelve `certificate_id` | ✅ Éxito; certificado válido sin examen/aprobación | Quitar INSERT de `mark_content_completed`; aprobación docente explícita |
| 2 | **Bypass de examen por respuestas duplicadas** | RPC `submit_exam` | Enviar `p_answers` repitiendo el mismo `question_id` con `selected_index` 0..3; `submit_exam` cuenta aciertos sobre ítems enviados (sin validar total/unicidad) → 100%; luego `mark_content_completed` emite certificado | ✅ Éxito; examen aprobado sin saber las respuestas | Validar unicidad y total exacto contra `course_exam_questions`; calcular score server-side |
| 3 | **Intentos ilimitados / fuerza bruta de examen** | RPC `submit_exam` | Reintentar ilimitadamente; no se valida `max_attempts` ni tiempo; timer solo cliente/localStorage | ✅ Éxito | Contador de intentos y expiración server-side; bloqueo tras `max_attempts` |
| 4 | **Acceso a examen/módulo bloqueado por fecha o secuencia** | `get_exam_questions`, `course_lessons_select` | Llamar RPC directamente (sin pasar por UI) aun con `unlock_date` futuro o membresía vencida; `get_exam_questions` no valida `unlock_date`/membresía; `course_lessons` SELECT permite anon/auth según policy (con `confirmed` o admin global) | ⚠️ Parcial: `get_exam_questions` sin control de unlock/membresía; contenido de módulos activos puede filtrarse | Validar `can_access_content` en RPC/tabla; cerrar SELECT público de lecciones |
| 5 | **Emisión directa vía Edge Function sin auth** | `POST /functions/v1/generate-certificate` | Enviar JSON `{courseId, studentName, studentDni, studentEmail, courseName, tenantId}` sin JWT/CORS libre; la función usa service role, sube PDF público (`upsert:true`) e inserta certificado | ✅ Éxito; certificado a nombre de cualquiera en cualquier tenant, sobrescribe PDFs | Autenticar JWT, autorizar docente/admin del tenant, validar requisitos, bucket privado |
| 6 | **Forjar webhook MP con secreto hardcodeado** | `POST /api/webhooks/mercadopago-academy` / `/webhook` | Si `MP_WEBHOOK_SECRET` no está definido, firmar HMAC con `'arecofix_academy_wh_secret_2026'` (`x-signature`), enviar pago aprobado ficticio → activa suscripción aunque el INSERT falle | ✅ Éxito si falta env var; además no valida monto/moneda | Fail-closed sin secreto; consultar pago real en MP; validar monto/moneda; transacción idempotente |
| 7 | **Activar suscripción ajena vía `/subscribe`** | `POST /api/academy/subscribe` | Sin token, enviar `userId` de víctima y `planId`; el endpoint usa service key y PATCH-ea la suscripción de la víctima / crea preferencia con email ajeno | ✅ Éxito | Exigir JWT y derivar identidad del token; ownership checks |
| 8 | **Disparar cron de gracia / abuso de emails** | `POST /api/academy/notifications/cron-grace-period` | Llamada anónima repetida ejecuta RPC y envío de correos con service role | ✅ Éxito | Secreto de cron/red interna + rate limit |
| 9 | **Cross-tenant vía RLS (`is_admin()` global)** | PostgREST tablas academia | Usuario `staff`/`admin`/`tenant_owner` del tenant A consulta/edita `academy_payments`, `academy_subscriptions`, `course_enrollments`, `course_certificates`, `course_exam_questions` del tenant B porque policies usan `is_admin()` sin tenant | ✅ Éxito (según dump post-remediación) | `is_admin_of_tenant(tenant_id)` en todas las policies; tests RLS |
| 10 | **Cosecha de PII de certificados válidos** | PostgREST `GET /rest/v1/course_certificates` con apikey anon | Policy `course_certificates_public_verify` (`status='valid' AND id IS NOT NULL`) permite a `anon` seleccionar todas las columnas (`email`, `student_dni`, `user_id`, `tenant_id`, `pdf_url`) | ✅ Éxito; enumeración masiva de PII | Eliminar policy pública; RPC acotado sin PII |
| 11 | **Descargar/usar certificado revocado** | `GET /api/academy/certificates/:id/pdf` + `get_public_certificate_data` | Conocer UUID de certificado revocado: RPC devuelve `success:true, status:'revoked', pdf_url`; endpoint PDF solo exige `success` y genera PDF; `certificate-page` no bloquea por estado | ✅ Éxito; PDF válido de certificado revocado; archivo público sigue accesible | Chequear `is_valid` en RPC y endpoint; borrar PDF público al revocar; UI bloquea |
| 12 | **Sobrescribir PDFs/plantillas y subir malware a Storage** | Supabase Storage (`academy_certificates`, `public-assets`) | Cualquier usuario autenticado sube/actualiza/borra objetos sin restricción de path (bucket público de certificados); anon sube a `%/payment-proofs/%` en `public-assets`; R2 Worker acepta `contentType` del cliente sin validar magic bytes | ✅ Éxito; alterar certificados/plantilla, phishing/XSS | Buckets privados, policies por path/rol, allowlist MIME real, `nosniff`, antivirus |

**Vectores adicionales verificados:** IDOR en `check_and_update_membership_status(p_user_id)` (🟡), ausencia de importación de pagos y cancelación de suscripción (funcionalidad no encontrada), CSV/Formula Injection en export admin (🟠).

---

## 7. Plan de remediación por sprints

### Sprint 0 — Contención inmediata (1–2 días)
- [ ] Deshabilitar/eliminar la Edge Function `generate-certificate` pública o exigir JWT + rol docente/admin.
- [ ] Quitar el fallback hardcodeado del secreto webhook (`academy-subscription.routes.ts:371`) y rotar secreto; fail-closed.
- [ ] Hacer que `mark_content_completed` deje de insertar en `course_certificates` (parche SQL) y que `submit_exam` deje de emitir certificado.
- [ ] Endpoint PDF y visibilidad pública: devolver 404 si `status='revoked'`; no exponer `pdf_url` de revocados; retirar `course_certificates_public_verify`.
- [ ] Restringir `/subscribe` y `/notifications/cron-grace-period` con autenticación/secreto.
- [ ] Borrar del bucket público PDFs de certificados revocados y plantillas sobrescribibles; endurecer policies de `academy_certificates`/`public-assets`.

### Sprint 1 — Seguridad de datos y multi-tenant (3–5 días)
- [ ] Reemplazar `is_admin()` por `is_admin_of_tenant(tenant_id)` en todas las policies de `academy_*`, `course_*`.
- [ ] Revisar `course_lessons_select_policy` y `course_exam_questions` (sin acceso anónimo/sin matrícula).
- [ ] Scoping de tenant en endpoints admin de certificados (`/issue`, `/certificates`, revoke/reactivate) y en RPCs `admin_revoke_certificate`/`admin_reactivate_certificate`; auditoría real en `audit_logs`.
- [ ] Corregir IDOR `check_and_update_membership_status`.
- [ ] Tests RLS cross-tenant automatizados en CI.

### Sprint 2 — Integridad académica y exámenes (1 semana)
- [ ] Modelo de estados de inscripción (`pending/confirmed/in_progress/completed/cancelled/rejected/pending_payment/active/grace_period/suspended`) alineado SQL↔TS.
- [ ] `submit_exam` server-side: unicidad, total de preguntas, `max_attempts`, tiempo servidor, `unlock_date`, membresía, `user_id` obligatorio.
- [ ] `get_exam_questions` sin `correct_index`, con `can_access_content`.
- [ ] Flujo de aprobación docente (`approve_course_completion`) con auditoría y generación asíncrona de PDF.
- [ ] Verificar carga horaria desde `courses`; número de registro por secuencia; URL desde entorno.

### Sprint 3 — Pagos, suscripciones y negocio (1 semana)
- [ ] Webhook MP transaccional e idempotente (`mp_payment_id` único, `ON CONFLICT`, lock), validación de monto/moneda contra pago real en MP.
- [ ] Eliminar hardcodes de precios/cuotas/UUID en `admin-academy-subscriptions-page.ts`; fuente única `academy_plans`/config del curso.
- [ ] Implementar importación de pagos (o documentar fuera de alcance) con validación y auditoría.
- [ ] Implementar cancelación de suscripción del alumno (fin de período + cancelación de preapproval MP + auditoría).
- [ ] Corregir `totalMonthlyRevenue` y métricas de admin; escape CSV/Formula.

### Sprint 4 — Endurecimiento y calidad (3–5 días)
- [ ] Storage/R2: buckets privados, policies por path/tenant/usuario, validación MIME/magic bytes/tamaño, headers seguros.
- [ ] Eliminar reseñas/métricas hardcodeadas en `course-detail`; persistir reseñas reales o mostrar estado vacío.
- [ ] Unificar guards/rutas y flujo de propuestas de curso (`author_id` vs `instructor_id`, `moduleGuard`).
- [ ] Suite Jest/Cypress/pgTAP completa de regresión de seguridad y flujos críticos; monitoreo/alertas de accesos anómalos y auditoría.

---

## 8. Riesgos residuales y veredicto final

### Riesgos residuales

1. **Datos históricos contaminados:** existen certificados emitidos automáticamente y/o sin examen; no hay forma de distinguir cuáles fueron aprobados por docente sin revisar `course_progress`/`course_exam_submissions` y auditoría (inexistente). Se recomienda auditoría manual y plan de re-emisión/revocación.
2. **Migraciones no reflejadas en el dump:** `schema_post_remediation_20261020.sql` no incluye cambios de `20261211*`–`20261216*` (p. ej. `academy_payment_proofs`, `payment_plan_status`, `installment_amount`). Antes de ejecutar parches SQL hay que volcar el esquema real de producción y re-verificar policies/columnas/grants; en particular si el INSERT de comprobantes sin `tenant_id` y el CHECK de estados fallan en la práctica.
3. **PDFs y archivos públicos ya expuestos:** bucket `academy_certificates` y `public-assets` son públicos; archivos subidos por atacantes o certificados revocados siguen accesibles por URL directa hasta su purga y rotación de CDN/caché.
4. **Secretos y configuración:** verificar que `MP_WEBHOOK_SECRET` exista en todos los entornos; si alguna vez faltó, asumir webhooks forjados y revisar `academy_payments`/`academy_subscriptions` sospechosos.
5. **Deuda de autorización en endpoints Express:** todos los endpoints que usan service role (`getSupabaseConfig`/`SUPABASE_SERVICE_ROLE_KEY`) deben pasar por una capa única de authz + tenant; hoy cada ruta implementa su propia (o ninguna) verificación.
6. **Ausencia de features del checklist:** importación de pagos y cancelación de suscripción por el alumno **NO ENCONTRADAS en el código**; si son requisitos legales/operativos, su ausencia también bloquea producción.
7. **Dependencia de reglas de negocio en frontend:** `EnrollmentStatusCalculator` (7 días de gracia) y bloqueos de UI pueden divergir del SQL; la fuente de verdad debe endurecerse en DB.
8. **Riesgo de regresión:** cualquier refactor de RLS/storage debe ir acompañado de tests automatizados cross-tenant y anon en CI, porque el sistema depende críticamente de ellas.

### Veredicto final honesto

El módulo Academia **no está listo para producción**. Aunque la interfaz y varias funcionalidades operativas existen (inscripciones, aula, comprobantes con hardening reciente, RPCs de pagos restaurados), la combinación de **emisión automática de certificados sin aprobación docente**, **exámenes burlables por diseño**, **Edge Function pública con service role**, **webhook falsificable con secreto hardcodeado**, **RLS cross-tenant**, **exposición de PII** y **descarga de certificados revocados** implica riesgo legal/académico, fraude y compromiso de datos. Se requiere completar al menos los Sprints 0–2 (idealmente 0–3) y re-auditar antes de habilitar el módulo en producción.
