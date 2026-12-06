import os

import uvicorn
from src.api import app


def main() -> None:
    uvicorn.run("src.api:app", host=os.getenv("API_HOST", "0.0.0.0"), port=int(os.getenv("API_PORT", "8000")))


if __name__ == "__main__":
    main()
