#!/usr/bin/env bash
# Builds the browser engine into web/src/engine/pkg.
set -euo pipefail
cd "$(dirname "$0")/.."

# The command must match the library version exactly.
version=$(awk '/^name = "wasm-bindgen"$/ { getline; gsub(/version = |"/, ""); print }' Cargo.lock)
bindgen=.tools/bin/wasm-bindgen
if ! "$bindgen" --version 2>/dev/null | grep -qF "$version"; then
  cargo install wasm-bindgen-cli --version "$version" --locked --root .tools
fi

cargo build --release -p engine-wasm --target wasm32-unknown-unknown
"$bindgen" --target web --out-dir web/src/engine/pkg \
  target/wasm32-unknown-unknown/release/engine_wasm.wasm
