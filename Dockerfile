# Multi-stage production Dockerfile for Manacle Heavy Metal Web Application
# Runtime: PHP 8.4 + FrankenPHP / Nginx & PHP-FPM
# Node: 22 LTS for Vite Asset Compilation

# --- Stage 1: Build Assets ---
FROM node:22-alpine AS node-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY resources resources/
COPY vite.config.js tailwind.config.js postcss.config.js ./
RUN npm run build

# --- Stage 2: Production PHP Runtime ---
FROM php:8.4-cli-alpine AS production

# Install system dependencies and PHP extensions
RUN apk add --no-cache \
    curl \
    libpng-dev \
    libxml2-dev \
    libzip-dev \
    zip \
    unzip \
    sqlite-dev \
    oniguruma-dev

RUN docker-php-ext-install \
    pdo_sqlite \
    mbstring \
    xml \
    ctype \
    bcmath \
    opcache

# Install Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

# Copy application files
COPY . .
# Copy compiled frontend assets from Stage 1
COPY --from=node-builder /app/public/build ./public/build

# Install production PHP dependencies without dev packages
RUN composer install --no-dev --prefer-dist --optimize-autoloader --no-progress --no-interaction

# Set up storage and cache permissions
RUN chown -R www-data:www-data /var/www/html/storage /var/www/html/bootstrap/cache \
    && chmod -R 775 /var/www/html/storage /var/www/html/bootstrap/cache

# Production PHP OPcache tuning
RUN echo "opcache.enable_cli=1" >> /usr/local/etc/php/conf.d/docker-php-ext-opcache.ini \
    && echo "opcache.memory_consumption=128" >> /usr/local/etc/php/conf.d/docker-php-ext-opcache.ini \
    && echo "opcache.interned_strings_buffer=8" >> /usr/local/etc/php/conf.d/docker-php-ext-opcache.ini \
    && echo "opcache.max_accelerated_files=10000" >> /usr/local/etc/php/conf.d/docker-php-ext-opcache.ini \
    && echo "opcache.revalidate_freq=2" >> /usr/local/etc/php/conf.d/docker-php-ext-opcache.ini

EXPOSE 8080

# Production startup entrypoint with artisan optimization
CMD php artisan config:cache \
    && php artisan route:cache \
    && php artisan view:cache \
    && php artisan migrate --force \
    && php -S 0.0.0.0:8080 -t public
