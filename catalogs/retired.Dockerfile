ARG BASE=ghcr.io/peleda-app/favicons:catalogs
FROM ${BASE}
ENV FAVICONS_SERVER__RETIRED_IMAGE=true
LABEL org.opencontainers.image.title="favicons.page (moved)" \
      org.opencontainers.image.description="Moved: use ghcr.io/peleda-app/favicons:catalogs, nothing else changes"
