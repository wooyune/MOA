"use client";

import { useEffect } from "react";
import { startInstallCapture } from "@/lib/install";

/** 앱 설치 창(beforeinstallprompt)은 처음 한 번만 오므로 루트에서 일찍 받아 둡니다 */
export default function InstallCapture() {
  useEffect(() => startInstallCapture(), []);
  return null;
}
