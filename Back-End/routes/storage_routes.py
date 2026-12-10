import logging
import os

from flask import Blueprint, jsonify, request
from werkzeug.utils import secure_filename

from services.r2_storage_service import create_r2_client

logger = logging.getLogger("arecofix-backend")
storage_bp = Blueprint("storage", __name__)

ALLOWED_UPLOAD_FOLDERS = {"rag/general", "rag/schematics", "uploads", "products", "repairs"}


@storage_bp.route("/api/storage/presigned-upload", methods=["GET"])
def get_presigned_upload():
    try:
        raw_folder = request.args.get("folder", "rag/general").strip("/")
        raw_filename = request.args.get("filename")
        content_type = request.args.get("content_type", "application/octet-stream")
        bucket_name = os.getenv("R2_BUCKET_NAME")
        public_url_base = os.getenv("R2_PUBLIC_URL", "").rstrip("/")

        if not raw_filename or not bucket_name:
            return jsonify({"error": "filename and R2_BUCKET_NAME are required"}), 400

        safe_filename = secure_filename(raw_filename)
        if not safe_filename:
            return jsonify({"error": "Invalid filename"}), 400

        safe_folder = "/".join(
            secure_filename(part) for part in raw_folder.split("/") if part and part not in (".", "..")
        ) or "rag/general"

        object_name = f"{safe_folder}/{safe_filename}"
        s3 = create_r2_client()

        presigned_url = s3.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket_name,
                "Key": object_name,
                "ContentType": content_type,
            },
            ExpiresIn=3600,
        )

        public_url = (
            f"{public_url_base}/{object_name}"
            if public_url_base
            else f"https://{bucket_name}.r2.cloudflarestorage.com/{object_name}"
        )

        return jsonify({"upload_url": presigned_url, "public_url": public_url}), 200
    except Exception as e:
        logger.error("Error generando URL de R2: %s", e)
        return jsonify({"error": "Error generando URL de subida"}), 500


@storage_bp.route("/api/rag/extract-pdf", methods=["POST"])
def extract_pdf():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "Empty file"}), 400

    max_size_bytes = 50 * 1024 * 1024
    file.seek(0, 2)
    file_size = file.tell()
    file.seek(0)
    if file_size > max_size_bytes:
        return jsonify(
            {
                "error": f"El archivo es demasiado grande ({file_size // (1024 * 1024)} MB). El límite es 50 MB."
            }
        ), 413

    try:
        import PyPDF2

        reader = PyPDF2.PdfReader(file)
        total_pages = len(reader.pages)
        max_pages = 300
        max_chars = 800_000

        text_parts = []
        char_count = 0
        pages_processed = 0

        for page in reader.pages[:max_pages]:
            page_text = page.extract_text()
            if page_text:
                remaining = max_chars - char_count
                if remaining <= 0:
                    break
                chunk = page_text[:remaining]
                text_parts.append(chunk)
                char_count += len(chunk)
            pages_processed += 1

        text = "\n".join(text_parts)
        truncated = total_pages > max_pages or char_count >= max_chars

        return jsonify(
            {
                "text": text,
                "pages_total": total_pages,
                "pages_processed": pages_processed,
                "chars_extracted": len(text),
                "truncated": truncated,
            }
        ), 200
    except Exception as e:
        logger.error("Error extracting PDF text: %s", e)
        return jsonify({"error": "No se pudo extraer el texto del PDF"}), 500
