; 프로그램을 지울 때 Windows 자동 실행 항목도 함께 지운다 (업데이트할 때는 남긴다)
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "StreamWidgetOverlay"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "StreamWidgetOverlay"
  ${endIf}
!macroend
