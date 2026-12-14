# ===========================================================================
# Publish public/downloads/data.json to GitHub so the phone app can sync.
# The GitHub token is read from Windows Credential Manager (never printed).
# ===========================================================================
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class CredReader {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags; public uint Type;
    public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize; public IntPtr CredentialBlob;
    public uint Persist; public uint AttributeCount; public IntPtr Attributes;
    public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);
  [DllImport("advapi32.dll")]
  public static extern void CredFree(IntPtr buffer);
  public static string ReadSecret(string target) {
    IntPtr ptr;
    if (!CredRead(target, 1, 0, out ptr)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
      byte[] blob = new byte[c.CredentialBlobSize];
      Marshal.Copy(c.CredentialBlob, blob, 0, blob.Length);
      string utf8 = System.Text.Encoding.UTF8.GetString(blob).TrimEnd('\0');
      if (utf8.StartsWith("gh") || utf8.StartsWith("github_pat")) return utf8;
      return System.Text.Encoding.Unicode.GetString(blob).TrimEnd('\0');
    } finally { CredFree(ptr); }
  }
}
'@
Add-Type -TypeDefinition $cs

$token = [CredReader]::ReadSecret('gh:github.com:hmachikh16-boop')
if (-not $token) { $token = [CredReader]::ReadSecret('gh:github.com:') }
if (-not $token) { Write-Host 'NO_TOKEN'; exit 1 }

$file = Join-Path $PSScriptRoot '..\public\downloads\data.json'
if (-not (Test-Path $file)) { Write-Host 'NO_DATA_FILE'; exit 1 }

$bytes = [System.IO.File]::ReadAllBytes($file)
$b64 = [Convert]::ToBase64String($bytes)

$api = 'https://api.github.com/repos/hmachikh16-boop/brikol-takhmarat/contents/public/downloads/data.json'
$headers = @{
  Authorization = "token $token"
  'User-Agent'  = 'bricol-sync'
  Accept        = 'application/vnd.github+json'
}

$sha = $null
try {
  $existing = Invoke-RestMethod -Uri $api -Headers $headers -Method Get -TimeoutSec 20
  $sha = $existing.sha
} catch { }

$body = @{
  message = 'Sync phone app data'
  content = $b64
  branch  = 'main'
}
if ($sha) { $body.sha = $sha }
$json = $body | ConvertTo-Json -Compress

try {
  $result = Invoke-RestMethod -Uri $api -Headers $headers -Method Put -ContentType 'application/json' -Body $json -TimeoutSec 30
  Write-Host ('UPLOADED ' + $result.commit.sha.Substring(0, 7))
} catch {
  Write-Host ('UPLOAD_FAILED ' + $_.Exception.Message)
  exit 1
}
