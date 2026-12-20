"""
Simulasi Statistik Monte Carlo & Deteksi Anomali (Z > 3) — TiMu (Titik Temu)
Model: Distribusi Hipergeometrik Kemunculan Talenta Pemula Prioritas (Rookie Rotation)
dalam 1.000.000 Sesi Pencarian Swipe Deck UMKM.

Output:
  1. Ringkasan statistik di stdout (Mean, Variance, Std Dev, Anomalies Z > 3,
     Total Kombinasi Deck, dan tabel distribusi frekuensi).
  2. Grafik batang resolusi tinggi (300 DPI) bergaya laporan akademik:
     reports/timu_distribusi_anomali_simulasi.png
"""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt


def run_simulation(
    n_simulations: int = 1_000_000,
    pool_size: int = 50,
    rookie_priority_count: int = 5,
    deck_size: int = 10,
    seed: int = 2026,
) -> dict:
    """Jalankan simulasi hipergeometrik sesi swipe deck UMKM pada TiMu."""
    rng = np.random.default_rng(seed)

    # X = jumlah Talenta Pemula Prioritas yang muncul dalam 1 sesi swipe (deck_size kandidat)
    samples = rng.hypergeometric(
        ngood=rookie_priority_count,
        nbad=pool_size - rookie_priority_count,
        nsample=deck_size,
        size=n_simulations,
    )

    mean_val = float(np.mean(samples))
    var_val = float(np.var(samples, ddof=0))
    std_val = float(np.std(samples, ddof=0))

    # Deteksi anomali berbasis Z-Score (Z > 3)
    z_scores = (samples - mean_val) / std_val
    anomaly_mask = z_scores > 3.0
    anomalies_count = int(np.sum(anomaly_mask))

    total_combinations = math.comb(pool_size, deck_size)

    # Tabel frekuensi (seperti pandas value_counts pada output notebook)
    freq_series = pd.Series(samples, name="Jumlah Talenta Pemula Prioritas (X)").value_counts()
    freq_sorted = freq_series.sort_index()

    # Tentukan kategori mana yang termasuk anomali (Z > 3)
    anomaly_values = sorted(
        int(x) for x in freq_sorted.index if ((x - mean_val) / std_val) > 3.0
    )

    return {
        "n_simulations": n_simulations,
        "pool_size": pool_size,
        "rookie_priority_count": rookie_priority_count,
        "deck_size": deck_size,
        "mean": mean_val,
        "variance": var_val,
        "std_dev": std_val,
        "anomalies_count": anomalies_count,
        "anomaly_values": anomaly_values,
        "total_combinations": total_combinations,
        "freq_series": freq_series,
        "freq_sorted": freq_sorted,
    }


def save_chart(result: dict, output_path: Path) -> None:
    freq_sorted: pd.Series = result["freq_sorted"]
    anomaly_values: list[int] = result["anomaly_values"]
    n_sim: int = result["n_simulations"]

    x_vals = list(freq_sorted.index)
    y_vals = [int(v) for v in freq_sorted.values]

    fig, ax = plt.subplots(figsize=(10, 5.4), dpi=300)
    fig.patch.set_facecolor("white")
    ax.set_facecolor("white")

    colors = ["#ADD8E6" if x not in anomaly_values else "#FF0000" for x in x_vals]
    bars = ax.bar(x_vals, y_vals, color=colors, edgecolor="#4A5568", linewidth=0.9, width=0.78)

    # Label angka di atas setiap batang
    max_y = max(y_vals)
    for bar, val in zip(bars, y_vals):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            val + max_y * 0.012,
            f"{val}",
            ha="center",
            va="bottom",
            fontsize=9.5,
            color="#111827",
        )

    # Legend custom sesuai gaya laporan
    from matplotlib.patches import Patch

    anom_label = (
        f"Anomali / Langka (≥{min(anomaly_values)} Talenta, Z > 3)"
        if anomaly_values
        else "Anomali / Langka (Z > 3)"
    )
    legend_handles = [
        Patch(facecolor="#ADD8E6", edgecolor="#4A5568", label="Frekuensi Simulasi"),
        Patch(facecolor="#FF0000", edgecolor="#4A5568", label=anom_label),
    ]
    ax.legend(handles=legend_handles, loc="upper right", frameon=True, fontsize=9.5)

    ax.set_title(
        f"Distribusi Kemunculan Talenta Pemula Prioritas dalam {n_sim} Sesi Swipe TiMu",
        fontsize=12.5,
        pad=12,
        color="#111827",
    )
    ax.set_xlabel("Jumlah Talenta Pemula Prioritas per Sesi Swipe (X)", fontsize=10.5, color="#111827")
    ax.set_ylabel("Frekuensi (Jumlah Kejadian)", fontsize=10.5, color="#111827")
    ax.set_xticks(x_vals)
    ax.set_ylim(0, max_y * 1.12)
    ax.yaxis.grid(True, linestyle="--", alpha=0.45, color="#9CA3AF")
    ax.set_axisbelow(True)

    plt.tight_layout()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    plt.savefig(output_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    res = run_simulation()

    print(f"Mean: {res['mean']}")
    print(f"Variance: {res['variance']}")
    print(f"Std Dev: {res['std_dev']}")
    print(f"Anomalies detected (Z > 3): {res['anomalies_count']}")
    print(f"Total Kombinasi deck: {res['total_combinations']:,}")
    print("Jumlah Talenta Pemula Prioritas (X)")
    for k, v in res["freq_series"].items():
        print(f"{k:<4d} {v}")
    print("Name: count, dtype: int64")

    out_png = Path(__file__).resolve().parent / "timu_distribusi_anomali_simulasi.png"
    save_chart(res, out_png)
    print(f"\nGrafik tersimpan di: {out_png}")


if __name__ == "__main__":
    main()
