param(
 [string]$SigningCredentials,
 [string]$Sdk,
 [ValidateSet('arm64-v8a','armeabi-v7a','x86_64','x86')][string[]]$Architecture=@('arm64-v8a','x86_64')
)
$ErrorActionPreference='Stop'
$mobile=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repository=[IO.Path]::GetFullPath((Join-Path $mobile '..'))
$cache=Join-Path $repository '.local-tools'
$releaseVersion=(& node -e "process.stdout.write(require(process.argv[1]).version)" (Join-Path $mobile 'app.config.js')).Trim()
if($releaseVersion -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid Android release version.'}
if(-not $SigningCredentials){$SigningCredentials=Join-Path $cache 'signing/credentials.json'}
if(-not $Sdk){$Sdk=if($env:ANDROID_HOME){$env:ANDROID_HOME}else{Join-Path $cache 'android-sdk'}}
if(-not (Test-Path -LiteralPath $SigningCredentials)){throw 'Private signing credentials are required. See mobile/README.md.'}
$signing=Get-Content -Raw -LiteralPath $SigningCredentials | ConvertFrom-Json
if(-not (Test-Path -LiteralPath $signing.keystore)){throw 'Signing keystore not found.'}
$java=$env:JAVA_HOME
if(-not $java){$java=Get-ChildItem (Join-Path $cache 'java') -Directory | Select-Object -First 1 -ExpandProperty FullName}
if(-not $java -or -not (Test-Path -LiteralPath (Join-Path $java 'bin/java.exe'))){throw 'Set JAVA_HOME to a compatible JDK.'}
$gradle=Join-Path $cache 'gradle-runtime/gradle-9.4.1/bin/gradle.bat'
if(-not (Test-Path -LiteralPath $gradle)){$gradle=Join-Path $mobile 'android/gradlew.bat'}
$keys=@('JAVA_HOME','ANDROID_HOME','GRADLE_USER_HOME','ADDIS_ANDROID_KEYSTORE','ADDIS_ANDROID_KEYSTORE_PASSWORD','ADDIS_NINJA_PATH')
$previous=@{};foreach($key in $keys){$previous[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
try{
 $env:JAVA_HOME=$java;$env:ANDROID_HOME=$Sdk;$env:GRADLE_USER_HOME=Join-Path $cache 'gradle'
 $env:ADDIS_ANDROID_KEYSTORE=$signing.keystore;$env:ADDIS_ANDROID_KEYSTORE_PASSWORD=$signing.password
 $ninja=Join-Path $cache 'ninja-1.13.2/ninja.exe'
 $nativeOptions=@()
 if(Test-Path -LiteralPath $ninja){$env:ADDIS_NINJA_PATH=$ninja;$nativeOptions=@('-I',(Join-Path $PSScriptRoot 'windows-native.gradle'))}
 & $gradle -p (Join-Path $mobile 'android') @nativeOptions ':app:assembleRelease' '--no-daemon' '--console=plain' '--max-workers=2' ('-PreactNativeArchitectures='+($Architecture -join ',')) '-Pandroid.builder.sdkDownload=false' '-Dorg.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=768m' '-Pkotlin.compiler.execution.strategy=in-process'
 if($LASTEXITCODE -ne 0){throw 'Android release compilation failed.'}
 $built=Join-Path $mobile 'android/app/build/outputs/apk/release/app-release.apk'
 if(-not (Test-Path -LiteralPath $built)){throw 'The build did not produce an APK.'}
 $tools=Get-ChildItem (Join-Path $Sdk 'build-tools') -Directory | Where-Object Name -match '^\d+\.\d+\.\d+$' | Sort-Object {[version]$_.Name} -Descending | Select-Object -First 1
 $verified=& (Join-Path $tools.FullName 'apksigner.bat') verify --verbose --print-certs $built
 if($LASTEXITCODE -ne 0){throw 'APK signature verification failed.'}
 $actual=([regex]::Match(($verified -join "`n"),'(?m)^(?:Signer #1|V[0-9.]+ Signer):? certificate SHA-256 digest:\s*([a-fA-F0-9]+)')).Groups[1].Value.ToLowerInvariant()
 $artifacts=Join-Path $repository 'artifacts/android';New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
 $certificate=Join-Path $artifacts 'signing-certificate.der'
 & (Join-Path $java 'bin/keytool.exe') -exportcert -keystore $signing.keystore -storepass:env ADDIS_ANDROID_KEYSTORE_PASSWORD -alias 'addis-psychology' -file $certificate
 if($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $certificate -Algorithm SHA256).Hash.ToLowerInvariant() -ne $actual){throw 'APK signer does not match the private release keystore.'}
 $destination=Join-Path $artifacts "Addis-Psychology-$releaseVersion.apk";Copy-Item -LiteralPath $built -Destination $destination
 $metadata=[ordered]@{apk=[IO.Path]::GetFileName($destination);package='com.addispsychology.app';version=$releaseVersion;architecture=$Architecture;signatureVerified=$true;certificateSha256=$actual;apkSha256=(Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant();bytes=(Get-Item -LiteralPath $destination).Length;builtAt=(Get-Date).ToUniversalTime().ToString('o')}
 $metadata | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $artifacts 'release.json')
 $metadata | ConvertTo-Json
}finally{foreach($key in $keys){[Environment]::SetEnvironmentVariable($key,$previous[$key],'Process')}}
