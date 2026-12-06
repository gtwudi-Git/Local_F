# Deploy Local_F static site to Aliyun OSS
# Requires: ossutil 2.x + AccessKey with OSS write permission
param(
  [string]$Bucket = "local-f-gtong",
  [string]$Region = "cn-beijing",
  [string]$Endpoint = "https://oss-cn-beijing.aliyuncs.com",
  [string]$SiteRoot = $PSScriptRoot
)

$ossutil = Join-Path $env:USERPROFILE "bin\ossutil\ossutil-2.1.2-windows-amd64\ossutil.exe"
if (-not (Test-Path $ossutil)) { throw "ossutil not found at $ossutil" }

$exclude = @(".git",".github",".assetsignore",".gitattributes",".gitignore","wrangler.jsonc","deploy-oss.ps1","website.xml")
Write-Host "Sync $SiteRoot -> oss://$Bucket/ ($Region)"

& $ossutil sync $SiteRoot "oss://$Bucket/" `
  --region $Region `
  --endpoint $Endpoint `
  --acl public-read `
  --delete `
  --exclude ".git/*" `
  --exclude ".github/*" `
  --exclude "wrangler.jsonc" `
  --exclude "deploy-oss.ps1" `
  --exclude "website.xml" `
  --force

Write-Host ""
Write-Host "Object URL:  https://$Bucket.oss-cn-beijing.aliyuncs.com/index.html"
Write-Host "Website URL: http://$Bucket.oss-website-cn-beijing.aliyuncs.com/"
