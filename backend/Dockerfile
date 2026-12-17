# Hardened Multi-stage Static Musl Dockerfile for TiMu Rust Backend
FROM rust:1-alpine AS builder
RUN apk add --no-cache build-base cmake perl linux-headers musl-dev

WORKDIR /app
COPY Cargo.toml Cargo.lock ./
ENV RUSTFLAGS="-C target-feature=+crt-static"
# Pre-cache dependency build layer cleanly
RUN mkdir -p src && echo "fn main() {}" > src/main.rs \
    && cargo build --release --locked --target x86_64-unknown-linux-musl \
    && rm -rf src

COPY src ./src
COPY migrations ./migrations
RUN touch src/main.rs && cargo build --release --locked --target x86_64-unknown-linux-musl

FROM gcr.io/distroless/static-debian12:nonroot AS runtime

WORKDIR /app
COPY --from=builder --chown=nonroot:nonroot /app/target/x86_64-unknown-linux-musl/release/timu-backend /usr/local/bin/timu-backend
COPY --from=builder --chown=nonroot:nonroot /app/migrations ./migrations

USER nonroot:nonroot
ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/timu-backend"]
