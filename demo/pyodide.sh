#!/bin/sh
# Pyodide's whole distribution, which demo/build.py takes the demo's Python from: sh demo/pyodide.sh <a new folder>
set -e
VERSION=314.0.8
SHA256=ce4ac9b450c22b1cee278ddda7c12ee5b83acb1f967d0675fff189be6739e574
mkdir -p "$1"
curl -fsSL --retry 3 -o "$1/pyodide.tar.bz2" "https://github.com/pyodide/pyodide/releases/download/$VERSION/pyodide-$VERSION.tar.bz2"
echo "$SHA256  $1/pyodide.tar.bz2" | sha256sum -c -
tar -xjf "$1/pyodide.tar.bz2" -C "$1"
rm "$1/pyodide.tar.bz2"
