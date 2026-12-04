FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CASTINGIQ_FRONTEND_DIR=/app/web \
    CASTINGIQ_HISTORY_DB=/var/lib/castingiq/history.sqlite3
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src/ ./src/
COPY backend/app/ ./backend/app/
COPY --from=frontend /build/dist/ ./web/
RUN useradd --system --uid 10001 --create-home castingiq \
    && install -d -o castingiq -g castingiq /var/lib/castingiq
USER castingiq
EXPOSE 8080
CMD ["python", "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8080"]
