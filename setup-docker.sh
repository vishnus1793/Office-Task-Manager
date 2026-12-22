#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then echo 'Existing .env preserved'; exit 0; fi
umask 077
{
  printf 'APP_PORT=3001\nBIND_ADDRESS=127.0.0.1\nFRONTEND_URL=http://localhost:3001\n'
  printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 32)"
  printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
  printf 'MFA_ENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)"
} > .env
