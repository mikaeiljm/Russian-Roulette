#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if [ ! -x ./pocketbase ]; then
  echo "PocketBase binary is missing. Put the official PocketBase v0.43.0 executable at backend/pocketbase, then rerun this script." >&2
  exit 1
fi

./pocketbase migrate up --dir=./pb_data
exec ./pocketbase serve --http=127.0.0.1:8090 --dir=./pb_data
