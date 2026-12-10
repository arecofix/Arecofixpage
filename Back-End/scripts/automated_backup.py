import gzip
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from cryptography.fernet import Fernet

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from services.r2_storage_service import create_r2_client  # noqa: E402

DB_URL = os.getenv("SUPABASE_DB_URL")
ENCRYPTION_KEY = os.getenv("BACKUP_ENCRYPTION_KEY")
BACKUP_BUCKET = os.getenv("R2_BACKUP_BUCKET", "arecofix-backups")


def run_backup() -> None:
    if not all([DB_URL, ENCRYPTION_KEY]):
        print("Faltan variables de entorno para ejecutar el backup.")
        return

    date_str = datetime.now().strftime("%Y-%m-%d")
    gz_filename = f"arecofix_backup_{date_str}.sql.gz"
    enc_filename = f"{gz_filename}.enc"

    try:
        print("1. Ejecutando pg_dump...")
        result = subprocess.run(
            ["pg_dump", DB_URL, "--clean"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )
        with gzip.open(gz_filename, "wb") as gz_out:
            gz_out.write(result.stdout)

        print("2. Cifrando el archivo de backup...")
        cipher = Fernet(ENCRYPTION_KEY.encode())
        with open(gz_filename, "rb") as f_in:
            encrypted_data = cipher.encrypt(f_in.read())

        with open(enc_filename, "wb") as f_out:
            f_out.write(encrypted_data)

        print("3. Subiendo a Cloudflare R2...")
        s3 = create_r2_client()
        s3.upload_file(enc_filename, BACKUP_BUCKET, f"database/{enc_filename}")
    finally:
        for tmp in (gz_filename, enc_filename):
            if os.path.exists(tmp):
                os.remove(tmp)


if __name__ == "__main__":
    run_backup()
