"use client";

import { useEffect, useRef, useState } from "react";
import { getRecipeBackup, type BackupDownload } from "@/lib/backupApi";
import { getApiErrorMessage } from "@/lib/apiClient";

export default function ExportBackupButton() {
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [recovery, setRecovery] = useState<BackupDownload | null>(null);
    const feedback = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // Keep new feedback clear of the fixed Add Recipe control on short screens.
        feedback.current?.scrollIntoView({ block: "center" });
    }, [error, recovery]);

    function saveFile({ contents, filename }: BackupDownload) {
        setError(null);
        try {
            const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
            const link = document.createElement("a");
            try {
                link.href = url;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
            } finally {
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        } catch {
            setError("The download could not be started. Please try again.");
        }
    }

    async function download() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError(null);
        setRecovery(null);
        try {
            const file = await getRecipeBackup();
            if (file.warning) setRecovery(file);
            else saveFile(file);
        } catch (error) {
            setError(getApiErrorMessage(error, "The backup download could not be started. Please try again."));
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    return (
        <div className="flex w-full max-w-sm flex-col gap-2 text-center">
            <button
                type="button"
                title="Download recipe backup"
                className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-medium text-zinc-100 transition-colors duration-200 hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-wait disabled:opacity-50"
                disabled={busy}
                aria-busy={busy}
                onClick={download}
            >
                {busy ? "Preparing backup..." : "Export Backup"}
            </button>
            {(error || recovery) && (
                <div ref={feedback} className="flex flex-col gap-2 text-sm">
                    {recovery && (
                        <div className="flex flex-col gap-2 rounded-lg border border-amber-700 bg-zinc-900 p-3 text-amber-100">
                            <div role="alert">
                                <p className="font-semibold">Backup needs review</p>
                                <p>{recovery.warning}</p>
                                <p className="mt-2">Keep your last good backup. You can save this copy for review.</p>
                            </div>
                            <button
                                type="button"
                                className="cursor-pointer rounded-lg border border-amber-500 px-3 py-2 font-medium hover:bg-zinc-800"
                                onClick={() => saveFile(recovery)}
                            >
                                Download recovery copy
                            </button>
                        </div>
                    )}
                    {error && <p role="alert" className="text-red-300">{error}</p>}
                </div>
            )}
        </div>
    );
}
