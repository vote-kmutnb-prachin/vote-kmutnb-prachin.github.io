# Data server for the election website (server/receiver.mjs + read.mjs).
# Zero npm dependencies; runs as the unprivileged "node" user on a read-only filesystem
# (see deploy/compose.yaml). Only the files listed in .dockerignore get into the image.
FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data SEED_DIR=/app/seed PORT=8088 NODE_OPTIONS=--max-old-space-size=256
WORKDIR /app
RUN echo '{"type":"module"}' > package.json && mkdir /data && chown node:node /data
COPY server/receiver.mjs server/read.mjs server/rules.mjs server/release.mjs server/photo.mjs ./server/
COPY assets/js/schema.js ./assets/js/
COPY data/sample/ ./seed/
USER node
EXPOSE 8088
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8088/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/receiver.mjs"]
