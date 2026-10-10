#!/usr/bin/env bash
# Shared settings and helpers for up.sh and down.sh. Not meant to be run directly.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
ENV_FILE="$HERE/.env.azure"
BACKUP_DIR="$HERE/backups"

# .env.azure may override the defaults below (subscription, resource group, region).
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

# The subscription is picked by the start of its id, set in .env.azure, so no id lands in git.
SUBSCRIPTION_PREFIX="${SUBSCRIPTION_PREFIX:-}"
# Azure for Students subscriptions restrict regions (by policy and, for PostgreSQL, by offer):
# up.sh checks PostgreSQL first; if Azure refuses another resource, try a region where the
# subscription already runs one.
LOCATION="${LOCATION:-centralus}"
# The group may be shared with other projects: the scripts only touch resources tagged as Nivela's.
RESOURCE_GROUP="${RESOURCE_GROUP:-nivela-rg}"
ENVIRONMENT="nivela-env"
APP="nivela-api"
DB_NAME="nivela"
DB_ADMIN="nivela"
PG_VERSION="17"
PG_CLIENT_IMAGE="postgres:17"
# Tag set on everything the scripts create. down.sh deletes only resources that carry it.
TAG_KEY="project"
TAG_VALUE="nivela"
# 0 lets the API scale to zero when idle (first request takes a few seconds); 1 keeps it warm.
MIN_REPLICAS="${MIN_REPLICAS:-0}"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

# Runs a command and reports only whether it succeeded, hiding its output.
exists() { "$@" >/dev/null 2>&1; }

# Selects the subscription for this run and restores the previous default on exit,
# so other `az` work on this machine is not affected.
select_subscription() {
  command -v az >/dev/null || fail "Azure CLI (az) is not installed."
  [ -n "$SUBSCRIPTION_PREFIX" ] || fail "Set SUBSCRIPTION_PREFIX (the first characters of the subscription id) in $ENV_FILE."
  local previous
  previous="$(az account show --query id -o tsv 2>/dev/null || true)"
  SUBSCRIPTION_ID="$(az account list --all --query "[?starts_with(id, '$SUBSCRIPTION_PREFIX')].id | [0]" -o tsv)"
  [ -n "$SUBSCRIPTION_ID" ] || fail "No subscription id starts with $SUBSCRIPTION_PREFIX. Run 'az login' first."
  az account set --subscription "$SUBSCRIPTION_ID"
  if [ -n "$previous" ] && [ "$previous" != "$SUBSCRIPTION_ID" ]; then
    trap "az account set --subscription '$previous'" EXIT
  fi
  echo "Subscription: $(az account show --query name -o tsv)"

  # Registry and database names must be globally unique: derive a short suffix from the subscription.
  local suffix
  suffix="$(printf '%s' "$SUBSCRIPTION_ID" | shasum | cut -c1-6)"
  # The region goes into the registry name: re-creating a registry with a just-deleted name in
  # another region fails for a while because DNS still points to the old one.
  REGISTRY="nivelaacr${suffix}$(printf '%s' "$LOCATION" | tr -cd 'a-z0-9' | cut -c1-8)"
  DB_SERVER="nivela-pg-${suffix}"
}

load_env() {
  [ -f "$ENV_FILE" ] || fail "Missing $ENV_FILE. Copy env.example to .env.azure and fill in OPENAI_API_KEY."
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
}

# Writes KEY=VALUE into .env.azure, replacing the line if the key is already there.
set_env_value() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  grep -v "^${key}=" "$ENV_FILE" >"$tmp" || true
  printf '%s=%s\n' "$key" "$value" >>"$tmp"
  mv "$tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
}

# Whether a resource in the group exists and carries the Nivela tag.
owned() {
  local name="$1" type="$2"
  [ "$(az resource list -g "$RESOURCE_GROUP" --name "$name" --resource-type "$type" \
    --query "[0].tags.${TAG_KEY}" -o tsv 2>/dev/null)" = "$TAG_VALUE" ]
}

db_host() { echo "${DB_SERVER}.postgres.database.azure.com"; }

db_url() { echo "postgresql://${DB_ADMIN}:${PG_ADMIN_PASSWORD}@$(db_host):5432/${DB_NAME}?sslmode=require"; }

db_exists() { exists az postgres flexible-server show -g "$RESOURCE_GROUP" -n "$DB_SERVER"; }

# Allows this machine's public IP through the database firewall (backups and restores run locally).
allow_local_ip() {
  local ip
  ip="$(curl -fsS https://api.ipify.org)" || fail "Could not detect this machine's public IP."
  az postgres flexible-server firewall-rule create -g "$RESOURCE_GROUP" --server-name "$DB_SERVER" \
    --name allow-local --start-ip-address "$ip" --end-ip-address "$ip" -o none
}

# Runs a PostgreSQL client tool in Docker, so no local install or version match is needed.
pg_client() {
  command -v docker >/dev/null || fail "Docker is required for database backups and restores."
  mkdir -p "$BACKUP_DIR"
  docker run --rm -v "$BACKUP_DIR:/backups" "$PG_CLIENT_IMAGE" "$@"
}

latest_backup() { ls -t "$BACKUP_DIR"/*.dump 2>/dev/null | head -1 || true; }
