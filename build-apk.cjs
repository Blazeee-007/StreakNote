const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const mobile = path.join(__dirname,'mobile')
const android = path.join(mobile,'android')
function run(cmd,cwd=mobile){
  const result=spawnSync(cmd,{cwd,stdio:'inherit',shell:true})
  if(result.error) throw result.error
  if(result.status!==0) throw Error('Command failed: '+cmd)
}
function build(){
  const sdk=[process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,
    path.join(process.env.LOCALAPPDATA,'Android','Sdk')].find(p=>p&&fs.existsSync(path.join(p,'build-tools')))
  if(!sdk) throw Error('Cannot read Android SDK. In Android Studio SDK Manager install Android SDK Platform 36 and Build-Tools 36.0.0. For a custom location set ANDROID_HOME.')
  process.env.ANDROID_HOME=process.env.ANDROID_SDK_ROOT=sdk
  const tools=path.join(sdk,'build-tools')
  const signer=fs.readdirSync(tools).filter(v=>/^\d+\.\d+\.\d+$/.test(v))
    .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
    .map(v=>path.join(tools,v,'apksigner.bat')).find(p=>fs.existsSync(p))
  if(!signer)throw Error('Install Android SDK Build-Tools in SDK Manager.')
  const jbr=path.join(process.env.ProgramFiles,'Android','Android Studio','jbr')
  if(!process.env.JAVA_HOME&&fs.existsSync(path.join(jbr,'bin','java.exe')))process.env.JAVA_HOME=jbr
  process.env.NODE_ENV='production'
  if(!fs.existsSync(path.join(mobile,'node_modules','.bin','expo.cmd')))run('npm.cmd ci --include=dev')
  run('npm.cmd run check')
  run('node_modules\\.bin\\expo.cmd prebuild --platform android --no-install')
  run('gradlew.bat :app:assembleRelease --no-daemon',android)
  const apk=path.join(android,'app','build','outputs','apk','release','app-release.apk')
  run('"'+signer+'" verify --verbose --print-certs "'+apk+'"',android)
  const meta=JSON.parse(fs.readFileSync(path.join(path.dirname(apk),'output-metadata.json'),'utf8'))
  if(meta.applicationId!=='app.streaknote.mobile'||!meta.elements.some(e=>e.versionCode===2&&e.versionName==='1.1.0'&&e.outputFile===path.basename(apk)))throw Error('Unexpected APK identity or version')
  const target=path.join(__dirname,'StreakNote-1.1.0-test.apk')
  fs.copyFileSync(apk,target)
  console.log('Standalone test APK (development signing key):',target)
  console.log('SHA-256:',createHash('sha256').update(fs.readFileSync(target)).digest('hex'))
}
try{build()}catch(e){console.error(e.message);process.exitCode=1}
