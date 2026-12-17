import type { Metadata, Viewport } from "next";
import { Suspense } from 'react';
import "./globals.css";
import "./reference.css";
import { Platform } from "@/components/Platform";
import LoadingScreen from "@/components/LoadingScreen";
import OnlineTherapistPopup from "@/components/OnlineTherapistPopup";
import TelegramBridge from "@/components/TelegramBridge";
import MessageToast from "@/components/MessageToast";
import Script from 'next/script';
import FeatureGuide from '@/components/FeatureGuide';
import {SoundUnlock} from '@/components/SoundSettings';
import NativeAppBridge from '@/components/NativeAppBridge';
import FirebaseInit from '@/components/FirebaseInit';

export const metadata: Metadata = {
  title: "Addis Psychology Platform",
  description: "Your safe space to find compassionate mental health support. Connect with expert psychotherapists, counselors, and clinical psychologists.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&family=Noto+Sans+Ethiopic:wght@400;500;600;700;800;900&family=Archivo+Black&family=Work+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
      </head>
      <body className="rawblock reference-platform theme-dark min-h-screen">
        <FirebaseInit />
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <Platform>
          <SoundUnlock />
          <NativeAppBridge />
          <TelegramBridge />
          <LoadingScreen />
          <OnlineTherapistPopup />
          <MessageToast />
          {children}
          <Suspense fallback={null}><FeatureGuide /></Suspense>
        </Platform>
      </body>
    </html>
  );
}
