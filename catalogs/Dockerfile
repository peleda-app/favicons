ARG BASE=ghcr.io/peleda-app/favicons:main
FROM ${BASE} AS catalogs
ARG LICENSES="MIT"
COPY bundle /catalogs
ENV FAVICONS_CACHE__SEED=/catalogs
LABEL org.opencontainers.image.title="favicons with catalogs" \
      org.opencontainers.image.description="favicons with ready-made icon catalogs; each catalog keeps its own license, see /catalogs/NOTICE" \
      org.opencontainers.image.licenses="${LICENSES}" \
      org.opencontainers.image.source="https://github.com/peleda-app/favicons"

FROM catalogs AS site
COPY site /site
ENV FAVICONS_SERVER__SITE_DIR=/site \
    FAVICONS_CREATE__ENABLED=true \
    FAVICONS_DEMO=locked
