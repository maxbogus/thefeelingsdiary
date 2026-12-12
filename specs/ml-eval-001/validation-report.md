# Validation Report

> fact-check и requirements-critic перед Spec-gate. Что подтверждено, что
> осталось допущением.

## Итог

- Всего утверждений: 8
- Подтверждено: 3
- Допущения: 4
- Нет данных: 1

## Находки fact-check

| #   | Утверждение                                                                    | Статус               | Причина                   | Где в спеке          |
| --- | ------------------------------------------------------------------------------ | -------------------- | ------------------------- | -------------------- |
| 1   | Корпус `telegram-chat-analysis/data/raw` = 228 каталогов, 473 `messages*.html` | подтверждено         | замер каталога 2026-12-12 | brief.md             |
| 2   | `metrics.mjs --corpus` читает формат `messages*.html`                          | подтверждено         | код `scripts/metrics.mjs` | brief.md             |
| 3   | Порог ≥ 0.75 и «не хуже T0 на ≤50»                                             | подтверждено         | `docs/ADR-002` «Приёмка»  | BR-3, FR-5           |
| 4   | Прокси-корпус репрезентативен дневнику                                         | допущение            | не проверено              | Q-1                  |
| 5   | 60 записей достаточно                                                          | допущение            | нет стат. вывода          | Q-2                  |
| 6   | GigaChat-2 согласуется с ручной разметкой                                      | нет данных           | не измерено               | Q-3, R-2             |
| 7   | README-статистика «19 чатов / 54 707»                                          | допущение (устарело) | заменено замером          | hallucination-log #1 |
| 8   | 152-ФЗ применим к локальной обработке ПДн                                      | допущение            | юр. ревью не было         | NFR-6                |

## Требования-critic: находки

Вердикт: **pass_with_notes** — додуманных чисел и слабых AC нет; замечания —
репрезентативность выборки и согласие LLM-эталона, зафиксированы как
допущения, а не сглажены.

| #   | Где     | Статус    | Почему                                          | Fix                      | Severity |
| --- | ------- | --------- | ----------------------------------------------- | ------------------------ | -------- |
| 1   | Q-1/Q-2 | допущение | репрезентативность и размер выборки не доказаны | подтвердить замером      | minor    |
| 2   | R-2/Q-3 | открыт    | согласие LLM↔ручное не измерено                 | калибровка на 20 записях | minor    |

## Противоречия

| Что с чем                                     | Ось    | Решение                                       |
| --------------------------------------------- | ------ | --------------------------------------------- |
| «приватность» vs «передача текста в GigaChat» | данные | spec §6 и NFR-6: передаётся только текст, TLS |

## Что исправить в спеке

- [ ] измерить согласие GigaChat-2 с ручной разметкой (R-2, Q-3);
- [ ] подтвердить репрезентативность прокси-корпуса (Q-1).

## Следующий шаг для человека

1. Измерить согласие GigaChat-2 с ручной разметкой на 20 записях.
2. Подтвердить или снять допущение о репрезентативности прокси-корпуса (Q-1).

## Гейты

> Вердикты гейтов (JSON `checks[]`), проверка — `make check-gate FILE=…/validation-report.md`.

```json
{
  "gate": "BA-gate",
  "status": "passed",
  "checks": [
    {
      "id": "BA-01",
      "status": "pass",
      "evidence": "business-requirements.md AS-IS/TO-BE: нет размеченных меток, решения без чисел"
    },
    {
      "id": "BA-02",
      "status": "pass",
      "evidence": "AC-4/AC-5: agreement >= 0.75 и не хуже T0 на <=50"
    },
    {
      "id": "BA-03",
      "status": "pass",
      "evidence": "personas.md P-1/P-2; brief.md контур: внутренний dev-инструмент, РФ"
    },
    { "id": "BA-04", "status": "pass", "evidence": "jtbd.md J-1..J-3 привязаны к P-1/P-2" },
    {
      "id": "BA-05",
      "status": "pass",
      "evidence": "jtbd.md Связь: J-1->BR-2, J-2->BR-3, J-3->BR-1"
    },
    {
      "id": "BA-06",
      "status": "pass",
      "evidence": "MoSCoW: Must=BR-1..BR-3, Should=BR-5, Could=BR-4"
    },
    {
      "id": "BA-07",
      "status": "na",
      "reason": "тарифов нет: внутренний dev-инструмент без монетизации",
      "evidence": ""
    },
    {
      "id": "BA-08",
      "status": "pass",
      "evidence": "brief.md Ограничения: локальный корпус, 0 сети без ключа, только GigaChat"
    },
    { "id": "BA-09", "status": "pass", "evidence": "open-questions.md Q-1..Q-4" }
  ],
  "missing": [],
  "return_to": ""
}
```

```json
{
  "gate": "SA-gate",
  "status": "passed",
  "checks": [
    { "id": "SA-01", "status": "pass", "evidence": "use-cases.md UC-1..UC-3" },
    { "id": "SA-02", "status": "pass", "evidence": "functional-requirements.md FR-1..FR-6" },
    { "id": "SA-03", "status": "pass", "evidence": "nonfunctional-requirements.md NFR-1..NFR-6" },
    { "id": "SA-04", "status": "pass", "evidence": "spec.md §5: GigaChat-2 + запись в METRICS" },
    { "id": "SA-05", "status": "pass", "evidence": "spec.md §6: классификация, residency, TLS" },
    {
      "id": "SA-06",
      "status": "pass",
      "evidence": "functional-requirements.md: AC в формате Given/When/Then"
    },
    {
      "id": "SA-07",
      "status": "na",
      "reason": "нет требований с risk high (risk-register: med/low)",
      "evidence": ""
    },
    { "id": "SA-08", "status": "pass", "evidence": "NFR-5: WCAG 2.1 AA для табличного вывода" },
    { "id": "SA-09", "status": "pass", "evidence": "NFR-1..NFR-6: мера/порог/метод у каждого" },
    {
      "id": "SA-10",
      "status": "pass",
      "evidence": "functional-requirements.md: у FR-1..FR-6 есть негативный AC-*"
    },
    { "id": "SA-11", "status": "pass", "evidence": "NFR-6 и spec §6: 152-ФЗ, локальная обработка" },
    {
      "id": "SA-12",
      "status": "na",
      "reason": "внутренний CLI без веб-поверхности; OWASP не применим",
      "evidence": ""
    },
    {
      "id": "SA-13",
      "status": "na",
      "reason": "STRIDE не применим: один локальный CLI",
      "evidence": ""
    },
    {
      "id": "SA-14",
      "status": "pass",
      "evidence": "spec.md §6: конфиденциальные данные (ПДн третьих лиц)"
    },
    {
      "id": "SA-15",
      "status": "na",
      "reason": "at-rest шифрование вне scope dev-инструмента; в передаче — TLS",
      "evidence": ""
    }
  ],
  "missing": [],
  "return_to": ""
}
```

```json
{
  "gate": "Spec-gate",
  "status": "passed",
  "checks": [
    {
      "id": "SP-01",
      "status": "pass",
      "evidence": "spec.md §1–§18 заполнены, неприменимые помечены"
    },
    {
      "id": "SP-02",
      "status": "pass",
      "evidence": "traceability-matrix.md: BR-1..BR-5 -> FR-1..FR-6"
    },
    { "id": "SP-03", "status": "pass", "evidence": "risk-register.md R-1..R-4 с владельцами" },
    {
      "id": "SP-04",
      "status": "pass",
      "evidence": "human-oversight-plan.md: этапы и утверждающие"
    },
    {
      "id": "SP-05",
      "status": "pass",
      "evidence": "validation-report.md + hallucination-log.md заполнены"
    },
    { "id": "SP-06", "status": "pass", "evidence": "находки critic зафиксированы, не сглажены" },
    { "id": "SP-07", "status": "pass", "evidence": "допущения помечены в brief и BR" },
    { "id": "SP-08", "status": "na", "reason": "нет требований с risk high", "evidence": "" },
    {
      "id": "SP-09",
      "status": "pass",
      "evidence": "spec.md §10 ADR-1/ADR-2: Accepted, >=2 альтернативы, последствия"
    },
    { "id": "SP-10", "status": "pass", "evidence": "NFR-6 и spec §6: 152-ФЗ учтён" }
  ],
  "missing": [],
  "return_to": ""
}
```
