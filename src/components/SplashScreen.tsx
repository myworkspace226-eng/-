import React, { useEffect, useRef } from 'react';
import { AR } from '../strings/ar';

interface SplashScreenProps {
  onFinish: () => void;
}

const SPLASH_DURATION_MS = 2500;
const SPLASH_WATCHDOG_MS = 5000;

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const completeOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishRef.current();
  };

  useEffect(() => {
    const mainTimer = window.setTimeout(completeOnce, SPLASH_DURATION_MS);
    const watchdogTimer = window.setTimeout(completeOnce, SPLASH_WATCHDOG_MS);

    return () => {
      window.clearTimeout(mainTimer);
      window.clearTimeout(watchdogTimer);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 bg-[#14476B] flex flex-col items-center justify-center p-6 select-none splash-screen-enter"
    >
      <div className="bg-white rounded-2xl shadow-xl px-8 py-6 flex items-center justify-center">
        <img
          src="./assets/aistudio/white-and-blue-colors-different-design_79e279a2.png"
          alt="PR HireCheck — PRINTEX"
          onError={completeOnce}
          className="w-56 h-56 object-contain"
        />
      </div>

      <p className="mt-5 text-white text-base sm:text-lg font-bold text-center">
        {AR.splash.subtitle}
      </p>
    </div>
  );
};
