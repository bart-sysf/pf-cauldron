FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS production

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /srv/featforge
COPY --chown=node:node dist/ ./dist/
USER node

EXPOSE 8080
CMD ["node", "dist/server/entry.mjs"]
