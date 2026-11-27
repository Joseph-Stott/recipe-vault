"use client";

import { useEffect, useRef, useState } from "react";
import { getRecipeBackup } from "@/lib/backupApi";
import { getApiErrorMessage } from "@/lib/apiClient";

export default function ExportBackupButton() {
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const errorMessage = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        // Keep new feedback clear of the fixed Add Recipe control on short screens.
        if (error) errorMessage.current?.scrollIntoView({ block: "center" });
    }, [error]);

    async function download() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError(null);
        try {
            const { contents, filename } = await getRecipeBackup();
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
            {error && <p ref={errorMessage} role="alert" className="text-sm text-red-300">{error}</p>}
        </div>
    );
}
