# Laporan Simulasi Statistik Monte Carlo & Deteksi Anomali Eksposur Talenta — TiMu (Titik Temu)

## 1. Latar Belakang & Model Matematika

Pada mekanisme **Blind Skill-First Discovery** di TiMu, sistem menerapkan distribusi adil (*Rookie Rotation*) agar talenta pemula prioritas tetap mendapatkan eksposur yang merata pada *swipe deck* UMKM tanpa terjadi bias ekstrem (penumpukan atau dominasi tidak wajar dalam satu sesi).

Untuk memvalidasi kewajaran distribusi serta mendeteksi anomali eksposur, dilakukan simulasi **Monte Carlo** sebanyak **$N_{\text{sim}} = 1.000.000$** sesi *swipe deck* UMKM menggunakan **Distribusi Hipergeometrik** (pengambilan tanpa pengembalian):

- **Ukuran Populasi Kandidat ($N$):** $50$ talenta aktif pada kategori & wilayah yang sama.
- **Jumlah Talenta Pemula Prioritas ($K$):** $5$ kandidat.
- **Ukuran Sesi Swipe Deck ($n$):** $10$ kartu kandidat per sesi pencarian UMKM.
- **Variabel Acak ($X$):** Jumlah Talenta Pemula Prioritas yang muncul dalam $1$ sesi *swipe* ($X \in \{0, 1, 2, 3, 4, 5\}$).

$$P(X = k) = \frac{\binom{K}{k}\binom{N-K}{n-k}}{\binom{N}{n}}$$

Total kombinasi *deck* yang mungkin terbentuk:

$$\binom{50}{10} = 10.272.278.170 \text{ kombinasi}$$

Nilai teoritis:

$$\mu = n \cdot \frac{K}{N} = 10 \cdot \frac{5}{50} = 1.000000$$

$$\sigma^2 = n \cdot \frac{K}{N} \cdot \left(1 - \frac{K}{N}\right) \cdot \frac{N - n}{N - 1} = 10 \cdot 0.1 \cdot 0.9 \cdot \frac{40}{49} \approx 0.734694, \quad \sigma \approx 0.857143$$

---

## 2. Hasil Output Simulasi (`1.000.000` Putaran)

Dijalankan melalui skrip `reports/timu_statistical_simulation.py` (`seed = 2026`):

```text
Mean: 0.999793
Variance: 0.7351929571510002
Std Dev: 0.8574339374849821
Anomalies detected (Z > 3): 4050
Total Kombinasi deck: 10,272,278,170
Jumlah Talenta Pemula Prioritas (X)
1    431123
0    310834
2    209625
3    44368
4    3934
5    116
Name: count, dtype: int64
```

| Jumlah Talenta Pemula Prioritas ($X$) | Frekuensi Simulasi | Proporsi (%) | Z-Score | Kategori |
| :---: | :---: | :---: | :---: | :--- |
| **0** | 310.834 | 31,08% | $-1,17$ | Normal |
| **1** | 431.123 | 43,11% | $+0,00$ | Normal (Modus) |
| **2** | 209.625 | 20,96% | $+1,17$ | Normal |
| **3** | 44.368 | 4,44% | $+2,33$ | Normal |
| **4** | 3.934 | 0,39% | $+3,50$ | **Anomali / Langka ($Z > 3$)** |
| **5** | 116 | 0,01% | $+4,67$ | **Anomali / Langka ($Z > 3$)** |

---

## 3. Visualisasi Distribusi & Anomali

![Distribusi Kemunculan Talenta Pemula Prioritas dalam 1.000.000 Sesi Swipe TiMu](./timu_distribusi_anomali_simulasi.png)

---

## 4. Analisis Singkat untuk Laporan

1. **Konvergensi ke Nilai Teoritis:** Hasil simulasi $1.000.000$ putaran menghasilkan `Mean = 0.999793` (galat relatif $0,02\%$ terhadap $\mu = 1,0$) dan `Variance = 0.735193` (sangat dekat dengan $\sigma^2 = 0,734694$), membuktikan kestabilan sampling sistem.
2. **Deteksi Anomali ($Z > 3$):** Kejadian penumpukan ekstrem ($\ge 4$ talenta pemula prioritas dalam satu *deck* acak) hanya terjadi sebanyak **4.050 kali** ($0,405\%$) dari $1.000.000$ sesi. Ambang $Z > 3$ efektif dipakai sebagai batas deteksi anomali eksposur/manipulasi *ranking* pada audit platform TiMu.
3. **Reproduksibilitas:** Jalankan ulang kapan saja dengan perintah `python reports/timu_statistical_simulation.py`.
