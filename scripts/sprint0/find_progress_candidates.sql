\pset pager off
\echo '=== candidate confirmed enrollment + lesson (non-exam) ==='
SELECT ce.email,
       ce.course_id,
       ce.status AS enrollment_status,
       cl.id AS lesson_id,
       cl.title AS lesson_title,
       cl.type AS lesson_type
FROM public.course_enrollments ce
JOIN public.course_modules cm ON cm.course_id = ce.course_id
JOIN public.course_lessons cl ON cl.module_id = cm.id
WHERE ce.status = 'confirmed'
  AND ce.email IS NOT NULL
  AND coalesce(cl.type, '') <> 'exam'
ORDER BY ce.created_at DESC, cl.order_index
LIMIT 3;

\echo '=== candidate exam lesson with questions for a confirmed enrollment ==='
SELECT ce.email,
       ce.course_id,
       cl.id AS exam_content_id,
       cl.title AS exam_title,
       (SELECT count(*) FROM public.course_exam_questions q WHERE q.content_id = cl.id) AS question_count
FROM public.course_enrollments ce
JOIN public.course_modules cm ON cm.course_id = ce.course_id
JOIN public.course_lessons cl ON cl.module_id = cm.id
WHERE ce.status = 'confirmed'
  AND ce.email IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.course_exam_questions q WHERE q.content_id = cl.id)
ORDER BY ce.created_at DESC
LIMIT 3;
