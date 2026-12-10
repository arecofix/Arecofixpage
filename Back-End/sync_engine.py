import logging
import os
import threading
import time
import urllib.request
from pathlib import Path
from typing import Callable, Any

from dotenv import load_dotenv
from supabase import Client, create_client

from models import (
    CashMovement,
    Categoria,
    Cliente,
    Marca,
    Order,
    OrderItem,
    Producto,
    ServicioTecnico,
    db,
)

logger = logging.getLogger("arecofix-sync")

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(dotenv_path=BASE_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

supabase: Client | None = None
if SUPABASE_URL and SUPABASE_KEY and "your_project_url" not in SUPABASE_URL:
    supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def check_internet(host: str = "http://1.1.1.1") -> bool:
    """Check if internet connectivity is available."""
    try:
        urllib.request.urlopen(host, timeout=3)
        return True
    except Exception:
        return False


def _iso_or_none(dt) -> str | None:
    return dt.isoformat() if dt else None


def _sync_model_batch(
    model_cls: Any,
    table_name: str,
    serializer: Callable[[Any], dict[str, Any]],
    label: str,
) -> None:
    """Push all unsynced rows for a SQLAlchemy model to Supabase."""
    pending = model_cls.query.filter_by(is_synced=False).all()
    if not pending:
        return

    logger.info("[Sync Engine] Encontrados %d %s no sincronizados.", len(pending), label)
    for row in pending:
        try:
            payload = serializer(row)
            supabase.table(table_name).upsert(payload).execute()
            row.is_synced = True
            row.is_dirty = False
            db.session.commit()
        except Exception as e:
            db.session.rollback()
            logger.error("  [Error] Fallo al sincronizar %s (%s): %s", label, getattr(row, "id", "?"), e)


SYNC_TARGETS: list[tuple[Any, str, Callable[[Any], dict[str, Any]], str]] = [
    (
        Marca,
        "brands",
        lambda m: {
            "id": m.id,
            "name": m.name,
            "description": m.description,
            "is_active": m.is_active,
            "tenant_id": m.tenant_id,
            "deleted_at": _iso_or_none(m.deleted_at),
        },
        "marcas",
    ),
    (
        Categoria,
        "categories",
        lambda c: {
            "id": c.id,
            "name": c.name,
            "description": c.description,
            "is_active": c.is_active,
            "parent_id": c.parent_id,
            "tenant_id": c.tenant_id,
            "deleted_at": _iso_or_none(c.deleted_at),
        },
        "categorias",
    ),
    (
        Cliente,
        "profiles",
        lambda c: {
            "id": c.id,
            "first_name": c.first_name,
            "last_name": c.last_name,
            "phone": c.phone,
            "email": c.email,
            "dni": c.dni,
            "tenant_id": c.tenant_id,
            "deleted_at": _iso_or_none(c.deleted_at),
        },
        "clientes",
    ),
    (
        Producto,
        "products",
        lambda p: {
            "id": p.id,
            "name": p.name,
            "slug": p.slug,
            "description": p.description,
            "price": p.price,
            "cost_price": p.cost_price,
            "currency": p.currency,
            "stock": p.stock,
            "category_id": p.category_id,
            "brand_id": p.brand_id,
            "image_url": p.image_url,
            "is_active": p.is_active,
            "is_featured": p.is_featured,
            "is_global": p.is_global,
            "sku": p.sku,
            "barcode": p.barcode,
            "tenant_id": p.tenant_id,
            "branch_id": p.branch_id,
            "deleted_at": _iso_or_none(p.deleted_at),
        },
        "productos",
    ),
    (
        ServicioTecnico,
        "repairs",
        lambda s: {
            "id": s.id,
            "client_id": s.client_id,
            "device_id": s.device_id,
            "falla": s.falla,
            "estado_id": s.estado_id,
            "precio_presupuesto": s.precio_presupuesto,
            "observaciones": s.observaciones,
            "tenant_id": s.tenant_id,
            "branch_id": s.branch_id,
            "deleted_at": _iso_or_none(s.deleted_at),
        },
        "reparaciones",
    ),
    (
        Order,
        "orders",
        lambda o: {
            "id": o.id,
            "order_number": o.order_number,
            "user_id": o.user_id,
            "customer_name": o.customer_name,
            "customer_email": o.customer_email,
            "customer_phone": o.customer_phone,
            "shipping_address": o.shipping_address,
            "status": o.status,
            "subtotal": o.subtotal,
            "tax": o.tax,
            "discount": o.discount,
            "total": o.total,
            "payment_method": o.payment_method,
            "payment_ticket_code": o.payment_ticket_code,
            "notes": o.notes,
            "tenant_id": o.tenant_id,
            "branch_id": o.branch_id,
            "deleted_at": _iso_or_none(o.deleted_at),
        },
        "ordenes",
    ),
    (
        OrderItem,
        "order_items",
        lambda i: {
            "id": i.id,
            "order_id": i.order_id,
            "product_id": i.product_id,
            "product_name": i.product_name,
            "product_sku": i.product_sku,
            "quantity": i.quantity,
            "unit_price": i.unit_price,
            "subtotal": i.subtotal,
            "tenant_id": i.tenant_id,
        },
        "order items",
    ),
    (
        CashMovement,
        "cash_movements",
        lambda f: {
            "id": f.id,
            "tenant_id": f.tenant_id,
            "branch_id": f.branch_id,
            "amount": f.amount,
            "type": f.type,
            "category": f.category,
            "payment_method": f.payment_method,
            "reference_id": f.reference_id,
            "notes": f.notes,
            "created_by": f.created_by,
        },
        "movimientos de caja",
    ),
]


def sync_data(app) -> None:
    """Find unsynced local records and push them to Supabase."""
    if not supabase:
        logger.info("[Sync Engine] Supabase no configurado en .env. Omitiendo sincronización.")
        return

    with app.app_context():
        for model_cls, table_name, serializer, label in SYNC_TARGETS:
            _sync_model_batch(model_cls, table_name, serializer, label)


def run_sync_loop(app, interval_seconds: int = 60) -> None:
    """Background loop that periodically triggers sync_data."""
    logger.info("[Sync Engine] Iniciando demonio de sincronización en segundo plano...")
    while True:
        try:
            if check_internet():
                sync_data(app)
        except Exception as e:
            logger.error("[Sync Engine] Fallo crítico absorbido (reintentando en próximo ciclo): %s", e)
        time.sleep(interval_seconds)


def start_sync_thread(app) -> None:
    """Start the background sync daemon thread."""
    thread = threading.Thread(target=run_sync_loop, args=(app,), daemon=True)
    thread.start()
