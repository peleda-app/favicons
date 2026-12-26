FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine AS web
WORKDIR /web
COPY web/package.json web/bun.lock ./
RUN bun install --frozen-lockfile
COPY web ./
RUN bun run build

FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY Cargo.toml Cargo.lock build.rs ./
COPY src ./src
COPY site ./site
COPY --from=web /web/dist ./web/dist
RUN REQUIRE_STUDIO=1 cargo build --release --locked \
    && cp target/release/favicons /favicons \
    && mkdir -p /rootfs/run/favicons /rootfs/var/cache/favicons

FROM scratch
COPY --from=build /favicons /favicons
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build --chown=65534:65534 /rootfs/ /
COPY NOTICE LICENSE /licenses/
COPY web/licenses /licenses/web/
COPY config.example.toml /etc/favicons/config.toml
USER 65534:65534
ENV FAVICONS_CONFIG=/etc/favicons/config.toml \
    SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
EXPOSE 8080
ENTRYPOINT ["/favicons"]
