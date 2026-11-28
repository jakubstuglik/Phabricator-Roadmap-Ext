#!/bin/bash
set -euo pipefail

cd /srv/phabricator

host="${MYSQL_HOST:-mysql}"
user="${MYSQL_USER:-root}"
pass="${MYSQL_PASS:-phabricator}"
base_uri="${PHABRICATOR_URI:-http://phabricator.localtest.me:8088/}"

echo "Waiting for MySQL at ${host}..."
ready=0
for _ in $(seq 1 60); do
  if php -r "exit(@mysqli_connect(getenv('MYSQL_HOST'), getenv('MYSQL_USER'), getenv('MYSQL_PASS')) ? 0 : 1);"; then
    ready=1
    break
  fi
  sleep 2
done
if [ "$ready" -ne 1 ]; then
  echo "MySQL did not become ready." >&2
  exit 1
fi

mkdir -p conf/local /var/repo /var/tmp/phd
if [ ! -f conf/local/local.json ]; then
  cat > conf/local/local.json <<EOF
{
  "mysql.host": "${host}",
  "mysql.user": "${user}",
  "mysql.pass": "${pass}",
  "phabricator.base-uri": "${base_uri}",
  "phabricator.developer-mode": true,
  "pygments.enabled": false,
  "repository.default-local-path": "/var/repo",
  "storage.local-disk.path": "/var/repo/files",
  "phd.user": "www-data",
  "auth.require-approval": false
}
EOF
  chmod 644 conf/local/local.json
fi

mkdir -p /var/repo/files
chown -R www-data:www-data /var/repo /var/tmp/phd

echo "Upgrading storage..."
./bin/storage upgrade --force

if [ ! -f /var/repo/.seeded ]; then
  echo "Seeding admin user and 2.xxx release projects..."
  php /opt/phabricator-seed/seed.php
  touch /var/repo/.seeded
  chown www-data:www-data /var/repo/.seeded
fi

echo "Starting daemons..."
sudo -u www-data ./bin/phd start || echo "phd did not start; the web UI still works."

exec apache2-foreground
