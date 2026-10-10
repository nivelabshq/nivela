#!/usr/bin/env bash
# Turns the API off on Azure to stop spending credits.
#
# Backs up the database to infra/azure/backups first (up.sh restores the latest backup),
# then deletes the Container App, the PostgreSQL server and the registry. The Container Apps
# environment is kept: it costs nothing and keeps the API URL stable.
#
# It only deletes resources tagged project=nivela, one by one, and never a resource group,
# because the group may hold other projects' resources.
#
# Usage: infra/azure/down.sh [--no-backup] [--all]
#   --no-backup  skip the database backup (its data is lost)
#   --all        also delete the Container Apps environment; the API URL changes on the next up.sh

source "$(dirname "$0")/common.sh"

backup=true
everything=false
for arg in "$@"; do
  case "$arg" in
    --no-backup) backup=false ;;
    --all) everything=true ;;
    *) fail "Unknown option: $arg" ;;
  esac
done

select_subscription
load_env

# Deletes one resource only if it carries the Nivela tag.
delete_owned() {
  local label="$1" name="$2" type="$3"
  shift 3
  if [ -z "$(az resource list -g "$RESOURCE_GROUP" --name "$name" --resource-type "$type" --query "[0].id" -o tsv 2>/dev/null)" ]; then
    echo "$label $name: not found."
    return
  fi
  if ! owned "$name" "$type"; then
    echo "$label $name: not tagged $TAG_KEY=$TAG_VALUE, left untouched."
    return
  fi
  log "Deleting $label $name"
  "$@"
}

if owned "$DB_SERVER" Microsoft.DBforPostgreSQL/flexibleServers && [ "$backup" = true ]; then
  log "Backing up the database"
  allow_local_ip
  file="nivela-$(date +%Y%m%d-%H%M%S).dump"
  pg_client pg_dump --format=custom --no-owner --no-privileges --file "/backups/$file" "$(db_url)"
  [ -s "$BACKUP_DIR/$file" ] || fail "The backup is empty; nothing was deleted."
  echo "Saved infra/azure/backups/$file"
fi

delete_owned "Container App" "$APP" Microsoft.App/containerApps \
  az containerapp delete -g "$RESOURCE_GROUP" -n "$APP" --yes -o none
delete_owned "PostgreSQL server" "$DB_SERVER" Microsoft.DBforPostgreSQL/flexibleServers \
  az postgres flexible-server delete -g "$RESOURCE_GROUP" -n "$DB_SERVER" --yes -o none
delete_owned "container registry" "$REGISTRY" Microsoft.ContainerRegistry/registries \
  az acr delete -g "$RESOURCE_GROUP" -n "$REGISTRY" --yes -o none

if [ "$everything" = true ]; then
  delete_owned "Container Apps environment" "$ENVIRONMENT" Microsoft.App/managedEnvironments \
    az containerapp env delete -g "$RESOURCE_GROUP" -n "$ENVIRONMENT" --yes -o none
  log "Nivela is off in $RESOURCE_GROUP. The next up.sh gets a new API URL."
else
  log "API is off. Run infra/azure/up.sh to bring it back with the same URL."
fi
