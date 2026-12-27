; Ajustes do instalador (NSIS): sempre por usuário, atalho na área de trabalho opcional.

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  !include FileFunc.nsh
  Var CaixaDoAtalho
  Var QuerAtalho

  !macro customPageAfterChangeDir
    Page custom PaginaDoAtalho SairDaPaginaDoAtalho
    Function PaginaDoAtalho
      ${if} ${isUpdated}
        Abort
      ${endif}
      !insertmacro MUI_HEADER_TEXT "Atalhos" "O atalho no menu Iniciar é sempre criado."
      nsDialogs::Create 1018
      Pop $0
      ${NSD_CreateCheckbox} 0 0 100% 12u "Criar também um atalho na área de trabalho"
      Pop $CaixaDoAtalho
      ${NSD_SetState} $CaixaDoAtalho $QuerAtalho
      nsDialogs::Show
    FunctionEnd
    Function SairDaPaginaDoAtalho
      ${NSD_GetState} $CaixaDoAtalho $QuerAtalho
    FunctionEnd
  !macroend

  ; Antes de remover a versão anterior: sem folga em disco, a pessoa poderia ficar sem o programa.
  !macro conferirEspaco PASTA
    ${GetRoot} "${PASTA}" $R0
    ClearErrors
    ${DriveSpace} "$R0\" "/D=F /S=M" $R1
    ${ifNot} ${Errors}
    ${andIf} $R1 < ${ESPACO_MINIMO_MB}
      MessageBox MB_OK|MB_ICONSTOP "Há pouco espaço em disco: é preciso cerca de 1 GB livre em $R0 (há $R1 MB). Libere espaço e abra o instalador de novo. Nada foi alterado." /SD IDOK
      SetErrorLevel 2
      Quit
    ${endif}
  !macroend

  ; Na instalação silenciosa: /atalho-na-area-de-trabalho
  !macro customInit
    !insertmacro conferirEspaco "$TEMP"
    !insertmacro conferirEspaco "$INSTDIR"
    StrCpy $QuerAtalho 0
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/atalho-na-area-de-trabalho" $1
    ${ifNot} ${Errors}
      StrCpy $QuerAtalho 1
    ${endif}
  !macroend

  !macro customInstall
    ; O comando padrão vem sem aspas no caminho do programa, e falharia em uma pasta de usuário com espaço.
    WriteRegStr HKCU "Software\Classes\GloboLivre.Projeto\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
    ${if} $QuerAtalho == 1
      CreateShortCut "$DESKTOP\GloboLivre.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      WinShell::SetLnkAUMI "$DESKTOP\GloboLivre.lnk" "${APP_ID}"
    ${endif}
  !macroend
!endif

!macro customUnInstall
  ; Em uma atualização o atalho da pessoa fica como está.
  ${ifNot} ${isUpdated}
    Delete "$DESKTOP\GloboLivre.lnk"
    ; O electron-builder guarda aqui uma cópia do instalador (cerca de 100 MB), que o programa não usa.
    RMDir /r "$LOCALAPPDATA\globolivre-updater"
    ; O desinstalador padrão deixa a extensão apontando para o programa que saiu.
    ReadRegStr $0 HKCU "Software\Classes\.globolivre" ""
    ${if} $0 == "GloboLivre.Projeto"
      DeleteRegValue HKCU "Software\Classes\.globolivre" ""
      DeleteRegKey /ifempty HKCU "Software\Classes\.globolivre\OpenWithProgids"
      DeleteRegKey /ifempty HKCU "Software\Classes\.globolivre"
    ${endif}
  ${endif}
!macroend
