# VideoMind (Laqta) — Free Cloud Deployment Dockerfile (Hugging Face Spaces / Railway / Render)
# Includes Python 3.12 + Node.js 20 + FFmpeg + Chromium deps for Remotion 1080x1920 AI Recaps!

FROM python:3.12-slim-bookworm

# Install FFmpeg, Node.js 20, and Chromium runtime dependencies for Remotion
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl ca-certificates gnupg ffmpeg \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
    libpango-1.0-0 libcairo2 fonts-noto fonts-noto-core fonts-noto-color-emoji \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Non-root user required by Hugging Face Spaces (UID 1000)
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PORT=7860

WORKDIR /home/user/app

# 1. Install Python dependencies
COPY --chown=user:user backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r ./backend/requirements.txt

# 2. Install Remotion renderer dependencies
COPY --chown=user:user renderer/package.json ./renderer/package.json
RUN cd ./renderer && npm install --no-audit --no-fund

# 3. Copy platform source (backend, web UI, renderer)
COPY --chown=user:user backend ./backend
COPY --chown=user:user web ./web
COPY --chown=user:user renderer ./renderer

RUN mkdir -p ./data ./media/uploads ./media/lessons

EXPOSE 7860

WORKDIR /home/user/app/backend
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
