import datetime
from functools import wraps

import jwt
from flask import Blueprint, current_app, jsonify, request
from werkzeug.security import check_password_hash

from models import Admin

auth_bp = Blueprint("auth", __name__)


def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        auth_header = request.headers.get("Authorization", "")
        parts = auth_header.split()
        if len(parts) == 2 and parts[0] == "Bearer":
            token = parts[1]

        if not token:
            return jsonify({"error": "Token is missing!"}), 401

        try:
            data = jwt.decode(
                token, current_app.config["SECRET_KEY"], algorithms=["HS256"]
            )
            current_user = Admin.query.filter_by(id=data["id"]).first()
            if not current_user:
                return jsonify({"error": "User not found"}), 401
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token has expired!"}), 401
        except Exception:
            return jsonify({"error": "Token is invalid!"}), 401

        return f(current_user, *args, **kwargs)

    return decorated


@auth_bp.route("/api/login", methods=["POST"])
def offline_login():
    data = request.get_json(silent=True) or {}
    username = data.get("username")
    password = data.get("password")
    if not username or not password:
        return jsonify({"error": "Usuario y contraseña requeridos"}), 400

    admin = Admin.query.filter_by(username=username).first()

    if admin and check_password_hash(admin.password_hash, password):
        now = datetime.datetime.now(datetime.timezone.utc)
        token = jwt.encode(
            {
                "id": admin.id,
                "username": admin.username,
                "exp": now + datetime.timedelta(hours=24),
            },
            current_app.config["SECRET_KEY"],
            algorithm="HS256",
        )

        return jsonify(
            {
                "message": "Login offline exitoso",
                "token": token,
                "admin": {
                    "id": admin.id,
                    "username": admin.username,
                    "branch_id": admin.branch_id,
                    "role": admin.role,
                },
            }
        ), 200

    return jsonify({"error": "Credenciales inválidas"}), 401
