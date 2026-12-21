# ============================================================
#  build.ps1  —  把第三方库合并成 3 个打包文件，减少请求数
#  用法：在仓库根目录执行   powershell -ExecutionPolicy Bypass -File build.ps1
#  生成物：css/vendor-core.css / css/vendor-index.css / js/vendor.js
#  注意：这三个文件是自动生成的，请不要手动修改；
#        要加/换库，改下面的清单后重新运行本脚本。
# ============================================================

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

$cssCore = @(
	'css/fonts.css',
	'css/fontawesome-6.min.css'
)

$cssIndex = @(
	'css/bootstrap.css',
	'css/flaticon.css',
	'css/animate.css'
)

$jsVendor = @(
	'js/jquery.js',
	'js/bootstrap.min.js',
	'js/wow.js',
	'js/appear.js',
	'js/element-in-view.js',
	'js/knob.js',
	'js/pagenav.js',
	'js/jquery-type.js',
	'js/jquery.nicescroll.min.js',
	'js/particle-alone.js'
)

function Merge-Files {
	param([string[]]$files, [string]$out, [string]$title)

	$sb = New-Object System.Text.StringBuilder
	[void]$sb.AppendLine("/*! $title — 自动生成，请勿手改；源清单见 build.ps1 */")

	foreach ($f in $files) {
		$p = Join-Path $root $f
		if (-not (Test-Path -LiteralPath $p)) {
			Write-Host "  跳过（不存在）：$f" -ForegroundColor Yellow
			continue
		}
		[void]$sb.AppendLine("/* ---- $f ---- */")
		[void]$sb.AppendLine((Get-Content -LiteralPath $p -Raw -Encoding UTF8))
	}

	[System.IO.File]::WriteAllText((Join-Path $root $out), $sb.ToString(), $utf8)

	$kb = [math]::Round((Get-Item (Join-Path $root $out)).Length / 1KB)
	Write-Host ("  {0,-24} {1,4} KB  ({2} 个源文件)" -f $out, $kb, $files.Count) -ForegroundColor Green
}

Write-Host "开始打包..." -ForegroundColor Cyan
Merge-Files $cssCore 'css/vendor-core.css' 'vendor-core：字体 + Font Awesome 6'
Merge-Files $cssIndex 'css/vendor-index.css' 'vendor-index：Bootstrap 栅格 + Flaticon + 动画'
Merge-Files $jsVendor 'js/vendor.js' 'vendor：jQuery + 插件集合'
Write-Host "完成。页面里只需引用这三个文件（外加你自己的 style/blog/resume 样式）。" -ForegroundColor Cyan