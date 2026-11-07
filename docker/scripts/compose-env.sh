# compose-env.sh — Resolve compose file + env file pair for an environment.
#
# Usage (source this file):
#   source docker/scripts/compose-env.sh development
#   echo "$COMPOSE_FILE $ENV_FILE"
#
# Pairing rules (mandatory):
#   development  -> docker/docker-compose.development.yml        + docker/.env.fresh.development
#                   (includes docker/docker-compose.infrastructure.development.yml)
#   staging      -> docker/docker-compose.staging.yml            + docker/.env.fresh.staging
#                   (uses docker/docker-compose.infrastructure.staging.yml)
#
# Production is NOT supported yet (no docker/docker-compose.prod.yml).
#
# Refuses to run if no env is specified, or the resolved files don't exist.

set -euo pipefail

ENV_NAME="${1:-}"
if [[ -z "${ENV_NAME}" ]]; then
    echo "ERROR: environment name is required." >&2
    echo "Usage: source docker/scripts/compose-env.sh <development|staging>" >&2
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${DOCKER_DIR}/.." && pwd)"

case "${ENV_NAME}" in
    development|dev)
        COMPOSE_FILE="${DOCKER_DIR}/docker-compose.development.yml"
        INFRA_FILE="${DOCKER_DIR}/docker-compose.infrastructure.development.yml"
        ENV_FILE="${DOCKER_DIR}/.env.fresh.development"
        ;;
    staging|stg)
        COMPOSE_FILE="${DOCKER_DIR}/docker-compose.staging.yml"
        INFRA_FILE="${DOCKER_DIR}/docker-compose.infrastructure.staging.yml"
        ENV_FILE="${DOCKER_DIR}/.env.fresh.staging"
        ;;
    production|prod)
        echo "ERROR: production chưa được hỗ trợ (thiếu docker/docker-compose.prod.yml)." >&2
        echo "Production is not supported yet (docker/docker-compose.prod.yml is missing)." >&2
        exit 1
        ;;
    *)
        echo "ERROR: unknown environment '${ENV_NAME}'" >&2
        echo "Valid: development | staging" >&2
        exit 1
        ;;
esac

if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "ERROR: compose file not found: ${COMPOSE_FILE}" >&2
    exit 1
fi
if [[ ! -f "${ENV_FILE}" ]]; then
    echo "ERROR: env file not found: ${ENV_FILE}" >&2
    echo "Each compose file must pair with its own .env file (.env.fresh.development / .env.fresh.staging)." >&2
    exit 1
fi

# Refuse to silently fall back to .env
if [[ -f "${REPO_ROOT}/.env" ]]; then
    echo "ERROR: bare .env file detected at ${REPO_ROOT}/.env." >&2
    echo "This project forbids a generic .env. Docker compose must use docker/.env.fresh.development hoặc docker/.env.fresh.staging." >&2
    exit 1
fi

export COMPOSE_FILE ENV_FILE
if [[ -n "${INFRA_FILE:-}" ]]; then
    export INFRA_FILE
fi

echo "[compose-env] env=${ENV_NAME}"
echo "  COMPOSE_FILE = ${COMPOSE_FILE}"
echo "  ENV_FILE     = ${ENV_FILE}"
if [[ -n "${INFRA_FILE:-}" ]]; then
    echo "  INFRA_FILE   = ${INFRA_FILE}"
fi
