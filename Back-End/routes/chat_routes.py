import json
import logging
import os

import psycopg2
import requests
from flask import Blueprint, Response, jsonify, render_template, request, stream_with_context

logger = logging.getLogger("arecofix-backend")
chat_bp = Blueprint("chat", __name__)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
DEFAULT_CHATBOT_WORKER_URL = "https://arecofix-rag-chatbot.ezequielenrico15.workers.dev/chat/stream"


def _get_local_db_url() -> str | None:
    return os.getenv("LOCAL_DB_URL") or os.getenv("SUPABASE_DB_URL")


@chat_bp.route("/favicon.ico")
def favicon():
    return "", 204


@chat_bp.route("/", methods=["GET"])
def home():
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")
    chatbot_secret = os.getenv("CHATBOT_SECRET", "")
    chatbot_worker_url = os.getenv("CHATBOT_WORKER_URL", DEFAULT_CHATBOT_WORKER_URL)
    tenant_id = "00000000-0000-0000-0000-000000000000"

    if url and key:
        try:
            headers = {"apikey": key, "Authorization": f"Bearer {key}"}
            tenant_res = requests.get(
                f"{url}/rest/v1/tenants?limit=1&select=id", headers=headers, timeout=5
            )
            if tenant_res.ok and tenant_res.json():
                tenant_id = tenant_res.json()[0]["id"]
        except Exception as e:
            logger.warning("No se pudo resolver tenant_id inicial: %s", e)

    return render_template(
        "chat.html",
        CHATBOT_SECRET=chatbot_secret,
        CHATBOT_WORKER_URL=chatbot_worker_url,
        TENANT_ID=tenant_id,
    )


@chat_bp.route("/api/suggest", methods=["POST"])
def suggest():
    data = request.get_json(silent=True) or {}
    content = data.get("content")
    if not content:
        return jsonify({"error": "Content is required"}), 400

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")
    if not url or not key:
        logger.info("Sugerencia local recibida")
        return jsonify({"message": "Local mode, suggestion received"}), 200

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }

    try:
        tenant_res = requests.get(
            f"{url}/rest/v1/tenants?limit=1&select=id", headers=headers, timeout=10
        )
        tenant_id = None
        if tenant_res.ok and tenant_res.json():
            tenant_id = tenant_res.json()[0]["id"]

        payload = {
            "name": "Usuario Anonimo (Chatbot)",
            "email": "chatbot@arecofix.com.ar",
            "phone": "N/A",
            "subject": "Sugerencia para la IA",
            "message": f"Contenido Sugerido:\n\n{content}",
            "is_read": False,
            "tenant_id": tenant_id,
        }
        headers["Prefer"] = "return=minimal"
        res = requests.post(
            f"{url}/rest/v1/contact_messages", headers=headers, json=payload, timeout=10
        )
        res.raise_for_status()
        return jsonify({"message": "Sugerencia enviada correctamente"}), 200
    except Exception as e:
        logger.error("Error submitting suggestion: %s", e)
        return jsonify({"error": "No se pudo enviar la sugerencia"}), 500


@chat_bp.route("/api/chat/offline", methods=["POST"])
@chat_bp.route("/api/chat", methods=["POST"])
def chat_offline():
    data = request.get_json(force=True, silent=True)
    if data is None:
        try:
            data = json.loads(request.get_data(as_text=True) or "{}")
        except Exception:
            data = {}

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON structure"}), 400

    question = (
        data.get("question") or data.get("prompt") or data.get("message") or "Hola"
    )
    tenant_id = data.get("tenant_id") or "test-tenant"
    history = data.get("history") or []
    local_db_url = _get_local_db_url()

    def generate_sse():
        try:
            emb_res = requests.post(
                f"{OLLAMA_URL}/api/embeddings",
                json={"model": "nomic-embed-text", "prompt": question},
                timeout=30,
            )
            if not emb_res.ok:
                logger.error("Error Ollama embeddings: %s", emb_res.text)
                yield f"data: {json.dumps({'error': 'Error de Ollama (Embeddings)'})}\n\n"
                return

            embedding = emb_res.json().get("embedding")
            results = []
            if local_db_url and embedding:
                try:
                    with psycopg2.connect(local_db_url) as conn:
                        with conn.cursor() as cur:
                            emb_str = f"[{','.join(map(str, embedding))}]"
                            cur.execute(
                                """
                                SELECT title, content, source_type, source_url
                                FROM public.knowledge_base
                                WHERE tenant_id = %s
                                ORDER BY embedding <=> %s::vector
                                LIMIT 5
                                """,
                                (tenant_id, emb_str),
                            )
                            results = cur.fetchall()
                except Exception as db_err:
                    logger.warning("[Offline RAG] DB connection failed: %s", db_err)

            sources = []
            context_text = ""
            for i, (title, content, source_type, source_url) in enumerate(results):
                sources.append(
                    {
                        "title": title,
                        "source_type": source_type,
                        "source_url": source_url,
                        "similarity": 0.9,
                    }
                )
                context_text += f"[{i + 1}] {title}\n{content}\n\n"

            yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"

            sys_prompt = (
                "Eres el asistente oficial de Arecofix. Responde basándote SOLO en este "
                f"contexto oficial de la empresa:\n{context_text}\n"
                "Si no sabes la respuesta o no está en el contexto, dilo cortésmente."
            )
            messages = [{"role": "system", "content": sys_prompt}, *history, {"role": "user", "content": question}]

            chat_res = requests.post(
                f"{OLLAMA_URL}/api/chat",
                json={"model": "qwen2.5:7b", "messages": messages, "stream": True},
                stream=True,
                timeout=120,
            )

            for line in chat_res.iter_lines():
                if not line:
                    continue
                try:
                    chunk = json.loads(line)
                except json.JSONDecodeError:
                    continue
                token = chunk.get("message", {}).get("content")
                if token:
                    yield f"data: {json.dumps({'response': token})}\n\n"

            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error("[Offline RAG] Exception: %s", e)
            yield f"data: {json.dumps({'error': 'Error procesando la consulta'})}\n\n"

    return Response(stream_with_context(generate_sse()), mimetype="text/event-stream")
