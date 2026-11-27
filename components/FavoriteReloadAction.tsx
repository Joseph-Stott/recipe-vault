"use client";

export default function FavoriteReloadAction() {
    return (
        <div className="space-y-2">
            <p>Reload to confirm the current favorite state before changing it again.</p>
            <button className="rounded-lg border border-zinc-600 px-3 py-2 text-zinc-100 hover:bg-zinc-800"
                onClick={() => window.location.reload()}>
                Reload favorites
            </button>
        </div>
    );
}
