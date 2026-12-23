# ============================================================================
# thefeelingsdiary — Makefile
# ----------------------------------------------------------------------------
# Единая точка входа. `make help` — список целей.
# Требуется Node 24 (см. .nvmrc): на Node 25 jsdom теряет localStorage.
# ============================================================================

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

YARN ?= yarn
GITLEAKS ?= gitleaks

.PHONY: help node-check install dev build preview lint lint-critical lint-fix \
        format format-check type-check test test-coverage e2e check ci-critical \
        secrets-scan assets-check bundle-check styles-check golden-check privacy-check pwa-check \
        metrics metrics-check bench-airflow bench-airflow-trigger bench-airflow-down storage-bench kdf-bench clean

help: ## Список целей
	@printf "\n\033[1mthefeelingsdiary\033[0m — локальный дневник чувств\n\n"
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'
	@printf "\n"

node-check: ## Проверить, что Node соответствует .nvmrc
	@node -e "const fs = require('node:fs'); const want = fs.readFileSync('.nvmrc', 'utf8').trim().split('.')[0]; const have = process.versions.node.split('.')[0]; if (want !== have) { console.error('✗ Node ' + process.versions.node + ' не соответствует .nvmrc (' + fs.readFileSync('.nvmrc', 'utf8').trim() + '). Node 25 ломает localStorage в jsdom — переключитесь: nvm use'); process.exit(1); } console.log('✓ Node ' + process.versions.node);"

install: node-check ## Установить зависимости (yarn install)
	$(YARN) install

dev: node-check ## Dev-сервер Vite
	$(YARN) dev

build: node-check ## Продакшн-сборка (type-check + vite build)
	$(YARN) build

preview: ## Предпросмотр собранного бандла
	$(YARN) preview

lint: ## ESLint по всему проекту
	$(YARN) lint

lint-critical: ## ESLint: только ошибки (быстро, для pre-push)
	$(YARN) lint:critical

lint-fix: ## ESLint с автоисправлением
	$(YARN) lint:fix

format: ## Prettier: записать
	$(YARN) format

format-check: ## Prettier: проверить
	$(YARN) format:check

type-check: ## TypeScript без эмита
	$(YARN) type-check

test: ## Vitest (один прогон)
	$(YARN) test

test-coverage: ## Vitest с покрытием
	$(YARN) test:coverage

e2e: node-check ## Playwright e2e: CRUD/поиск/миграция/0 cross-origin/офлайн/согласие (TFD-1.13, ADR-007)
	VITE_YM_COUNTER_ID=99999999 $(YARN) build
	$(YARN) e2e

check: lint type-check test build assets-check bundle-check styles-check golden-check privacy-check pwa-check metrics-check ## Полная локальная проверка (собирает dist)

ci-critical: node-check lint-critical format-check type-check styles-check privacy-check pwa-check metrics-check ## Быстрый гейт (pre-push, < 30 с)

secrets-scan: ## gitleaks по индексированным изменениям
	@if command -v $(GITLEAKS) >/dev/null 2>&1; then \
	  $(GITLEAKS) protect --staged --no-color; \
	else \
	  echo "⚠ gitleaks не установлен — проверка пропущена (см. docs/HANDOFF.md)"; \
	fi

assets-check: ## Манифест ассетов и бюджет WASM (ADR-003)
	node scripts/check-assets.mjs

bundle-check: ## Бюджет первого экрана: JS ≤ 150 КиБ gzip (SPEC §6)
	node scripts/check-bundle.mjs

styles-check: ## Контракт типографики/каркаса старого сайта и локальные шрифты (TFD-1.17)
	node scripts/check-styles.mjs

golden-check: ## ML-инварианты: константы кода ↔ docs/GOLDEN-RULES.md
	node scripts/check-golden-rules.mjs

privacy-check: ## Приватность: 0 analytics, referrer no-referrer, CSP в сборке (TFD-1.9)
	node scripts/check-privacy.mjs

pwa-check: ## PWA: манифест installable, service worker, link rel=manifest (TFD-1.10)
	node scripts/check-pwa.mjs

bench-airflow: ## Поднять bench-стек Airflow+MLflow (TFD-2.5.4)
	docker compose -f docker-compose.bench.yml up airflow-init
	docker compose -f docker-compose.bench.yml up -d postgres mlflow airflow-webserver airflow-scheduler

bench-airflow-trigger: ## Ручной запуск bench_dag в поднятом стеке (TFD-2.5.4)
	docker compose -f docker-compose.bench.yml exec airflow-scheduler airflow dags trigger bench_dag

bench-airflow-down: ## Остановить bench-стек (TFD-2.5.4)
	docker compose -f docker-compose.bench.yml down

clean: ## Удалить артефакты сборки
	rm -rf dist coverage node_modules/.vite .vite

metrics: ## Пересчитать docs/METRICS.md по корпусу (CORPUS=<dir> или LEGACY=<file>)
	@if [ -n "$(CORPUS)" ]; then \
	  node scripts/metrics.mjs --corpus "$(CORPUS)" --write docs/METRICS.md; \
	elif [ -n "$(LEGACY)" ]; then \
	  node scripts/metrics.mjs --legacy "$(LEGACY)" --write docs/METRICS.md; \
	else \
	  echo "✗ Укажите CORPUS=<dir> (Telegram-экспорты) или LEGACY=<file.json>"; exit 1; \
	fi

metrics-check: ## Детерминизм метрик и docs/METRICS.md (TFD-1.15)
	node scripts/metrics.mjs --check

storage-bench: ## Бенч хранилища: IndexedDB vs sqlite-wasm (TFD-3.8)
	BENCH_WRITE=1 node scripts/storage_bench.mjs
	yarn playwright test --config playwright.bench.config.ts benchmarks/browser/idb-bench.spec.ts --reporter=line

kdf-bench: ## Бенч KDF: PBKDF2 vs Argon2id (TFD-3.7)
	BENCH_WRITE=1 node scripts/kdf_bench.mjs
