param(
    [string]$PythonExecutable = $env:JLPT_OCR_PYTHON,
    [ValidateRange(1024, 65535)][int]$Port = 4317
)

$ErrorActionPreference = 'Stop'
if (-not $PythonExecutable -and (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue)) {
    $runtime = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime.*' -ErrorAction SilentlyContinue | Sort-Object Version -Descending | Select-Object -First 1
    if ($runtime) {
        $bundledPython = Join-Path $runtime.InstallLocation 'dependencies/python/python.exe'
        if (Test-Path -LiteralPath $bundledPython) { $PythonExecutable = $bundledPython }
    }
}
if (-not $PythonExecutable) {
    $poppler = Get-Command pdftoppm -ErrorAction SilentlyContinue
    if ($poppler.Source -like '*OpenAI.CodexPrimaryRuntime*') {
        $bin = Split-Path -Parent $poppler.Source
        $bundledPython = Join-Path $bin '../../../../python/python.exe'
        if (Test-Path -LiteralPath $bundledPython) { $PythonExecutable = (Resolve-Path -LiteralPath $bundledPython).Path }
    }
}
if (-not $PythonExecutable) { $PythonExecutable = 'python' }

$env:JLPT_OCR_PYTHON = $PythonExecutable
$env:JLPT_PREVIEW_PORT = [string]$Port
& node (Join-Path $PSScriptRoot 'preview.js')
exit $LASTEXITCODE
