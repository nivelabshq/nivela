#!/usr/bin/env bash
# Brings the API up on Azure: registry, PostgreSQL, image and Container App.
#
# Safe to run again: it creates what is missing and updates the API image.
# The Container Apps environment is kept by down.sh, so the API URL stays the same between runs.
# Everything it creates is tagged project=nivela; it never changes other resources in the group.
#
# Usage: infra/azure/up.sh

source "$(dirname "$0")/common.sh"

select_subscription
load_env
[ -n "${OPENAI_API_KEY:-}" ] || fail "OPENAI_API_KEY is empty in $ENV_FILE."
[ -n "${WEB_ORIGIN:-}" ] || fail "WEB_ORIGIN is empty in $ENV_FILE."
command -v docker >/dev/null || fail "Docker is required to build the API image."

# Secrets generated once and kept in .env.azure, so a restored backup still matches its password.
if [ -z "${ADMIN_TOKEN:-}" ]; then
  ADMIN_TOKEN="$(openssl rand -hex 24)"
  set_env_value ADMIN_TOKEN "$ADMIN_TOKEN"
fi
if [ -z "${PG_ADMIN_PASSWORD:-}" ]; then
  PG_ADMIN_PASSWORD="$(openssl rand -hex 24)"
  set_env_value PG_ADMIN_PASSWORD "$PG_ADMIN_PASSWORD"
fi

# PostgreSQL may live in another region when $LOCATION has no capacity for it (RegionalAllocationFailed).
PG_LOCATION="${PG_LOCATION:-$LOCATION}"
log "Checking region $PG_LOCATION for PostgreSQL"
pg_restricted="$(az rest --method get \
  --url "https://management.azure.com/subscriptions/$SUBSCRIPTION_ID/providers/Microsoft.DBforPostgreSQL/locations/$PG_LOCATION/capabilities?api-version=2024-08-01" \
  --query "value[0].restricted" -o tsv 2>/dev/null || true)"
[ "$pg_restricted" != "Enabled" ] || fail "This subscription cannot create PostgreSQL in $PG_LOCATION. Set PG_LOCATION=<region> in $ENV_FILE."
# An existing group may sit in another region: its resources can still live in $LOCATION.
group_location="$(az group show -n "$RESOURCE_GROUP" --query location -o tsv 2>/dev/null || true)"

log "Resource providers"
# Registering needs rights on the whole subscription, so it only runs when a provider is missing.
for provider in Microsoft.App Microsoft.ContainerRegistry Microsoft.DBforPostgreSQL Microsoft.OperationalInsights; do
  if [ "$(az provider show -n "$provider" --query registrationState -o tsv 2>/dev/null)" != "Registered" ]; then
    az provider register --namespace "$provider" -o none
  fi
done

log "Resource group $RESOURCE_GROUP ($LOCATION)"
if [ -z "$group_location" ]; then
  az group create -n "$RESOURCE_GROUP" -l "$LOCATION" --tags "$TAG_KEY=$TAG_VALUE" -o none
fi

log "Container Apps environment"
if ! exists az containerapp env show -g "$RESOURCE_GROUP" -n "$ENVIRONMENT"; then
  az containerapp env create -g "$RESOURCE_GROUP" -n "$ENVIRONMENT" -l "$LOCATION" --logs-destination none \
    --tags "$TAG_KEY=$TAG_VALUE" -o none
fi

log "Container registry $REGISTRY"
if ! exists az acr show -g "$RESOURCE_GROUP" -n "$REGISTRY"; then
  az acr create -g "$RESOURCE_GROUP" -n "$REGISTRY" -l "$LOCATION" --sku Basic --admin-enabled true \
    --tags "$TAG_KEY=$TAG_VALUE" -o none
fi

log "Building and pushing the API image (linux/amd64)"
TAG="$(git -C "$ROOT" rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
IMAGE="${REGISTRY}.azurecr.io/${APP}:${TAG}"
# A registry created a moment ago may answer 404 for a short while: retry the login.
for attempt in $(seq 1 12); do
  if az acr login -n "$REGISTRY" >/dev/null 2>&1; then break; fi
  [ "$attempt" -lt 12 ] || fail "Could not log in to $REGISTRY."
  sleep 10
done
docker buildx build --platform linux/amd64 -f "$ROOT/apps/api/Dockerfile" -t "$IMAGE" --push "$ROOT"

log "PostgreSQL server $DB_SERVER (takes a few minutes the first time)"
if ! db_exists; then
  az postgres flexible-server create -g "$RESOURCE_GROUP" -n "$DB_SERVER" -l "$PG_LOCATION" \
    --tier Burstable --sku-name "${PG_SKU:-Standard_B1ms}" --storage-size 32 --version "$PG_VERSION" \
    --admin-user "$DB_ADMIN" --admin-password "$PG_ADMIN_PASSWORD" \
    --public-access Enabled --zonal-resiliency Disabled --tags "$TAG_KEY=$TAG_VALUE" --yes -o none
fi
# Each step below checks its own state, so a run interrupted halfway can simply be repeated.
if [ "$(az postgres flexible-server show -g "$RESOURCE_GROUP" -n "$DB_SERVER" --query network.publicNetworkAccess -o tsv)" != "Enabled" ]; then
  az postgres flexible-server update -g "$RESOURCE_GROUP" -n "$DB_SERVER" --public-access Enabled --yes -o none
fi
# 0.0.0.0 lets services running in Azure (the Container App) reach the server.
az postgres flexible-server firewall-rule create -g "$RESOURCE_GROUP" --server-name "$DB_SERVER" \
  --name allow-azure --start-ip-address 0.0.0.0 --end-ip-address 0.0.0.0 -o none
created_db=false
if ! exists az postgres flexible-server db show -g "$RESOURCE_GROUP" --server-name "$DB_SERVER" --name "$DB_NAME"; then
  az postgres flexible-server db create -g "$RESOURCE_GROUP" --server-name "$DB_SERVER" --name "$DB_NAME" -o none
  created_db=true
fi

backup="$(latest_backup)"
if [ "$created_db" = true ] && [ -n "$backup" ]; then
  log "Restoring $(basename "$backup")"
  allow_local_ip
  pg_client pg_restore --no-owner --no-privileges --dbname "$(db_url)" "/backups/$(basename "$backup")"
fi

log "API Container App"
ACR_USER="$(az acr credential show -n "$REGISTRY" --query username -o tsv)"
ACR_PASSWORD="$(az acr credential show -n "$REGISTRY" --query 'passwords[0].value' -o tsv)"
SECRETS=(
  "database-url=$(db_url)"
  "admin-token=$ADMIN_TOKEN"
  "openai-api-key=$OPENAI_API_KEY"
)
ENV_VARS=(
  "DATABASE_URL=secretref:database-url"
  "ADMIN_TOKEN=secretref:admin-token"
  "OPENAI_API_KEY=secretref:openai-api-key"
  "GRADER=openai"
  "OPENAI_MODEL=${OPENAI_MODEL:-gpt-6-luna}"
  "WEB_ORIGIN=$WEB_ORIGIN"
  "BANK_INCLUDE_PENDING=${BANK_INCLUDE_PENDING:-false}"
  "PORT=8080"
)
if exists az containerapp show -g "$RESOURCE_GROUP" -n "$APP"; then
  az containerapp registry set -g "$RESOURCE_GROUP" -n "$APP" --server "${REGISTRY}.azurecr.io" \
    --username "$ACR_USER" --password "$ACR_PASSWORD" -o none
  az containerapp secret set -g "$RESOURCE_GROUP" -n "$APP" --secrets "${SECRETS[@]}" -o none
  az containerapp update -g "$RESOURCE_GROUP" -n "$APP" --image "$IMAGE" \
    --min-replicas "$MIN_REPLICAS" --max-replicas 1 --set-env-vars "${ENV_VARS[@]}" -o none
else
  az containerapp create -g "$RESOURCE_GROUP" -n "$APP" --environment "$ENVIRONMENT" --image "$IMAGE" \
    --registry-server "${REGISTRY}.azurecr.io" --registry-username "$ACR_USER" --registry-password "$ACR_PASSWORD" \
    --ingress external --target-port 8080 --cpu 0.5 --memory 1.0Gi \
    --min-replicas "$MIN_REPLICAS" --max-replicas 1 \
    --secrets "${SECRETS[@]}" --env-vars "${ENV_VARS[@]}" --tags "$TAG_KEY=$TAG_VALUE" -o none
fi

API_URL="https://$(az containerapp show -g "$RESOURCE_GROUP" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv)"

log "Waiting for $API_URL/health"
for _ in $(seq 1 40); do
  if curl -fsS --max-time 10 "$API_URL/health" >/dev/null 2>&1; then
    log "API is up"
    echo "API URL:  $API_URL"
    echo "Web:      $WEB_ORIGIN (VITE_API_URL in Vercel must be $API_URL)"
    echo "Turn it off with infra/azure/down.sh to stop spending credits."
    exit 0
  fi
  sleep 10
done
fail "The API did not answer /health. Check: az containerapp logs show -g $RESOURCE_GROUP -n $APP --tail 50"
