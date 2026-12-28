FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS production

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /srv/featforge
COPY --chown=node:node dist/ ./dist/
USER node

EXPOSE 8080
CMD ["node", "dist/server/entry.mjs"]
