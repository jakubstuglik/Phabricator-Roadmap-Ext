# Stock Phabricator matching the company install:
#   phabricator e7d3bae2  (stable) Promote 2021 Week 11, 2021-03-12
#   arcanist    5d9e971a  (stable) Promote 2021 Week 11, 2021-03-12
#   PHP 5.6
#
# That Phabricator refuses PHP 7.0 and allows PHP 5. PHP 5.6.40 is what
# the company server reports.

FROM php:5.6-apache

RUN set -eux; \
    printf '%s\n' \
      'deb [trusted=yes] http://archive.debian.org/debian stretch main' \
      'deb [trusted=yes] http://archive.debian.org/debian-security stretch/updates main' \
      > /etc/apt/sources.list; \
    printf 'Acquire::Check-Valid-Until "false";\n' > /etc/apt/apt.conf.d/99no-check-valid; \
    apt-get update; \
    apt-get install -y --allow-unauthenticated --no-install-recommends \
      git \
      ca-certificates \
      sudo \
      libpng-dev \
      libjpeg62-turbo-dev \
      libfreetype6-dev \
      zlib1g-dev \
      ; \
    docker-php-ext-configure gd \
      --with-freetype-dir=/usr/include/ \
      --with-jpeg-dir=/usr/include/; \
    docker-php-ext-install -j"$(nproc)" gd mysqli pcntl mbstring opcache zip; \
    a2enmod rewrite; \
    rm -rf /var/lib/apt/lists/*

# Full history of stable, then pin. A shallow clone of today's stable tip
# would not contain the March 2021 commits.
RUN set -eux; \
    git clone --branch stable --single-branch \
      https://github.com/phacility/phabricator.git /srv/phabricator; \
    git -C /srv/phabricator checkout --detach e7d3bae2cc3fb5f462a6304dd0c243740442cdf9; \
    git clone --branch stable --single-branch \
      https://github.com/phacility/arcanist.git /srv/arcanist; \
    git -C /srv/arcanist checkout --detach 5d9e971ab0e0ac0b7b15f4023336a253e78a60e1; \
    mkdir -p /srv/phabricator/src/extensions /var/repo /var/tmp/phd; \
    chown -R www-data:www-data /var/repo /var/tmp/phd

COPY php.ini /usr/local/etc/php/conf.d/phabricator.ini
COPY apache.conf /etc/apache2/sites-available/000-default.conf
COPY entrypoint.sh /usr/local/bin/phabricator-entrypoint
COPY seed.php /opt/phabricator-seed/seed.php
RUN chmod +x /usr/local/bin/phabricator-entrypoint \
 && sed -i 's/\r$//' /usr/local/bin/phabricator-entrypoint /opt/phabricator-seed/seed.php

WORKDIR /srv/phabricator
EXPOSE 80
ENTRYPOINT ["phabricator-entrypoint"]
