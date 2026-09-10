param(
  [string]$TaskName = 'KryptosCoreTreasuryDaily'
)

$ErrorActionPreference = 'Stop'

Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
Write-Host "Unregistered scheduled task '$TaskName'"
