import csv
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

from supabase import Client, create_client

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from services.r2_storage_service import create_r2_client  # noqa: E402

url: str = os.getenv("SUPABASE_URL", "")
key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
BACKUP_BUCKET = os.getenv("R2_BACKUP_BUCKET", "arecofix-backups")


def archive_audit_logs() -> None:
    if not all([url, key]):
        print("Faltan variables de entorno para archivar los logs.")
        return

    supabase: Client = create_client(url, key)

    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    first_day_of_current_month = today.replace(day=1)
    last_day_of_previous_month = first_day_of_current_month - timedelta(days=1)

    start_date = last_day_of_previous_month.replace(day=1).isoformat()
    end_date = first_day_of_current_month.isoformat()

    month_name = last_day_of_previous_month.strftime("%Y_%m")
    csv_filename = f"audit_{month_name}.csv"

    print(f"1. Consultando logs desde {start_date} hasta {end_date}...")

    all_logs = []
    page = 0
    limit = 1000

    while True:
        res = (
            supabase.table("audit_logs")
            .select("*")
            .gte("created_at", start_date)
            .lt("created_at", end_date)
            .range(page * limit, (page + 1) * limit - 1)
            .execute()
        )
        data = res.data
        if not data:
            break
        all_logs.extend(data)
        if len(data) < limit:
            break
        page += 1

    if not all_logs:
        print("No hay logs para archivar este mes.")
        return

    try:
        print(f"2. Convirtiendo {len(all_logs)} registros a CSV...")
        keys = all_logs[0].keys()
        with open(csv_filename, "w", newline="", encoding="utf-8") as output_file:
            dict_writer = csv.DictWriter(output_file, fieldnames=keys)
            dict_writer.writeheader()
            dict_writer.writerows(all_logs)

        print("3. Subiendo a R2...")
        s3 = create_r2_client()
        s3.upload_file(csv_filename, BACKUP_BUCKET, f"logs/{csv_filename}")

        print("4. Verificando subida y limpiando Supabase...")
        s3.head_object(Bucket=BACKUP_BUCKET, Key=f"logs/{csv_filename}")

        supabase.table("audit_logs").delete().gte("created_at", start_date).lt(
            "created_at", end_date
        ).execute()
        print("Archivado completado exitosamente.")
    finally:
        if os.path.exists(csv_filename):
            os.remove(csv_filename)


if __name__ == "__main__":
    archive_audit_logs()
