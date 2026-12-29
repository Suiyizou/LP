FROM node:24-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git openssl poppler-utils \
    && rm -rf /var/lib/apt/lists/*

RUN git init . \
    && git remote add origin https://github.com/butterfly99800-beep/oceanscope.git \
    && git fetch --depth=1 origin 6456d90f8cf29dac0c40c783ce987b71bf83b4d1 \
    && git checkout --detach FETCH_HEAD \
    && rm -rf .git

RUN npm ci --no-audit --no-fund \
    && npx --no-install playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*
RUN export DATABASE_URL=mysql://build:build@127.0.0.1:3306/oceanscope \
    && npm run db:generate \
    && npm run build \
    && chown -R node:node /app

USER node
ENV NODE_ENV=production
EXPOSE 3100
CMD ["/bin/sh", "-ec", "npm run db:deploy && npm run db:import:ports && exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3100"]
