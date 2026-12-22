# ============================================================
#  build.ps1  —  把第三方库合并成 3 个打包文件（仅在需要更换库时运行）
#
#  重要：仓库里的 vendor-*.css / vendor.js 是已经生成好的成品，
#        平时改页面不需要运行本脚本。
#
#  源文件位置：所有第三方库原件已移出仓库，放在仓库同级的
#             _azlh-src\ 目录（例如 C:\Users\admin\Documents\GitHub\_azlh-src）。
#             这样仓库体积更小，但随时可以重新打包。
#
#  用法：在仓库根目录执行  powershell -ExecutionPolicy Bypass -File build.ps1
# ============================================================

$root   = Split-Path -Parent $MyInvocation.MyCommand.Path
$src    = Join-Path (Split-Path $root -Parent) '_azlh-src'
$utf8   = New-Object System.Text.UTF8Encoding($false)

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
		$p = Join-Path $src $f
		if (-not (Test-Path -LiteralPath $p)) {
			Write-Host "  跳过（找不到源文件）：$f" -ForegroundColor Yellow
			continue
		}
		[void]$sb.AppendLine("/* ---- $f ---- */")
		[void]$sb.AppendLine((Get-Content -LiteralPath $p -Raw -Encoding UTF8))
	}

	[System.IO.File]::WriteAllText((Join-Path $root $out), $sb.ToString(), $utf8)

	$kb = [math]::Round((Get-Item (Join-Path $root $out)).Length / 1KB)
	Write-Host ("  {0,-24} {1,4} KB" -f $out, $kb) -ForegroundColor Green
}

Write-Host "开始打包（源目录：$src）..." -ForegroundColor Cyan
Merge-Files $cssCore  'css/vendor-core.css'  'vendor-core：字体 + Font Awesome 6'
Merge-Files $cssIndex 'css/vendor-index.css' 'vendor-index：Bootstrap 栅格 + Flaticon + 动画'
Merge-Files $jsVendor 'js/vendor.js'         'vendor：jQuery + 插件集合'
Write-Host "完成。页面里只需引用这三个文件（外加你自己的 style/blog/resume 样式）。" -ForegroundColor Cyan