
import os
import sys
import time
import json
import socket
import base64
import subprocess
import threading
import urllib.request

from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import webview


APP_NAME = "AIT Campus360"

API_PORT = 8001
FRONTEND_PORT = 5173

API_URL = f"http://127.0.0.1:{API_PORT}"
FRONTEND_URL = f"http://127.0.0.1:{FRONTEND_PORT}"


# --------------------------------------------------
# APPLICATION FOLDERS
# --------------------------------------------------

if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)

    LOCAL_APP_DATA = Path(
        os.environ.get(
            "LOCALAPPDATA",
            str(Path.home() / "AppData" / "Local")
        )
    )

    APP_CONFIG_DIR = LOCAL_APP_DATA / APP_NAME

else:
    BASE_DIR = Path(__file__).resolve().parent.parent
    APP_CONFIG_DIR = BASE_DIR / "backend"


BACKEND_EXE = (
    BASE_DIR
    / "backend"
    / "AttendAIBackend"
    / "AttendAIBackend.exe"
)

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"

CONFIG_FILE = APP_CONFIG_DIR / ".env"


# --------------------------------------------------
# PROCESS VARIABLES
# --------------------------------------------------

backend_process = None
frontend_server = None

backend_started_by_app = False
frontend_started_by_app = False


# --------------------------------------------------
# REPORT DOWNLOAD API
# --------------------------------------------------

class DownloadAPI:
    """Save downloaded reports into Windows Downloads."""

    def save_file(self, filename, base64_data):

        safe_filename = Path(str(filename)).name

        if not safe_filename or safe_filename in {".", ".."}:
            raise ValueError("Invalid report filename.")

        if not base64_data:
            raise ValueError("The report file is empty.")

        file_bytes = base64.b64decode(
            base64_data,
            validate=True
        )

        downloads_dir = Path.home() / "Downloads"
        downloads_dir.mkdir(parents=True, exist_ok=True)

        destination = downloads_dir / safe_filename
        destination.write_bytes(file_bytes)

        if not destination.is_file() or destination.stat().st_size == 0:
            raise OSError("Windows did not save the report file.")

        return str(destination)


# --------------------------------------------------
# PORT CHECK
# --------------------------------------------------

def port_is_in_use(port):

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1)

        return sock.connect_ex(
            ("127.0.0.1", port)
        ) == 0


# --------------------------------------------------
# CONFIGURATION CHECK
# --------------------------------------------------

def check_configuration():

    APP_CONFIG_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    if not CONFIG_FILE.is_file():

        raise RuntimeError(
            "AIT Campus360 configuration file was not found.\n\n"
            f"Expected location:\n{CONFIG_FILE}\n\n"
            "Create an installation-specific .env file "
            "using the provided configuration template."
        )


# --------------------------------------------------
# BACKEND HEALTH CHECK
# --------------------------------------------------

def backend_is_ready():

    try:

        with urllib.request.urlopen(
            API_URL + "/health",
            timeout=2
        ) as response:

            if response.status == 200:

                result = json.loads(
                    response.read().decode("utf-8")
                )

                return (
                    result.get("status") == "ok"
                    and result.get("database") == "connected"
                )

    except Exception:
        pass

    return False


# --------------------------------------------------
# FRONTEND HEALTH CHECK
# --------------------------------------------------

def frontend_is_ready():

    try:

        with urllib.request.urlopen(
            FRONTEND_URL,
            timeout=2
        ) as response:

            return response.status == 200

    except Exception:
        return False


# --------------------------------------------------
# START BACKEND
# --------------------------------------------------

def start_backend():

    global backend_process
    global backend_started_by_app

    check_configuration()

    if port_is_in_use(API_PORT):

        raise RuntimeError(
            f"Port {API_PORT} is already in use.\n"
            "Close the other backend before opening AIT Campus360."
        )

    if not BACKEND_EXE.exists():

        raise RuntimeError(
            f"Packaged backend not found:\n{BACKEND_EXE}"
        )

    print("Starting AIT Campus360 backend...")

    backend_env = os.environ.copy()

    # Never inherit a database URL from another process.
    backend_env.pop("DATABASE_URL", None)

    # Tell backend exactly where its external configuration lives.
    backend_env["AIT_CONFIG_DIR"] = str(APP_CONFIG_DIR)

    backend_env["ATTENDAI_PORT"] = str(API_PORT)

    backend_env["CORS_ORIGINS"] = (
        f"http://localhost:{FRONTEND_PORT},"
        f"http://127.0.0.1:{FRONTEND_PORT}"
    )

    backend_process = subprocess.Popen(
        [str(BACKEND_EXE)],
        cwd=str(BACKEND_EXE.parent),
        env=backend_env,
        creationflags=getattr(
            subprocess,
            "CREATE_NO_WINDOW",
            0
        ),
    )

    backend_started_by_app = True

    for _ in range(60):

        if backend_process.poll() is not None:

            raise RuntimeError(
                "AIT Campus360 backend stopped unexpectedly.\n"
                "Check MySQL and the external .env configuration."
            )

        if backend_is_ready():

            print("Backend and database are ready.")
            return

        time.sleep(1)

    raise RuntimeError(
        "Backend startup timed out.\n"
        "Check MySQL and the database configuration."
    )


# --------------------------------------------------
# START FRONTEND
# --------------------------------------------------

def start_frontend():

    global frontend_server
    global frontend_started_by_app

    if port_is_in_use(FRONTEND_PORT):

        raise RuntimeError(
            f"Port {FRONTEND_PORT} is already in use.\n"
            "Close the other frontend server before opening AIT Campus360."
        )

    if not FRONTEND_DIST.exists():

        raise RuntimeError(
            f"Frontend build not found:\n{FRONTEND_DIST}"
        )

    handler = partial(
        SimpleHTTPRequestHandler,
        directory=str(FRONTEND_DIST)
    )

    try:

        frontend_server = ThreadingHTTPServer(
            ("127.0.0.1", FRONTEND_PORT),
            handler
        )

    except OSError as error:

        raise RuntimeError(
            f"Could not start frontend server: {error}"
        )

    frontend_server.daemon_threads = True

    threading.Thread(
        target=frontend_server.serve_forever,
        daemon=True
    ).start()

    frontend_started_by_app = True

    for _ in range(20):

        if frontend_is_ready():

            print("Frontend is ready.")
            return

        time.sleep(0.5)

    raise RuntimeError(
        "Frontend server failed to start."
    )


# --------------------------------------------------
# START APPLICATION SERVICES
# --------------------------------------------------

def start_services():

    start_backend()
    start_frontend()


# --------------------------------------------------
# STOP APPLICATION SERVICES
# --------------------------------------------------

def stop_services():

    global backend_process
    global frontend_server

    if frontend_server and frontend_started_by_app:

        frontend_server.shutdown()
        frontend_server.server_close()

    if (
        backend_process
        and backend_started_by_app
        and backend_process.poll() is None
    ):

        backend_process.terminate()

        try:

            backend_process.wait(timeout=5)

        except subprocess.TimeoutExpired:

            backend_process.kill()


# --------------------------------------------------
# MAIN APPLICATION
# --------------------------------------------------

if __name__ == "__main__":

    try:

        start_services()

        print(f"Opening {APP_NAME}...")

        webview.create_window(
            APP_NAME,
            FRONTEND_URL,
            width=1440,
            height=900,
            min_size=(1000, 650),
            js_api=DownloadAPI()
        )

        webview.start()

    except Exception as error:

        print(f"Desktop application error: {error}")

        try:

            import tkinter as tk
            from tkinter import messagebox

            root = tk.Tk()
            root.withdraw()

            messagebox.showerror(
                "AIT Campus360 Startup Error",
                str(error)
            )

            root.destroy()

        except Exception:
            pass

    finally:

        stop_services()
