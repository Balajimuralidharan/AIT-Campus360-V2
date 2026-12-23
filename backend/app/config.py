import os
import sys
from pathlib import Path
from dotenv import load_dotenv


def load_app_config():
    if getattr(sys, "frozen", False):
        default_config_dir = (
            Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData"))
            / "AIT Campus360"
        )
    else:
        default_config_dir = Path(__file__).resolve().parents[1]

    config_dir = Path(
        os.getenv("AIT_CONFIG_DIR", str(default_config_dir))
    )

    env_file = config_dir / ".env"

    if not env_file.is_file():
        raise RuntimeError(
            f"Configuration file not found: {env_file}. "
            "Create the installation-specific .env file first."
        )

    load_dotenv(env_file, override=True)

    if not os.getenv("DATABASE_URL"):
        raise RuntimeError(
            "DATABASE_URL is missing from the configuration file."
        )

    return config_dir