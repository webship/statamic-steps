#!/usr/bin/env bash
# Build the test site of this pack in a DDEV project, as the Webship Workspace's Statamic plugin builds one: the free
# Solo edition (no licence key, Pro off), from the skeleton and the release pinned below, on a laravel project (nginx,
# PHP 8.4) with no database container (SQLite, file sessions and cache), the free starter kit pinned below (MIT) with
# its sample content and front end, the super user of the suite (its password read from stdin by a PHP script), a
# Replicator field "Sections" in the blog blueprint and a sample entry that fills it, then the app set to production.
# It is what CI runs; on a machine with Docker and DDEV it makes the same site.
#
#   SITE_DIR=<folder>   where the project goes (default: ../statamic-site beside the pack)
#   COUNTS_ONLY=1       build nothing: print what the site holds, one count a line (a run must leave them as it found them)
#   COMPOSER_GITHUB_TOKEN=<token>
#                       optional: Composer in the web container reaches GitHub with this token for the build, not
#                       anonymously (CI passes the workflow's own token). It goes in through stdin, is never printed,
#                       and its auth.json is removed when the build ends.
#
# The site answers at https://statamicsteps.ddev.site (the Control Panel at /cp), the address cucumber.js opens by
# default.
set -euo pipefail

PACK="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-${PACK}/../statamic-site}"
NAME=statamicsteps
URL="https://${NAME}.ddev.site"
# The skeleton, the CMS and the framework it runs on, and the starter kit (MIT), each at the release proven here.
SKELETON=6.5.5
CMS=6.44.2
FRAMEWORK=13.45.0
KIT=statamic/starter-kit-starters-creek
KIT_VERSION=2.0.0
EMAIL=administrator@example.com
PASSWORD='dD.123123ddd'

# The site script in the web container; what is piped in reaches it.
site() {
  ( cd "${SITE_DIR}" && ddev exec "php webship/statamic-site.php $1" )
}

if [ "${COUNTS_ONLY:-}" = 1 ] ; then
  site counts < /dev/null | tr -d '\r' | grep '^{' | python3 -c 'import json, sys
for k, v in sorted(json.load(sys.stdin).items()): print("%s: %s" % (k, v))'
  exit 0
fi

mkdir -p "${SITE_DIR}"
SITE_DIR="$(cd "${SITE_DIR}" && pwd)"
cd "${SITE_DIR}"

ddev config --project-type=laravel --project-name="${NAME}" --docroot=public --php-version=8.4 --nodejs-version=24 \
  --omit-containers=db < /dev/null

echo "Starting the project."
ddev start -y < /dev/null

# A token for GitHub, when one is given: written to Composer's global auth.json in the web container from stdin (never
# on a command line, which ddev exec echoes when a command fails), and removed when the script ends.
if [ -n "${COMPOSER_GITHUB_TOKEN:-}" ] ; then
  python3 -c 'import json, os; print(json.dumps({"github-oauth": {"github.com": os.environ["COMPOSER_GITHUB_TOKEN"]}}))' \
    | ddev exec 'home="$(composer config --global home)" && mkdir -p "$home" && umask 077 && cat > "$home/auth.json"'
  trap '( cd "${SITE_DIR}" && ddev exec '"'"'rm -f "$(composer config --global home)/auth.json"'"'"' < /dev/null ) || true' EXIT
  echo "Composer reaches GitHub with the token given."
fi

echo "The skeleton ${SKELETON}, with the CMS ${CMS} on the framework ${FRAMEWORK}."
ddev composer create-project "statamic/statamic:${SKELETON}" --no-install --no-scripts --no-interaction < /dev/null
ddev composer require "statamic/cms:${CMS}" "laravel/framework:${FRAMEWORK}" --no-update --no-interaction < /dev/null
cp .env.example .env
touch database/database.sqlite
ddev composer install --no-interaction --no-progress < /dev/null
ddev artisan key:generate --ansi < /dev/null > /dev/null

# The free Solo edition: no licence key, Pro off. SQLite, file sessions and cache: no database server.
ddev dotenv set .env --statamic-license-key= --statamic-pro-enabled=false --db-connection=sqlite \
  --session-driver=file --cache-store=file --queue-connection=sync --mail-from-address=webship@example.com < /dev/null > /dev/null

echo "The starter kit ${KIT} ${KIT_VERSION} (MIT), with its sample content."
ddev exec "php please starter-kit:install ${KIT}:${KIT_VERSION} --without-user --clear-site --no-interaction" < /dev/null
ddev npm install --no-audit --no-fund < /dev/null
ddev npm run build < /dev/null

echo "The super user, the Replicator field and the sample entry."
mkdir -p webship
cp "${PACK}/site/statamic-site.php" webship/
python3 -c 'import json, sys; print(json.dumps({"email": sys.argv[1], "name": "administrator", "password": sys.argv[2]}))' "${EMAIL}" "${PASSWORD}" | site user
site replicator < /dev/null
site sample < /dev/null

echo "The app as a live app runs: production, no debug page."
ddev dotenv set .env --app-env=production --app-debug=false < /dev/null > /dev/null
ddev exec "php please stache:refresh && php artisan optimize:clear" < /dev/null > /dev/null

echo "The site: ${URL} (the Control Panel at ${URL}/cp)"
[ -n "${GITHUB_ENV:-}" ] && echo "LAUNCH_URL=${URL}" >> "${GITHUB_ENV}"
exit 0
