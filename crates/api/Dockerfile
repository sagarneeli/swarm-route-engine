# Build from the repository root: docker build -f crates/api/Dockerfile .
FROM rust:1.100.1-alpine@sha256:2f8c15e04967a212aa08ed42123f793030e0db65b3d5da840b54cc48ef4bd51b AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates crates
# Both images build at once, so each needs its own cache.
RUN --mount=type=cache,id=api-registry,target=/usr/local/cargo/registry \
    --mount=type=cache,id=api-target,target=/src/target \
    cargo build --release --locked -p api && cp target/release/api /api

FROM gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab
COPY --from=build /api /api
COPY data/graphs /data/graphs
COPY data/LICENSE /data/LICENSE
ENV GRAPHS_DIR=/data/graphs PORT=8080
EXPOSE 8080
USER nonroot
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s CMD ["/api", "healthcheck"]
ENTRYPOINT ["/api"]
