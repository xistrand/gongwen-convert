param(
    [Parameter(Mandatory=$true)][string]$ExePath,
    [int]$Runs = 5
)

if (-not (Test-Path $ExePath)) {
    Write-Error "Executable not found: $ExePath"
    exit 1
}

$dir = Split-Path -Parent $ExePath
$sizeMb = [math]::Round(((Get-ChildItem $dir -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB), 2)
Write-Host "Bundle Directory Size: $sizeMb MB (Target <= 150 MB)"

$times = @()
$mems = @()

for ($i = 1; $i -le $Runs; $i++) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $proc = Start-Process -FilePath $ExePath -PassThru
    while ($proc.MainWindowHandle -eq 0 -and -not $proc.HasExited) {
        Start-Sleep -Milliseconds 50
        $proc.Refresh()
    }
    $sw.Stop()
    Start-Sleep -Seconds 2
    $proc.Refresh()
    $wsMb = [math]::Round(($proc.WorkingSet64 / 1MB), 1)
    $times += $sw.ElapsedMilliseconds
    $mems += $wsMb
    Write-Host ("Run #{0}: Ready={1}ms | WorkingSet={2}MB" -f $i, $sw.ElapsedMilliseconds, $wsMb)
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

$avgMs = [math]::Round(($times | Measure-Object -Average).Average, 1)
$maxMem = ($mems | Measure-Object -Maximum).Maximum
Write-Host "G5 Summary: AvgReady=${avgMs}ms (Target <=3500ms) | PeakIdleMem=${maxMem}MB (Guardrail <=250MB) | Bundle=${sizeMb}MB"
