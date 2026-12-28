FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1

WORKDIR /app

# Only OpenMP runtime is required for CPU wheels (xgboost-cpu + psycopg2-binary).
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# Install CPU-only XGBoost in Linux containers (avoids ~207 MB+ nvidia-nccl-cu13 wheel).
RUN grep -v '^xgboost' requirements.txt > /tmp/req-cpu.txt \
    && pip install --no-cache-dir -r /tmp/req-cpu.txt "xgboost-cpu>=3.4.0,<3.5.0" "gunicorn>=22.0.0" "psycopg2-binary>=2.9.9" \
    && rm -f /tmp/req-cpu.txt

COPY . .

RUN mkdir -p /app/data /app/logs /app/uploads /app/models \
    && useradd --create-home --shell /bin/bash appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/health')" || exit 1

CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "--timeout", "60", "wsgi:app"]
