"use client";

import { CustomFormStatusBadge } from "@/components/custom-forms/custom-form-status-badge";
import QrCodeDisplay from "@/components/shared/qr-code-display";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAttendance } from "@/context/attendance-context";
import { Link } from "@/i18n/navigation";
import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  LinkIcon,
  PrinterIcon,
} from "@/icons";
import type { CustomForm } from "@/types/custom-forms";
import {
  downloadQrCodePng,
  downloadQrCodeSvg,
  generateQrSvgString,
  resolveCustomFormPublicUrl,
} from "@/utils";
import { useState } from "react";

interface CustomFormQrModalProps {
  form: CustomForm | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CustomFormQrModal({
  form,
  open,
  onOpenChange,
}: CustomFormQrModalProps) {
  const { settings } = useAttendance();
  const [copiedLink, setCopiedLink] = useState(false);

  if (!form) return null;

  const urlInfo = resolveCustomFormPublicUrl(form.slug, settings.publicBaseUrl);
  const safeFileBase = `light-nation-form-${form.slug}`;
  const qrSubtitle = form.owningDepartmentName
    ? `${form.owningDepartmentName} · Custom Form`
    : "Light Nation Custom Form";

  const handleCopyLink = async () => {
    const valueToCopy = urlInfo.publicUrl || urlInfo.relativePath;
    try {
      await navigator.clipboard.writeText(valueToCopy);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const handleDownloadPng = async () => {
    if (!urlInfo.isConfigured || !urlInfo.publicUrl) return;
    await downloadQrCodePng(
      urlInfo.publicUrl,
      form.title,
      qrSubtitle,
      safeFileBase,
      "SCAN TO COMPLETE FORM",
    );
  };

  const handleDownloadSvg = () => {
    if (!urlInfo.isConfigured || !urlInfo.publicUrl) return;
    downloadQrCodeSvg(
      urlInfo.publicUrl,
      form.title,
      qrSubtitle,
      safeFileBase,
      "SCAN TO COMPLETE FORM",
    );
  };

  const handlePrintQr = () => {
    if (!urlInfo.isConfigured || !urlInfo.publicUrl) return;
    const svgString = generateQrSvgString(
      urlInfo.publicUrl,
      form.title,
      qrSubtitle,
      "SCAN TO COMPLETE FORM",
    );
    const printWin = window.open("", "_blank", "width=640,height=800");
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>${form.title} — QR Poster</title>
  <style>
    body { margin: 0; padding: 32px; font-family: system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 90vh; background: #fff; color: #111; }
    .card { text-align: center; max-width: 480px; }
    .url { margin-top: 14px; font-size: 12px; color: #475569; word-break: break-all; font-family: monospace; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="card">
    ${svgString}
    <p class="url">${urlInfo.publicUrl}</p>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-x-hidden overflow-y-auto p-4 sm:max-w-lg sm:p-6 custom-scrollbar">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pe-6">
            <DialogTitle className="text-base sm:text-lg">
              Public Form Link &amp; QR Code
            </DialogTitle>
            <CustomFormStatusBadge status={form.status} size="sm" />
          </div>
          <DialogDescription>
            Share this link or QR code with church members to collect responses
            for <strong className="text-(--ln-fg-primary)">{form.title}</strong>
            .
          </DialogDescription>
        </DialogHeader>

        {form.status !== "published" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <AlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              This form is currently <strong>{form.status}</strong>. Public
              visitors will not be able to submit responses until you publish
              it.
            </span>
          </div>
        )}

        {!urlInfo.isConfigured ? (
          <div className="space-y-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1.5">
                <p className="font-semibold">
                  Production Base URL Not Configured
                </p>
                <p className="leading-relaxed">
                  To prevent generating QR codes that point to a temporary{" "}
                  <code className="rounded bg-amber-500/20 px-1 py-0.5 font-mono">
                    localhost
                  </code>{" "}
                  address, QR code generation is paused until a production domain
                  is configured.
                </p>
                <p className="leading-relaxed">
                  Configure{" "}
                  <code className="rounded bg-amber-500/20 px-1 py-0.5 font-mono font-semibold">
                    NEXT_PUBLIC_APP_URL
                  </code>{" "}
                  in your environment variables, or update{" "}
                  <strong>Public QR Registration Base URL</strong> in{" "}
                  <Link
                    href="/settings"
                    className="font-semibold underline hover:text-brand-600"
                  >
                    System Settings
                  </Link>
                  .
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-(--ln-border) bg-(--ln-surface) p-3">
              <span className="block text-[11px] font-medium text-(--ln-fg-muted)">
                Form Route Path
              </span>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-(--ln-fg-primary)">
                  {urlInfo.relativePath}
                </code>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={handleCopyLink}
                >
                  {copiedLink ? (
                    <>
                      <CheckIcon className="size-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copy Path
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center rounded-2xl border border-(--ln-border) bg-(--ln-surface-warm)/35 p-5 text-center">
              <QrCodeDisplay value={urlInfo.publicUrl!} size={200} />

              <h4 className="mt-3 text-base font-semibold text-(--ln-fg-primary)">
                {form.title}
              </h4>
              <p className="mt-0.5 text-xs text-(--ln-fg-muted)">
                {qrSubtitle}
              </p>
            </div>

            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-(--ln-fg-muted)">
                Public Form URL
              </span>
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/60 px-3 py-2">
                <LinkIcon className="size-4 shrink-0 text-(--ln-fg-muted)" />
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-(--ln-fg-secondary)">
                  {urlInfo.publicUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={handleCopyLink}
                  className="shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <CheckIcon className="size-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copy Link
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPng}
                className="flex-1 justify-center"
              >
                <DownloadIcon className="size-3.5" />
                Download PNG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadSvg}
                className="flex-1 justify-center"
              >
                <DownloadIcon className="size-3.5" />
                Download SVG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrintQr}
                className="flex-1 justify-center"
              >
                <PrinterIcon className="size-3.5" />
                Print QR
              </Button>
            </div>
          </>
        )}

        <div className="flex flex-col-reverse items-stretch justify-end gap-2 border-t border-(--ln-border) pt-3 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            nativeButton={false}
            render={<Link href={`/forms/${form.slug}`} target="_blank" />}
          >
            <EyeIcon className="size-4" />
            Preview Public Form
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
