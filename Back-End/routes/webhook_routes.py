import logging
import os

import requests
from flask import Blueprint, jsonify, request

logger = logging.getLogger("arecofix-backend")
webhook_bp = Blueprint("webhook", __name__)


@webhook_bp.route("/webhook", methods=["GET"])
def verify_webhook():
    mode = request.args.get("hub.mode")
    token = request.args.get("hub.verify_token")
    challenge = request.args.get("hub.challenge")

    verify_token = os.getenv("WHATSAPP_VERIFY_TOKEN")
    if not verify_token:
        logger.error("[SECURITY] WHATSAPP_VERIFY_TOKEN no configurado en entorno")
        return "Webhook verification not configured", 500

    if mode and token:
        if mode == "subscribe" and token == verify_token:
            logger.info("WEBHOOK VERIFICADO")
            return challenge, 200
        return "Forbidden", 403
    return "Bad Request", 400


@webhook_bp.route("/webhook", methods=["POST"])
def handle_webhook():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"error": "Invalid payload"}), 400

    whatsapp_token = os.getenv("WHATSAPP_TOKEN")
    if not whatsapp_token:
        logger.error("[SECURITY] Intento de uso de webhook sin WHATSAPP_TOKEN configurado")
        return jsonify({"error": "WhatsApp service not configured"}), 500

    phone_number_id = os.getenv("WHATSAPP_PHONE_ID")
    if not phone_number_id:
        logger.error("[SECURITY] WHATSAPP_PHONE_ID no configurado")
        return jsonify({"error": "WhatsApp phone ID not configured"}), 500

    if body.get("object") != "whatsapp_business_account":
        return "Not Found", 404

    try:
        entries = body.get("entry") or []
        if not entries:
            return "EVENT_RECEIVED", 200
        changes = entries[0].get("changes") or []
        if not changes:
            return "EVENT_RECEIVED", 200

        messages = changes[0].get("value", {}).get("messages") or []
        if messages:
            message = messages[0]
            from_phone = message.get("from")
            msg_type = message.get("type")
            msg_text = (
                message.get("text", {}).get("body", "")
                if msg_type == "text"
                else ""
            )
            logger.info("Mensaje recibido de %s", from_phone)

            url = f"https://graph.facebook.com/v25.0/{phone_number_id}/messages"
            headers = {
                "Authorization": f"Bearer {whatsapp_token}",
                "Content-Type": "application/json",
            }
            payload = {
                "messaging_product": "whatsapp",
                "to": from_phone,
                "type": "text",
                "text": {
                    "body": f"¡Hola! Somos Arecofix. Hemos recibido tu mensaje: '{msg_text}'. ¿En qué te podemos ayudar hoy?"
                },
            }
            res = requests.post(url, headers=headers, json=payload, timeout=15)
            if not res.ok:
                logger.error("Error enviando mensaje de WhatsApp: %s", res.text)
    except Exception as e:
        logger.error("Error procesando webhook: %s", e)

    return "EVENT_RECEIVED", 200
