#define MyAppName "AIT Campus360"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "AIT Campus360"
#define MyAppExeName "AITCampus360.exe"

[Setup]
SetupIconFile=AttendAI_Icon.ico
AppId={{A7D91F30-5C42-4D68-9E11-8A7DDA100001}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\AIT Campus360
DefaultGroupName={#MyAppName}
UninstallDisplayIcon={app}\{#MyAppExeName}
OutputDir=installer
OutputBaseFilename=AIT_Campus360_Setup
Compression=lzma
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "dist\AITCampus360\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\AIT Campus360"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\AIT Campus360"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch AIT Campus360"; Flags: postinstall