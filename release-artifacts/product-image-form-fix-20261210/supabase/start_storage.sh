#!/bin/bash
docker run -d \
  --name supabase-storage \
  --network arecofix_default \
  --restart always \
  -e NODE_ENV=production \
  -e STORAGE_PUBLIC_URL='https://db.arecofix.com.ar' \
  -e REQUEST_ALLOW_X_FORWARDED_PATH='true' \
  -e ANON_KEY='eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkyODk0OTg3LCJleHAiOjIxMDgyNTQ5ODd9.bv4ev9v3YD47JrDN0qDyN5MlWYNxTxiqtNhocDcp99g' \
  -e SERVICE_KEY='eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiaXNzIjoic3VwYWJhc2UiLCJpYXQiOjE3OTI4OTQ5ODcsImV4cCI6MjEwODI1NDk4N30.cCPTrB8rD1AeKXW5q9EMmVlESu0FG22xFXT5Kxw9Qlg' \
  -e POSTGREST_URL='http://supabase-rest:3000' \
  -e PGRST_JWT_SECRET='34154622486773b91e85a8a1fc5e24dfea8e6af5baa1c01eb94bfd5819c4685a' \
  -e DATABASE_URL='postgres://postgres:eze321@supabase-db:5432/postgres' \
  -e PGOPTIONS='-c search_path=storage,public' \
  -e FILE_SIZE_LIMIT='52428800' \
  -e STORAGE_BACKEND='file' \
  -e FILE_STORAGE_BACKEND_PATH='/var/lib/storage' \
  -e TENANT_ID='stub' \
  -e REGION='stub' \
  -e GLOBAL_S3_BUCKET='stub' \
  -e ENABLE_IMAGE_TRANSFORMATION='true' \
  -e IMGPROXY_URL='http://supabase-imgproxy:5001' \
  -e AUTH_JWT_SECRET='34154622486773b91e85a8a1fc5e24dfea8e6af5baa1c01eb94bfd5819c4685a' \
  -v /home/ubuntu/arecofix/supabase/docker/volumes/storage:/var/lib/storage \
  supabase/storage-api:v1.60.4
