; =============================================================================
; SCARRED v1.0.0 — Standalone Windows x64 Installer (Inno Setup 6 / 7)
;
; Packages the complete output of `BUILD_WINDOWS_EXE.bat` (release\win-unpacked\*)
; into a single self-contained installer with ZERO external dependencies required
; on player PCs (Electron, Chromium, ANGLE DX11/Vulkan/OpenGL, FSR 3 shaders,
; and the embedded encrypted multiplayer server are all bundled inside).
;
; Palette matched 1:1 to SCARRED's in-game HUD (src/index.css):
;   Canvas:    #12100f  ->  $000F1012 (Inno BGR hex: $00BBGGRR)
;   Panel:     #1b1715  ->  $0015171B
;   Plate:     #25201c  ->  $001C2025
;   Edge:      #44382f  ->  $002F3844
;   Bone text: #ebe2d3  ->  $00D3E2EB
;   Ash text:  #9d9286  ->  $0086929D
;   Rust:      #b84a22  ->  $00224AB8
;   Rust hi:   #d15a2d  ->  $002D5AD1
;   Scar red:  #9e241b  ->  $001B249E
;
; Tip: On Inno Setup 6.7+, you can also change `WizardStyle=modern` below to
;      `WizardStyle=modern dark` for native dark buttons, titlebar & inputs.
; =============================================================================

#define MyAppName      "SCARRED"
#define MyAppVersion   "1.0.0"
#define MyAppPublisher "r00t-vyper"
#define MyAppURL       "https://github.com/r00t-vyper/scarred"
#define MyAppExeName   "Scarred.exe"

[Setup]
AppId={{7B4E2C19-9D31-4F86-A6E5-3C10B2F84D91}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases

; Install per-user by default (no admin UAC prompt needed), or let user choose All Users
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes

; Output single standalone Setup EXE inside release\
OutputDir=..\release
OutputBaseFilename=SCARRED-v{#MyAppVersion}-Setup
Compression=lzma2/max
SolidCompression=yes

; 64-bit Windows only (matches electron-builder --win --x64)
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

; Custom SCARRED HUD imagery & multi-res riveted '//' steel icon
SetupIconFile=scarred_setup.ico
UninstallDisplayIcon={app}\scarred_setup.ico
WizardImageFile=wizard_side.bmp
WizardSmallImageFile=wizard_small.bmp
WizardStyle=modern
WizardResizable=no
DisableWelcomePage=no
DisableReadyPage=no
DisableFinishedPage=no
CloseApplications=yes
UninstallDisplayName={#MyAppName} v{#MyAppVersion}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon";   Description: "Create a &Desktop shortcut";                                         GroupDescription: "Shortcuts:"
Name: "startmenuicon"; Description: "Create a &Start Menu shortcut";                                      GroupDescription: "Shortcuts:"
Name: "gputools";      Description: "Add &DirectX 11 / Vulkan / OpenGL launchers to Start Menu";          GroupDescription: "Optional Graphics Launchers:"; Flags: unchecked

[Files]
; Ship the ENTIRE unpacked Electron app (Scarred.exe, Chromium/ANGLE DLLs, locales, app.asar,
; embedded multiplayer server, FSR 3 shaders, upscaling folder, and GPU launchers).
; Zero Node.js, npm, or external runtime required on player machines!
Source: "..\release\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

; Include the custom riveted '//' icon for crisp Desktop, Start Menu & Uninstall icons
Source: "scarred_setup.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
; Main Start Menu shortcut (optional)
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--fullscreen"; WorkingDir: "{app}"; IconFilename: "{app}\scarred_setup.ico"; Comment: "Play SCARRED v{#MyAppVersion}"; Tasks: startmenuicon

; Uninstall shortcut inside Start Menu folder (only if Start Menu shortcut is enabled)
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"; IconFilename: "{app}\scarred_setup.ico"; Tasks: startmenuicon

; Optional GPU API launcher shortcuts inside Start Menu
Name: "{group}\{#MyAppName} (DirectX 11)"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--backend=dx11 --unlock-fps --fullscreen";   WorkingDir: "{app}"; IconFilename: "{app}\scarred_setup.ico"; Tasks: gputools
Name: "{group}\{#MyAppName} (Vulkan)";     Filename: "{app}\{#MyAppExeName}"; Parameters: "--backend=vulkan --unlock-fps --fullscreen"; WorkingDir: "{app}"; IconFilename: "{app}\scarred_setup.ico"; Tasks: gputools
Name: "{group}\{#MyAppName} (OpenGL)";     Filename: "{app}\{#MyAppExeName}"; Parameters: "--backend=opengl --unlock-fps --fullscreen"; WorkingDir: "{app}"; IconFilename: "{app}\scarred_setup.ico"; Tasks: gputools

; Desktop shortcut (optional)
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--fullscreen"; WorkingDir: "{app}"; IconFilename: "{app}\scarred_setup.ico"; Comment: "Play SCARRED v{#MyAppVersion}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Parameters: "--fullscreen"; WorkingDir: "{app}"; Description: "Launch {#MyAppName} now"; Flags: nowait postinstall skipifsilent

[Code]
const
  COL_CANVAS  = $000F1012; // #12100f
  COL_PANEL   = $0015171B; // #1b1715
  COL_PLATE   = $001C2025; // #25201c
  COL_EDGE    = $002F3844; // #44382f
  COL_BONE    = $00D3E2EB; // #ebe2d3
  COL_ASH     = $0086929D; // #9d9286
  COL_RUST    = $00224AB8; // #b84a22
  COL_RUST_HI = $002D5AD1; // #d15a2d
  COL_SCAR    = $001B249E; // #9e241b

var
  HeaderSlashBar: TPanel;
  FooterSlashBar: TPanel;

procedure StyleLabel(L: TNewStaticText; TextCol: TColor; Bold: Boolean; SizePts: Integer);
begin
  L.ParentColor := False;
  L.Color := COL_PANEL;
  L.Font.Name := 'Segoe UI';
  L.Font.Color := TextCol;
  if SizePts > 0 then
    L.Font.Size := SizePts;
  if Bold then
    L.Font.Style := [fsBold]
  else
    L.Font.Style := [];
end;

procedure InitializeWizard();
var
  BrandTag: TLabel;
begin
  // Base window shell -> dark rusted-steel canvas
  WizardForm.Color := COL_CANVAS;
  WizardForm.Font.Name := 'Segoe UI';
  WizardForm.Font.Color := COL_BONE;

  // Inner page container
  WizardForm.InnerPage.Color := COL_PANEL;

  // Welcome & Finished pages (dramatic burning-plane banner on left + dark panel on right)
  WizardForm.WelcomePage.Color := COL_PANEL;
  WizardForm.FinishedPage.Color := COL_PANEL;
  WizardForm.WelcomeLabel1.Caption := 'SCARRED  v{#MyAppVersion}';
  StyleLabel(WizardForm.WelcomeLabel1, COL_BONE, True, 16);
  WizardForm.WelcomeLabel2.Caption :=
    'Survive the fall. Build to endure. Outlast the horde.' + #13#10 + #13#10 +
    'This setup installs the complete standalone Windows x64 edition of SCARRED — ' +
    'including the graphics engine, FSR 3 upscaling & frame generation, and built-in ' +
    'encrypted multiplayer.' + #13#10 + #13#10 +
    'No extra runtimes, drivers, or external tools are required. Click Next to deploy.';
  StyleLabel(WizardForm.WelcomeLabel2, COL_ASH, False, 9);

  WizardForm.FinishedHeadingLabel.Caption := 'SCARRED IS READY';
  StyleLabel(WizardForm.FinishedHeadingLabel, COL_BONE, True, 15);
  StyleLabel(WizardForm.FinishedLabel, COL_ASH, False, 9);

  // Header panel (MainPanel) -> dark steel plate with bone title + ash subtitle
  WizardForm.MainPanel.Color := COL_PANEL;
  StyleLabel(WizardForm.PageNameLabel, COL_BONE, True, 10);
  StyleLabel(WizardForm.PageDescriptionLabel, COL_ASH, False, 8);

  // Signature SCARRED rust-oxide horizontal slash bar under header
  HeaderSlashBar := TPanel.Create(WizardForm);
  HeaderSlashBar.Parent := WizardForm.MainPanel;
  HeaderSlashBar.Left := 0;
  HeaderSlashBar.Top := WizardForm.MainPanel.Height - ScaleY(2);
  HeaderSlashBar.Width := WizardForm.MainPanel.Width;
  HeaderSlashBar.Height := ScaleY(2);
  HeaderSlashBar.BevelOuter := bvNone;
  HeaderSlashBar.Color := COL_RUST;

  // Hide classic pale beveled divider lines and replace with clean steel accent
  WizardForm.Bevel1.Visible := False;
  WizardForm.Bevel.Visible := False;

  FooterSlashBar := TPanel.Create(WizardForm);
  FooterSlashBar.Parent := WizardForm;
  FooterSlashBar.Left := 0;
  FooterSlashBar.Top := WizardForm.NextButton.Top - ScaleY(12);
  FooterSlashBar.Width := WizardForm.ClientWidth;
  FooterSlashBar.Height := 1;
  FooterSlashBar.BevelOuter := bvNone;
  FooterSlashBar.Color := COL_EDGE;

  // Style inner page controls to match game plates & bone typography
  WizardForm.SelectDirPage.Color := COL_PANEL;
  WizardForm.SelectDirLabel.Font.Color := COL_BONE;
  WizardForm.SelectDirBrowseLabel.Font.Color := COL_ASH;
  WizardForm.DiskSpaceLabel.Font.Color := COL_ASH;
  WizardForm.DirEdit.Color := COL_PLATE;
  WizardForm.DirEdit.Font.Color := COL_BONE;

  WizardForm.SelectProgramGroupPage.Color := COL_PANEL;
  WizardForm.SelectStartMenuFolderLabel.Font.Color := COL_BONE;
  WizardForm.SelectStartMenuFolderBrowseLabel.Font.Color := COL_ASH;
  WizardForm.GroupEdit.Color := COL_PLATE;
  WizardForm.GroupEdit.Font.Color := COL_BONE;
  WizardForm.NoIconsCheck.Font.Color := COL_BONE;

  WizardForm.SelectTasksPage.Color := COL_PANEL;
  WizardForm.SelectTasksLabel.Font.Color := COL_ASH;
  WizardForm.TasksList.Color := COL_PLATE;
  WizardForm.TasksList.Font.Color := COL_BONE;

  WizardForm.ReadyPage.Color := COL_PANEL;
  WizardForm.ReadyLabel.Font.Color := COL_ASH;
  WizardForm.ReadyMemo.Color := COL_PLATE;
  WizardForm.ReadyMemo.Font.Color := COL_BONE;
  WizardForm.ReadyMemo.Font.Name := 'Consolas';
  WizardForm.ReadyMemo.Font.Size := 8;

  WizardForm.InstallingPage.Color := COL_PANEL;
  WizardForm.StatusLabel.Font.Color := COL_BONE;
  WizardForm.FilenameLabel.Font.Color := COL_ASH;
  WizardForm.ProgressGauge.Style := npbstNormal;

  WizardForm.RunList.Color := COL_PANEL;
  WizardForm.RunList.Font.Color := COL_BONE;

  // Subtle version stamp in bottom-left footer matching Title Screen
  BrandTag := TLabel.Create(WizardForm);
  BrandTag.Parent := WizardForm;
  BrandTag.Caption := 'SCARRED // v{#MyAppVersion}  •  WINDOWS x64';
  BrandTag.Left := ScaleX(18);
  BrandTag.Top := WizardForm.NextButton.Top + ScaleY(5);
  BrandTag.Font.Name := 'Consolas';
  BrandTag.Font.Size := 7;
  BrandTag.Font.Color := COL_ASH;
  BrandTag.Transparent := True;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  // Keep rust slash bar crisp across page changes
  if Assigned(HeaderSlashBar) then
  begin
    HeaderSlashBar.Color := COL_RUST_HI;
    if CurPageID = wpInstalling then
      HeaderSlashBar.Color := COL_SCAR;
  end;
end;
