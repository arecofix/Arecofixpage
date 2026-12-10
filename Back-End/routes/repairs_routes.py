import datetime
import logging

from flask import Blueprint, jsonify, request

from models import ServicioTecnico, db

logger = logging.getLogger("arecofix-backend")
repairs_bp = Blueprint("repairs", __name__)


@repairs_bp.route("/api/servicios", methods=["GET"])
def get_servicios():
    servicios = ServicioTecnico.query.filter_by(deleted_at=None).all()
    return jsonify({"data": [s.to_dict() for s in servicios], "total": len(servicios)})


@repairs_bp.route("/api/servicios", methods=["POST"])
def add_servicio():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON requerido"}), 400

    nuevo = ServicioTecnico()
    if "client_id" in data:
        nuevo.client_id = data["client_id"]
    if "device_id" in data:
        nuevo.device_id = data["device_id"]
    if "falla" in data:
        nuevo.falla = data["falla"]
    if "estado_id" in data:
        nuevo.estado_id = data.get("estado_id", 1)
    if "precio_presupuesto" in data:
        nuevo.precio_presupuesto = data.get("precio_presupuesto", 0.0)
    if "observaciones" in data:
        nuevo.observaciones = data.get("observaciones")
    nuevo.is_dirty = True

    try:
        db.session.add(nuevo)
        db.session.commit()
        return jsonify(nuevo.to_dict()), 201
    except Exception as e:
        db.session.rollback()
        logger.error("Error creando servicio técnico: %s", e)
        return jsonify({"error": "No se pudo crear el servicio"}), 500


@repairs_bp.route("/api/servicios/<string:id>", methods=["PUT"])
def update_servicio(id):
    servicio = ServicioTecnico.query.filter_by(id=id, deleted_at=None).first_or_404()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON requerido"}), 400

    for field in ("client_id", "device_id", "falla", "estado_id", "precio_presupuesto", "observaciones"):
        if field in data:
            setattr(servicio, field, data[field])

    servicio.is_dirty = True
    servicio.is_synced = False

    try:
        db.session.commit()
        return jsonify(servicio.to_dict()), 200
    except Exception as e:
        db.session.rollback()
        logger.error("Error actualizando servicio %s: %s", id, e)
        return jsonify({"error": "No se pudo actualizar el servicio"}), 500


@repairs_bp.route("/api/servicios/<string:id>", methods=["DELETE"])
def delete_servicio(id):
    servicio = ServicioTecnico.query.filter_by(id=id, deleted_at=None).first_or_404()
    servicio.deleted_at = datetime.datetime.now(datetime.timezone.utc)
    servicio.is_dirty = True
    servicio.is_synced = False

    try:
        db.session.commit()
        return jsonify({"message": "Eliminado"}), 200
    except Exception as e:
        db.session.rollback()
        logger.error("Error eliminando servicio %s: %s", id, e)
        return jsonify({"error": "No se pudo eliminar el servicio"}), 500
