"""Initialize an empty local SQLite database for manual development."""

from pathlib import Path

from database import DATABASE_URL, engine, SessionLocal
import models


def main():
    if DATABASE_URL != "sqlite:///./data/brewstock.db":
        raise SystemExit("This setup script accepts only the default local SQLite database.")
    path = Path("data/brewstock.db")
    if path.exists():
        raise SystemExit("The local database already exists. Preserve it or use a fresh workspace.")
    path.parent.mkdir(exist_ok=True)
    models.Base.metadata.create_all(engine)
    with SessionLocal() as db:
        db.add(models.Cafe(id=1, name="BrewStock Café"))
        db.commit()
    print("Local café created. Run python -m scripts.create_owner --cafe-id 1 --email EMAIL --name NAME.")


if __name__ == "__main__":
    main()
