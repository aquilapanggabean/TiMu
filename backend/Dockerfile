# Hardened Multi-stage Dockerfile for TiMu Rust Backend (Render / AWS / Docker Compose ready)
FROM rust:1-bookworm AS builder

WORKDIR /app
COPY Cargo.toml Cargo.lock ./
# Pre-cache dependency build layer cleanly
RUN mkdir -p src && echo "fn main() {}" > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src

COPY src ./src
COPY migrations ./migrations
RUN touch src/main.rs && cargo build --release --locked

FROM gcr.io/distroless/cc-debian12:nonroot AS runtime

WORKDIR /app
COPY --from=builder --chown=nonroot:nonroot /app/target/release/timu-backend /usr/local/bin/timu-backend
COPY --from=builder --chown=nonroot:nonroot /app/migrations ./migrations

USER nonroot:nonroot
ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/timu-backend"]
