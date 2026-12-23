
const { app, BrowserWindow } = require("electron");
const { spawn } = require("child_process");
const path = require("path");

let backendProcess;
let frontendProcess;

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const BACKEND_DIR = path.join(PROJECT_ROOT, "backend");
const FRONTEND_DIR = path.join(PROJECT_ROOT, "frontend");

const PYTHON = path.join(
  BACKEND_DIR,
  ".venv",
  "Scripts",
  "python.exe"
);

function startBackend() {
  backendProcess = spawn(
    PYTHON,
    [
      "-m",
      "uvicorn",
      "app.main:app",
      "--host",
      "127.0.0.1",
      "--port",
      "8000"
    ],
    {
      cwd: BACKEND_DIR,
      stdio: "inherit",
      windowsHide: true
    }
  );
}

function startFrontend() {
  frontendProcess = spawn(
    "cmd.exe",
    [
      "/c",
      "npm",
      "run",
      "dev",
      "--",
      "--host",
      "127.0.0.1",
      "--port",
      "5173",
      "--strictPort"
    ],
    {
      cwd: FRONTEND_DIR,
      stdio: "inherit",
      windowsHide: true
    }
  );
}

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch (error) {
      // Server is still starting.
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  throw new Error(`Server did not start: ${url}`);
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 650,
    title: "AttendAI - Student Attendance Management",
    backgroundColor: "#0b1020",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await window.loadURL("http://127.0.0.1:5173");
}

app.whenReady().then(async () => {
  try {
    startBackend();
    await waitForServer("http://127.0.0.1:8000/health");

    startFrontend();
    await waitForServer("http://127.0.0.1:5173");

    await createWindow();
  } catch (error) {
    console.error("AttendAI startup error:", error);
    app.quit();
  }
});

app.on("before-quit", () => {
  if (backendProcess) backendProcess.kill();
  if (frontendProcess) frontendProcess.kill();
});

app.on("window-all-closed", () => {
  app.quit();
});
