# MANACLE — Official Heavy Metal Web Application

A modern, high-performance web portal for the heavy metal band **MANACLE** (Toronto, Canada). Built with **Laravel 11.x**, **PHP 8.4+**, **Tailwind CSS**, and **Vite** on Node.js 22 LTS, engineered for container deployment fronted by Cloudflare CDN edge caching.

---

## ⚡ Technical Stack

- **Framework:** Laravel 11.x
- **Runtime:** PHP 8.4+ (CLI / FPM / FrankenPHP)
- **Frontend / Styles:** Blade Components + Tailwind CSS
- **Bundler:** Vite 6 + Node.js 22 LTS
- **Database:** SQLite (default for development/portable production) / PostgreSQL / MySQL
- **CI / CD:** GitHub Actions (`.github/workflows/ci.yml` & `deploy.yml`)
- **Hosting / Edge Strategy:** Multi-stage Docker container deployed behind Cloudflare (CDN edge caching, DNS, SSL, WAF).

---

## 🎸 Website Features

- **Hero & Identity:** Visual atmospheric branding, band logo, high-contrast typography, and instant streaming platform links (Spotify, Bandcamp, YouTube, Instagram).
- **Discography & Media:** Release catalog with tracklists, duration counters, label information, and player links.
- **Tour Dates / Live Shows:** Upcoming tour dates and festival appearances with live ticket status indicators and RSVP actions.
- **Booking & Press (EPK):** Electronic press kit download link and inquiry contact form with CSRF protection and server validation.

---

## 🚀 Local Development Setup

### 1. Requirements
- PHP 8.4+
- Composer 2.x
- Node.js 22 LTS & npm

### 2. Installation
```bash
# Clone the repository
git clone https://github.com/GHCANX/manacle.git
cd manacle

# Install backend dependencies
composer install

# Install frontend dependencies
npm install

# Setup environment configuration
cp .env.example .env
php artisan key:generate

# Initialize database
touch database/database.sqlite
php artisan migrate

# Compile assets
npm run build
```

### 3. Running Locally
Run the development servers:
```bash
# Terminal 1: Laravel development server
php artisan serve

# Terminal 2: Vite hot module reloading
npm run dev
```
Visit `http://localhost:8000` in your browser.

### 4. Running Tests
```bash
php artisan test
```

---

## 🛠️ GitHub Repository Initialization (`gh`)

To create and push to a remote GitHub repository using the GitHub CLI:

```bash
# Create remote repository and push main branch
gh repo create manacle --public --source=. --remote=origin --push
```

---

## 📦 Containerization & Deployment

### Run via Docker Compose
```bash
docker compose up -d --build
```
Access the application on `http://localhost:8080`.

### GitHub Actions Pipelines
1. **CI Pipeline (`.github/workflows/ci.yml`)**:
   - Triggers on push and pull requests to `main`.
   - Tests PHP 8.4 environment, validates composer dependencies, runs migrations on SQLite, and executes PHPUnit/Artisan tests.
   - Sets up Node.js 22 LTS with caching, runs `npm ci`, and tests `npm run build`.

2. **Deployment Pipeline (`.github/workflows/deploy.yml`)**:
   - Automatically triggered on push to `main` upon successful CI check.
   - Builds multi-stage production Docker container with optimized OPcache and compiled Vite assets.
   - Pushes image to GitHub Container Registry (`ghcr.io`).
   - Executes deployment to production host and purges Cloudflare edge cache.
