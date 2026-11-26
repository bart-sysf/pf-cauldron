FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS production

COPY --chown=nginx:nginx dist/ /srv/featforge/
COPY --chown=nginx:nginx .docker/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080
