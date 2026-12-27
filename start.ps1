# Starts the backend (FastAPI) and the frontend (Vite) in two windows.
# Ollama has to be running first.
$root = $PSScriptRoot

# Call the venv's python directly: going through Activate.ps1 fails when the
# execution policy blocks it, and then "uvicorn" is not found.
$backend  = "Set-Location '$root'; & '$root\venv\Scripts\python.exe' -m uvicorn api:app --reload"
$frontend = "Set-Location '$root\frontend'; npm run dev"

try {
    Invoke-WebRequest -UseBasicParsing http://127.0.0.1:11434/api/version -TimeoutSec 3 | Out-Null
} catch {
    Write-Host "Ollama is not running. Start Ollama first." -ForegroundColor Yellow
}

Start-Process powershell -ArgumentList @("-NoExit", "-Command", $backend)
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $frontend)

Write-Host "Starting... open http://localhost:5173"
