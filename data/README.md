# Competition Dataset Directory (`data/`)

Place the India AI Open Round 2 competition dataset file(s) here before Stage 2 database modeling.

- Raw data files inside `data/` are **gitignored** by default (only this `README.md` and `.gitkeep` are tracked) to avoid committing large or restricted datasets.
- **No schema or field names have been invented.** Once the dataset is placed here, we will run an inspection script to document:
  - File format(s) (CSV / JSON / JSONL / SQLite / etc.)
  - Record counts & missing/null rates
  - Exact field names and inferred types
  - Allergen, dietary, price, currency, category, and restaurant relationship fields (if present)
  - Any data gaps requiring safe handling (e.g., unknown allergen metadata must default to **warning/block**, never assumed safe)

