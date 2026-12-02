FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV VITE_ENABLE_DEMO=false
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv gosu ca-certificates fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY tools/requirements-omr.txt /tmp/requirements-omr.txt
RUN python3 -m venv /opt/omr-venv && /opt/omr-venv/bin/pip install --no-cache-dir -r /tmp/requirements-omr.txt sympy==1.14.0 && /opt/omr-venv/bin/python -c "import cv2,numpy,sympy"
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json config.json ./
COPY server ./server
COPY shared ./shared
COPY tools ./tools
COPY scripts ./scripts
RUN chmod 755 /app/scripts/docker-entrypoint.sh
ENV NODE_ENV=production PORT=4700 SMARTEXAM_DATA_DIR=/var/data SMARTEXAM_REQUIRE_DISK=1 SMARTEXAM_SQLITE_SYNC=FULL SMARTEXAM_PYTHON=/opt/omr-venv/bin/python SMARTEXAM_DEMO=false
EXPOSE 4700
ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
CMD ["node","server/index.mjs"]
