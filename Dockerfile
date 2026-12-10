FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    TZ=America/Mexico_City \
    DATABASE_URL=sqlite:////data/siac_bridge.db \
    UPLOAD_DIR=/data/uploads

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r ./backend/requirements.txt

COPY backend ./backend

# Usuario sin privilegios y carpeta de datos (SQLite + fotos)
RUN useradd -m appuser && mkdir -p /data/uploads && chown -R appuser /data /app
USER appuser
VOLUME ["/data"]

EXPOSE 8000
# Railway / Render inyectan $PORT; en local usa 8000
CMD ["sh", "-c", "uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
