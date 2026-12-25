import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DESTRUCTIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(remove-item|ri|rmdir|rd|del|erase|rm)\b/i,
    reason: "Deletes files or directories",
  },
  {
    pattern: /\bclear-recyclebin\b/i,
    reason: "Empties the Recycle Bin",
  },
  {
    pattern: /\b(format-volume|clear-disk|remove-partition|diskpart)\b/i,
    reason: "Modifies or formats disk partitions",
  },
  {
    pattern: /\b(stop-computer|restart-computer|shutdown)\b/i,
    reason: "Shuts down or restarts the PC",
  },
  {
    pattern: /\b(stop-process|kill|taskkill)\b/i,
    reason: "Terminates running processes",
  },
  {
    pattern: /\breg(\.exe)?\s+delete\b/i,
    reason: "Deletes Windows Registry entries",
  },
  {
    pattern: /\bremove-itemproperty\b/i,
    reason: "Deletes Registry or item properties",
  },
];

export function detectDestructiveCommand(command: string): string | null {
  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.pattern.test(command)) {
      return rule.reason;
    }
  }
  return null;
}

const APP_ALIASES: Record<string, string> = {
  notepad: "notepad.exe",
  calculator: "calc.exe",
  calc: "calc.exe",
  paint: "mspaint.exe",
  explorer: "explorer.exe",
  "file explorer": "explorer.exe",
  cmd: "cmd.exe",
  powershell: "powershell.exe",
  terminal: "wt.exe",
  "windows terminal": "wt.exe",
  chrome: "chrome.exe",
  "google chrome": "chrome.exe",
  edge: "msedge.exe",
  "microsoft edge": "msedge.exe",
  vscode: "code",
  "vs code": "code",
  code: "code",
  spotify: "spotify:",
  settings: "ms-settings:",
  "task manager": "taskmgr.exe",
};

export async function openAppOrUrl(
  target: string,
  args?: string,
): Promise<{ launched: string }> {
  const trimmed = target.trim();
  if (!trimmed) {
    throw new Error("App name or URL cannot be empty.");
  }

  const lower = trimmed.toLowerCase();
  const resolved = APP_ALIASES[lower] ?? trimmed;

  // Use Start-Process with encoded/safe single-quoted literal
  const safeTarget = resolved.replace(/'/g, "''");
  const safeArgs = args ? args.replace(/'/g, "''") : "";
  const psScript = safeArgs
    ? `Start-Process -FilePath '${safeTarget}' -ArgumentList '${safeArgs}'`
    : `Start-Process '${safeTarget}'`;

  await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    { timeout: 10000, windowsHide: true },
  );

  return { launched: resolved };
}

export async function runPowerShellCommand(command: string): Promise<{
  stdout: string;
  stderr: string;
}> {
  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error("PowerShell command cannot be empty.");
  }

  const { stdout, stderr } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", trimmed],
    { timeout: 15000, windowsHide: true },
  );

  return {
    stdout: stdout.trim().slice(0, 4000),
    stderr: stderr.trim().slice(0, 2000),
  };
}

export async function captureInstantScreenshot(maxWidth = 1280): Promise<{
  screenWidth: number;
  screenHeight: number;
  width: number;
  height: number;
  mimeType: "image/jpeg";
  data: string;
}> {
  const psScript = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class DpiHelper { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); }' -ErrorAction SilentlyContinue",
    "[DpiHelper]::SetProcessDPIAware() | Out-Null",
    "Add-Type -AssemblyName System.Windows.Forms",
    "Add-Type -AssemblyName System.Drawing",
    "$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds",
    "$srcW = $bounds.Width",
    "$srcH = $bounds.Height",
    "$srcBmp = New-Object System.Drawing.Bitmap($srcW, $srcH)",
    "$srcG = [System.Drawing.Graphics]::FromImage($srcBmp)",
    "$srcG.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)",
    `$maxW = ${Math.max(320, Math.round(maxWidth))}`,
    "$outW = $srcW",
    "$outH = $srcH",
    "if ($srcW -gt $maxW) {",
    "  $scale = $maxW / $srcW",
    "  $outW = [int][Math]::Round($srcW * $scale)",
    "  $outH = [int][Math]::Round($srcH * $scale)",
    "  $outBmp = New-Object System.Drawing.Bitmap($outW, $outH)",
    "  $outG = [System.Drawing.Graphics]::FromImage($outBmp)",
    "  $outG.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic",
    "  $outG.DrawImage($srcBmp, 0, 0, $outW, $outH)",
    "  $srcG.Dispose()",
    "  $srcBmp.Dispose()",
    "} else {",
    "  $outBmp = $srcBmp",
    "  $outG = $srcG",
    "}",
    "$gridPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 0, 220, 255), 1)",
    "$font = New-Object System.Drawing.Font('Consolas', 9, [System.Drawing.FontStyle]::Bold)",
    "$bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(165, 0, 0, 0))",
    "$fgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 0, 240, 255))",
    "for ($n = 100; $n -le 900; $n += 100) {",
    "  $gx = [int][Math]::Round(($n / 1000.0) * $outW)",
    "  $gy = [int][Math]::Round(($n / 1000.0) * $outH)",
    "  $outG.DrawLine($gridPen, $gx, 0, $gx, $outH)",
    "  $outG.DrawLine($gridPen, 0, $gy, $outW, $gy)",
    "  $outG.FillRectangle($bgBrush, $gx + 2, 2, 26, 14)",
    "  $outG.DrawString(\"$n\", $font, $fgBrush, $gx + 3, 2)",
    "  $outG.FillRectangle($bgBrush, 2, $gy + 2, 26, 14)",
    "  $outG.DrawString(\"$n\", $font, $fgBrush, 3, $gy + 2)",
    "}",
    "$gridPen.Dispose(); $font.Dispose(); $bgBrush.Dispose(); $fgBrush.Dispose()",
    "$ms = New-Object System.IO.MemoryStream",
    "$outBmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)",
    "$b64 = [Convert]::ToBase64String($ms.ToArray())",
    'Write-Output "$srcW,$srcH,$outW,$outH,$b64"',
    "$outG.Dispose()",
    "$outBmp.Dispose()",
    "$ms.Dispose()",
  ].join("; ");

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    { timeout: 10000, maxBuffer: 10 * 1024 * 1024, windowsHide: true },
  );

  const trimmed = stdout.trim();
  const parts = trimmed.split(",", 5);
  if (parts.length < 5) {
    throw new Error("Failed to capture screenshot.");
  }
  const prefixLen =
    parts[0]!.length +
    parts[1]!.length +
    parts[2]!.length +
    parts[3]!.length +
    4;

  return {
    screenWidth: Number(parts[0]),
    screenHeight: Number(parts[1]),
    width: Number(parts[2]),
    height: Number(parts[3]),
    mimeType: "image/jpeg",
    data: trimmed.slice(prefixLen),
  };
}

export function highlightScreenRegion(
  xNorm: number,
  yNorm: number,
  label = "",
  durationMs = 4000,
): { ok: true; x: number; y: number; label: string } {
  const nx = Math.max(0, Math.min(1000, xNorm));
  const ny = Math.max(0, Math.min(1000, yNorm));
  const safeLabel = label.replace(/'/g, "''").slice(0, 80);
  const clampedMs = Math.max(1000, Math.min(10000, Math.round(durationMs)));

  const psScript = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class Win32Overlay { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); [DllImport(\"user32.dll\")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex); [DllImport(\"user32.dll\")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow); [DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags); }' -ErrorAction SilentlyContinue",
    "[Win32Overlay]::SetProcessDPIAware() | Out-Null",
    "Add-Type -AssemblyName System.Windows.Forms",
    "Add-Type -AssemblyName System.Drawing",
    "$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds",
    `$cx = [int][Math]::Round((${nx} / 1000.0) * $bounds.Width)`,
    `$cy = [int][Math]::Round((${ny} / 1000.0) * $bounds.Height)`,
    "$w = 240; $h = 150",
    "$form = New-Object System.Windows.Forms.Form",
    "$form.FormBorderStyle = 'None'",
    "$form.ShowInTaskbar = $false",
    "$form.TopMost = $true",
    "$form.StartPosition = 'Manual'",
    "$form.Location = New-Object System.Drawing.Point(($cx - 120), ($cy - 95))",
    "$form.Size = New-Object System.Drawing.Size($w, $h)",
    "$form.BackColor = [System.Drawing.Color]::Magenta",
    "$form.TransparencyKey = [System.Drawing.Color]::Magenta",
    "$form.Add_Shown({ $ex = [Win32Overlay]::GetWindowLong($form.Handle, -20); [Win32Overlay]::SetWindowLong($form.Handle, -20, $ex -bor 0x80000 -bor 0x20 -bor 0x80) | Out-Null; [Win32Overlay]::ShowWindow($form.Handle, 8) | Out-Null; [Win32Overlay]::SetWindowPos($form.Handle, [IntPtr](-1), 0, 0, 0, 0, 0x0013) | Out-Null })",
    `$lbl = '${safeLabel}'`,
    "$form.Add_Paint({ param($s, $e)",
    "  $g = $e.Graphics",
    "  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias",
    "  $ringX = 120; $ringY = 95",
    "  $p1 = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(100, 56, 189, 248), 10)",
    "  $p2 = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(220, 56, 189, 248), 4)",
    "  $p3 = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 2)",
    "  $g.DrawEllipse($p1, $ringX - 28, $ringY - 28, 56, 56)",
    "  $g.DrawEllipse($p2, $ringX - 22, $ringY - 22, 44, 44)",
    "  $g.DrawEllipse($p3, $ringX - 16, $ringY - 16, 32, 32)",
    "  if ($lbl.Length -gt 0) {",
    "    $font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)",
    "    $sz = $g.MeasureString($lbl, $font)",
    "    $bw = [int][Math]::Min(228, $sz.Width + 18)",
    "    $bx = [int](120 - ($bw / 2))",
    "    $bg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(225, 15, 23, 42))",
    "    $fg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)",
    "    $g.FillRectangle($bg, $bx, 8, $bw, 26)",
    "    $g.DrawRectangle($p2, $bx, 8, $bw, 26)",
    "    $g.DrawString($lbl, $font, $fg, $bx + 8, 12)",
    "    $font.Dispose(); $bg.Dispose(); $fg.Dispose()",
    "  }",
    "  $p1.Dispose(); $p2.Dispose(); $p3.Dispose()",
    "})",
    "$timer = New-Object System.Windows.Forms.Timer",
    `$timer.Interval = ${clampedMs}`,
    "$timer.Add_Tick({ $timer.Stop(); $form.Close() })",
    "$timer.Start()",
    "[System.Windows.Forms.Application]::Run($form)",
  ].join("; ");

  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript],
    { detached: true, stdio: "ignore" },
  );
  child.unref();

  return { ok: true, x: nx, y: ny, label };
}
