#!/bin/sh
# Assemble les fichiers du jeu dans dist/, embarqués dans les apps iOS et Android (Capacitor)
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist
cp index.html style.css manifest.webmanifest logo.webp icon-192.png icon-512.png apple-touch-icon.png dist/
cp -R src vendor dist/
echo "dist/ prêt : $(find dist -type f | wc -l | tr -d ' ') fichiers"
