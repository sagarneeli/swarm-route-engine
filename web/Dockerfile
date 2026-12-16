# Build from the repository root: docker build -f web/Dockerfile .
FROM rust:1.100.1-alpine@sha256:2f8c15e04967a212aa08ed42123f793030e0db65b3d5da840b54cc48ef4bd51b AS engine
RUN apk add --no-cache bash musl-dev && rustup target add wasm32-unknown-unknown
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates crates
COPY scripts/build-wasm.sh scripts/
# Both images build at once, so each needs its own cache.
RUN --mount=type=cache,id=web-registry,target=/usr/local/cargo/registry \
    --mount=type=cache,id=web-target,target=/src/target \
    --mount=type=cache,target=/src/.tools \
    mkdir -p web/src/engine && scripts/build-wasm.sh

FROM node:24.24.0-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS site
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts
COPY data /src/data
COPY web .
COPY --from=engine /src/web/src/engine/pkg src/engine/pkg
# Empty means the API shares this site's address, as it does in Compose.
ARG VITE_API_URL=
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7
# Alpine publishes security fixes faster than the base image is rebuilt.
USER root
RUN apk upgrade --no-cache
USER 101
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=site /src/web/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:8080/"]
