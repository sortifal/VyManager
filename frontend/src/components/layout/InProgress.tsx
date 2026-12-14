"use client";

import { useTranslations } from "next-intl";

export function InProgress() {
  const t = useTranslations("sharedUi");
  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-200px)]">
      <div className="w-full max-w-md border border-line p-8 space-y-4">
        <p className="ds-kicker">{t("inProgress.inDevelopment")}</p>
        <h2 className="text-[28px] leading-[1.15] tracking-[-0.015em]">
          {t("inProgress.title")}
          <span className="block text-fg-3">{t("inProgress.subtitle")}</span>
        </h2>
        <div className="flex items-center gap-2 pt-2 font-mono text-xs text-fg-2">
          <span className="h-[7px] w-[7px] rounded-full bg-warn" />
          {t("inProgress.comingSoon")}
        </div>
      </div>
    </div>
  );
}
