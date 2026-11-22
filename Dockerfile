FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6 AS production

COPY --chown=nginx:nginx dist/ /srv/featforge/
COPY --chown=nginx:nginx .docker/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080
