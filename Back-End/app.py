import logging
import os
import secrets
import shutil
import sys
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.security import generate_password_hash

from models import Admin, Producto, db
from routes.auth_routes import auth_bp
from routes.chat_routes import chat_bp
from routes.repairs_routes import repairs_bp
from routes.storage_routes import storage_bp
from routes.webhook_routes import webhook_bp

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("arecofix-backend")

if getattr(sys, "frozen", False):
    bundle_dir = getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent)
    BASE_DIR = Path(bundle_dir)
    app_data = Path(os.environ.get("APPDATA", "C:/")) / "Arecofix"
    app_data.mkdir(parents=True, exist_ok=True)
    db_path = app_data / "arecofix_local.sqlite"
    seed_db = BASE_DIR / "arecofix_local.sqlite"
    if not db_path.exists() and seed_db.exists():
        shutil.copy(seed_db, db_path)
    env_path = BASE_DIR / ".env"
else:
    BASE_DIR = Path(__file__).resolve().parent
    env_path = BASE_DIR / ".env"
    db_path = BASE_DIR / "arecofix_local.sqlite"

load_dotenv(dotenv_path=env_path)

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:4200")
ALLOWED_ORIGINS = [
    FRONTEND_URL,
    "http://localhost:4200",
    "http://127.0.0.1:4200",
    "http://localhost:1420",
    "https://arecofix.com.ar",
]

app = Flask(__name__, template_folder=str(BASE_DIR / "templates"))
CORS(app, supports_credentials=True, resources={r"/api/*": {"origins": ALLOWED_ORIGINS}})

app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{db_path}"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

secret_key = os.getenv("SECRET_KEY")
if not secret_key:
    logger.warning("[SECURITY] SECRET_KEY no configurado en entorno; usando clave efímera de sesión.")
    secret_key = secrets.token_hex(32)
app.config["SECRET_KEY"] = secret_key

db.init_app(app)

BLOCKED_PREFIXES = (
    "/api/orders",
    "/api/clientes",
    "/api/marcas",
    "/api/productos",
    "/api/finances",
    "/api/categorias",
    "/api/upload",
    "/api/files",
)


@app.before_request
def block_unprotected_endpoints():
    if request.path.startswith(BLOCKED_PREFIXES):
        return jsonify({"error": "Forbidden: endpoint disabled"}), 403


if not os.getenv("WHATSAPP_TOKEN"):
    logger.warning("[SECURITY] WHATSAPP_TOKEN no configurado en entorno. Webhook de WhatsApp inhabilitado.")


@app.route("/api/health", methods=["GET"])
def get_health():
    """Health check endpoint."""
    data_folder = BASE_DIR / "data" / "uploads"
    return jsonify(
        {
            "status": "ok",
            "message": "Backend Flask funcionando correctamente",
            "os_path_example": str(data_folder),
            "server": "Arecofix Engine",
            "version": "1.0.0",
            "mode": "Offline-First",
        }
    )


app.register_blueprint(auth_bp)
app.register_blueprint(webhook_bp)
app.register_blueprint(storage_bp)
app.register_blueprint(chat_bp)
app.register_blueprint(repairs_bp)


def _seed_initial_data() -> None:
    db.create_all()
    if not Admin.query.first():
        offline_admin_pw = os.getenv("OFFLINE_ADMIN_PASSWORD")
        if not offline_admin_pw:
            offline_admin_pw = secrets.token_urlsafe(12)
            logger.warning(
                "[SECURITY] OFFLINE_ADMIN_PASSWORD no definido. Se generó una contraseña temporal para 'admin': %s",
                offline_admin_pw,
            )
        hashed_pw = generate_password_hash(offline_admin_pw)
        db.session.add(Admin(username="admin", password_hash=hashed_pw))
        db.session.commit()
        logger.info("Usuario Admin (offline) creado.")

    if not Producto.query.first():
        db.session.add(Producto(name="Display iPhone 12 Pro", stock=5, price=75000))
        db.session.commit()
        logger.info("Base de datos local inicializada con semilla básica.")


if __name__ == "__main__":
    from sync_engine import start_sync_thread

    with app.app_context():
        _seed_initial_data()

    start_sync_thread(app)
    app.run(host="127.0.0.1", debug=False, port=5000, use_reloader=False)
