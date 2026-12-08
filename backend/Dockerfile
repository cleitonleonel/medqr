FROM python:3.12-slim AS builder
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# Em arquiteturas sem wheels pré-compiladas (ex.: armhf/armv7l em Raspberry Pi 32-bit),
# instala toolchain e headers para compilar Pillow (JPEG/PNG/FreeType/WebP) e zxing-cpp.
RUN arch="$(dpkg --print-architecture)" \
    && if [ "$arch" != "amd64" ] && [ "$arch" != "arm64" ]; then \
         apt-get update && apt-get install -y --no-install-recommends \
             build-essential cmake ninja-build libatomic1 \
             libffi-dev libjpeg-dev zlib1g-dev libfreetype-dev libwebp-dev \
         && rm -rf /var/lib/apt/lists/*; \
       fi
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY requirements.txt .
# Em arquiteturas sem wheel de psycopg-binary (ex.: armhf/armv7l), usa psycopg puro
# com libpq5 do sistema e limita o paralelismo do CMake para evitar OOM no Raspberry Pi.
RUN arch="$(dpkg --print-architecture)" \
    && if [ "$arch" != "amd64" ] && [ "$arch" != "arm64" ]; then \
         sed -i 's/psycopg\[binary\]/psycopg/' requirements.txt; \
         export CMAKE_BUILD_PARALLEL_LEVEL=1; \
       fi \
    && pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"
RUN apt-get update && apt-get install -y --no-install-recommends \
    fonts-dejavu-core libatomic1 libffi8 libjpeg62-turbo libfreetype6 libwebp7 libpq5 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /opt/venv /opt/venv
WORKDIR /app
COPY . .
RUN useradd -m medqr && mkdir -p /data/uploads && chown -R medqr /app /data
USER medqr
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
