import os
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from flask import current_app


def create_r2_client():
    """Create a configured Cloudflare R2 S3 client from environment variables."""
    account_id = os.getenv("R2_ACCOUNT_ID") or os.getenv("CLOUDFLARE_ACCOUNT_ID")
    access_key = os.getenv("R2_ACCESS_KEY") or os.getenv("R2_ACCESS_KEY_ID")
    secret_key = os.getenv("R2_SECRET_KEY") or os.getenv("R2_SECRET_ACCESS_KEY")

    if not account_id or not access_key or not secret_key:
        raise ValueError("Missing Cloudflare R2 credentials in environment")

    return boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(signature_version="s3v4"),
        region_name="auto",
    )


class R2StorageService:
    def __init__(self, bucket_name: str | None = None):
        self.bucket_name = bucket_name or os.getenv("R2_BUCKET_NAME", "arecofix-assets")
        self.s3_client = create_r2_client()

    def generate_presigned_url(self, file_path: str, expires_in: int = 3600):
        """Generate a temporary presigned URL to download a private document."""
        try:
            return self.s3_client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self.bucket_name, "Key": file_path},
                ExpiresIn=expires_in,
            )
        except ClientError as e:
            if current_app:
                current_app.logger.error(e)
            else:
                print(f"Error generando URL pre-firmada: {e}")
            return None

    def upload_heavy_document(
        self, file_obj, folder: str, filename: str, content_type: str = "application/pdf"
    ):
        """Upload a large document from Flask to R2 using multipart streaming."""
        full_path = f"{folder}/{filename}"
        try:
            self.s3_client.upload_fileobj(
                file_obj,
                self.bucket_name,
                full_path,
                ExtraArgs={"ContentType": content_type},
            )
            return full_path
        except ClientError as e:
            if current_app:
                current_app.logger.error(f"Error subiendo documento a R2: {e}")
            else:
                print(f"Error subiendo documento a R2: {e}")
            raise
