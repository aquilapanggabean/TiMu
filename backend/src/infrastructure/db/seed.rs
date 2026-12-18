use argon2::{
    password_hash::{PasswordHasher, SaltString},
    Argon2,
};
use chrono::{Duration, Utc};
use rand::rngs::OsRng;
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::PgPool;

use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::{hash_email, PiiCipher};

fn hash_password(plain: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(plain.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::internal(format!("Argon2 hash error: {e}")))
}

fn short_tag(seed: &str, len: usize) -> String {
    let mut hasher = Sha256::new();
    hasher.update(seed.as_bytes());
    let hex_str = hex::encode(hasher.finalize()).to_ascii_uppercase();
    hex_str.chars().take(len).collect()
}

/// Seeds non-login showcase UMKM merchants, blind discovery talents, public opportunities,
/// and the sample public verification certificate. Safe for production (`auth_provider = 'system'`).
pub async fn seed_marketplace_catalog(pool: &PgPool, cipher: &PiiCipher) -> Result<(), AppError> {
    let now = Utc::now();
    let days_ago = |d: i64| now - Duration::days(d);
    let hours_ago = |h: i64| now - Duration::hours(h);

    // 1. System SMEs / Showcase Merchants (16 UMKM)
    let system_smes = [
        (
            "sme_keripik",
            "Keripik Lembang",
            "sme.keripik@timu.internal",
            "Bandung",
        ),
        (
            "sme_dapur",
            "Dapur Mama",
            "sme.dapur@timu.internal",
            "Bandung",
        ),
        (
            "sme_harbor",
            "Harbor Roast Supply",
            "sme.harbor@timu.internal",
            "Jakarta",
        ),
        (
            "sme_kopi_senja",
            "Kedai Kopi Nusantara",
            "sme.kopisenja@timu.internal",
            "Bandung",
        ),
        (
            "sme_berkah",
            "Toko Berkah",
            "sme.berkah@timu.internal",
            "Bandung",
        ),
        (
            "sme_dapur_mama",
            "Dapur Mama Catering",
            "sme.dapurmama@timu.internal",
            "Bandung",
        ),
        (
            "sme_batik_sekar",
            "Batik Sekar Solo",
            "sme.batiksekar@timu.internal",
            "Surakarta",
        ),
        (
            "sme_glowlokal",
            "GlowLokal Skincare Jogja",
            "sme.glowlokal@timu.internal",
            "Yogyakarta",
        ),
        (
            "sme_roti_braga",
            "Roti Hangat Braga",
            "sme.rotibraga@timu.internal",
            "Bandung",
        ),
        (
            "sme_sambal_roa",
            "Sambal Roa Nusantara",
            "sme.sambalroa@timu.internal",
            "Makassar",
        ),
        (
            "sme_tenun_bali",
            "Tenun Bali Heritage",
            "sme.tenunbali@timu.internal",
            "Denpasar",
        ),
        (
            "sme_kopi_malang",
            "Roastery Apel Malang",
            "sme.kopimalang@timu.internal",
            "Malang",
        ),
        (
            "sme_laundry_express",
            "KlinExpress Laundry",
            "sme.klinexpress@timu.internal",
            "Surabaya",
        ),
        (
            "sme_kue_medan",
            "Bolu Meranti Kreatif",
            "sme.bolumeranti@timu.internal",
            "Medan",
        ),
        (
            "sme_craft_jogja",
            "Kayu Manis Craft",
            "sme.kayumanis@timu.internal",
            "Yogyakarta",
        ),
        (
            "sme_tani_organik",
            "Kebun Sehat Lembang",
            "sme.kebunsehat@timu.internal",
            "Bandung",
        ),
    ];

    for (id, biz_name, email, city) in system_smes {
        let email_hash = hash_email(email);
        let email_enc = cipher.encrypt(id, email)?;
        let (lat, lng) = match city {
            "Jakarta" => (-6.2088, 106.8456),
            "Surabaya" => (-7.2575, 112.7521),
            "Surakarta" => (-7.5755, 110.8243),
            "Yogyakarta" => (-7.7956, 110.3695),
            "Makassar" => (-5.1477, 119.4327),
            "Denpasar" => (-8.6705, 115.2126),
            "Malang" => (-7.9666, 112.6326),
            "Medan" => (3.5952, 98.6722),
            "Semarang" => (-6.9667, 110.4167),
            _ => (-6.9175, 107.6191),
        };
        sqlx::query(
            r#"
            INSERT INTO users (
                id, email_hash, email_enc, auth_provider, email_verified,
                full_name, active_mode, has_talent_profile, has_employer_profile,
                city, lat, lng, created_at
            ) VALUES ($1, $2, $3, 'system', true, $4, 'employer', false, true, $5, $6, $7, $8)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(id)
        .bind(email_hash)
        .bind(email_enc)
        .bind(biz_name)
        .bind(city)
        .bind(lat)
        .bind(lng)
        .bind(days_ago(30))
        .execute(pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO employer_profiles (
                user_id, business_name, industry, city, token_balance, is_verified
            ) VALUES ($1, $2, 'UMKM Lokal', $3, 10, true)
            ON CONFLICT (user_id) DO NOTHING
            "#,
        )
        .bind(id)
        .bind(biz_name)
        .bind(city)
        .execute(pool)
        .await?;
    }

    // 2. Blind Discovery Candidates
    struct CandSeed<'a> {
        id: &'a str,
        code: &'a str,
        full_name: &'a str,
        email: &'a str,
        phone: &'a str,
        headline: &'a str,
        category: &'a str,
        education: &'a str,
        experience: &'a str,
        no_formal: bool,
        field: &'a str,
        interests: &'a [&'a str],
        skills: &'a [&'a str],
        work_modes: &'a [&'a str],
        bootcamp: &'a str,
        portfolio: &'a str,
        city: &'a str,
        lat: f64,
        lng: f64,
        exp: i32,
        tier: i32,
        verified: bool,
        premium: bool,
        gigs: i32,
        palette: &'a str,
        active_h: i64,
    }

    let candidates = [
        CandSeed {
            id: "cand_nadia",
            code: "TM-4082",
            full_name: "Nadia Kusuma",
            email: "nadia.kusuma@timu.internal",
            phone: "+6281220408200",
            headline: "Desainer Canva & Copywriter untuk UMKM",
            category: "Mahasiswa",
            education: "Universitas Padjadjaran · Semester 5",
            experience: "Membantu 3 kedai kopi lokal membuat desain menu, konten Instagram, dan copywriting promo.",
            no_formal: false,
            field: "Desain Grafis & Feed Medsos",
            interests: &["UMKM Kuliner & F&B", "Konten Harian Medsos", "Proyek Desain & Website"],
            skills: &["Desain Feed IG/Canva", "Copywriting", "Desain Kemasan & Menu"],
            work_modes: &["onsite", "remote", "hybrid"],
            bootcamp: "MySkill Creative Design & Copywriting Cohort",
            portfolio: "https://portfolio.example.com/tm-4082",
            city: "Bandung",
            lat: -6.907,
            lng: 107.618,
            exp: 260,
            tier: 2,
            verified: true,
            premium: true,
            gigs: 3,
            palette: "#5E7413",
            active_h: 1,
        },
        CandSeed {
            id: "cand_bagas",
            code: "TM-5190",
            full_name: "Bagas Wicaksono",
            email: "bagas.w@timu.internal",
            phone: "+6281351901122",
            headline: "Spesialis Admin Marketplace & Konten Reels",
            category: "Fresh Graduate",
            education: "Politeknik Negeri Bandung · D3 Pemasaran",
            experience: "Menyelesaikan 4 kampanye Reels & iklan lokal (1 proyek terverifikasi di TiMu) untuk kedai makanan dan toko oleh-oleh.",
            no_formal: true,
            field: "Social Media Manager",
            interests: &["UMKM Kuliner & F&B", "Konten Harian Medsos", "Kerja Part-Time Rutin"],
            skills: &["Edit Video TikTok/Reels", "Admin Shopee / Tokopedia", "Meta Ads"],
            work_modes: &["remote", "onsite"],
            bootcamp: "RevoU Performance Marketing Track",
            portfolio: "https://portfolio.example.com/tm-5190",
            city: "Bandung",
            lat: -6.8722,
            lng: 107.5738,
            exp: 115,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 1,
            palette: "#6B7C1E",
            active_h: 2,
        },
        CandSeed {
            id: "cand_claire",
            code: "TM-6231",
            full_name: "Claire Tan",
            email: "claire.tan@timu.internal",
            phone: "+6591234567",
            headline: "Developer Website & Katalog UMKM",
            category: "Alumni Bootcamp",
            education: "Fullstack Web Bootcamp (2025)",
            experience: "Membangun katalog produk web dan formulir pesanan WhatsApp untuk 4 toko roti dan kafe (4 proyek terverifikasi di TiMu).",
            no_formal: false,
            field: "Pembuatan Website UMKM / WordPress",
            interests: &["Proyek Desain & Website", "Proyek Jangka Pendek (1–7 Hari)", "UMKM Kuliner & F&B"],
            skills: &["Pembuatan Website UMKM", "Admin Shopee / Tokopedia", "Foto Produk"],
            work_modes: &["remote"],
            bootcamp: "Google UX & Web Engineering Track",
            portfolio: "https://portfolio.example.com/tm-6231",
            city: "Jakarta",
            lat: -6.2088,
            lng: 106.8456,
            exp: 340,
            tier: 2,
            verified: true,
            premium: false,
            gigs: 4,
            palette: "#4F6110",
            active_h: 3,
        },
        CandSeed {
            id: "cand_dimas",
            code: "TM-7305",
            full_name: "Dimas Nugroho",
            email: "dimas.n@timu.internal",
            phone: "+6285773054433",
            headline: "Analis Pembukuan & Operasional UMKM",
            category: "Mahasiswa",
            education: "Universitas Airlangga · Akuntansi",
            experience: "Membuat template pembukuan kas bulanan dan pelacakan stok untuk 1 toko ritel keluarga (1 proyek terverifikasi di TiMu).",
            no_formal: false,
            field: "Pembukuan & Akuntansi UMKM",
            interests: &["Kerja Part-Time Rutin", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Pembukuan & Arus Kas", "Excel & Laporan Keuangan", "Customer Service Chat"],
            work_modes: &["remote", "onsite"],
            bootcamp: "Digitalent Data Analytics Fundamentals",
            portfolio: "https://portfolio.example.com/tm-7305",
            city: "Surabaya",
            lat: -7.2575,
            lng: 112.7521,
            exp: 175,
            tier: 1,
            verified: false,
            premium: false,
            gigs: 1,
            palette: "#445411",
            active_h: 4,
        },
        CandSeed {
            id: "cand_salsa",
            code: "TM-8412",
            full_name: "Salsa Ramadhani",
            email: "salsa.r@timu.internal",
            phone: "+6281984125500",
            headline: "Barista Event & Kru Operasional F&B",
            category: "Mahasiswa",
            education: "STP NHI Bandung · Manajemen Tata Boga",
            experience: "Berpengalaman sebagai barista pop-up booth dan kru bazar kuliner kampus akhir pekan (siap proyek perdana di TiMu).",
            no_formal: true,
            field: "Barista",
            interests: &["UMKM Kuliner & F&B", "Event & Booth Akhir Pekan", "Kerja Part-Time Rutin"],
            skills: &["Latte Art", "Kasir POS", "Barista/Waitstaff Event"],
            work_modes: &["onsite", "hybrid"],
            bootcamp: "Pelatihan Barista Dasar Bandung (2025)",
            portfolio: "https://portfolio.example.com/tm-8412",
            city: "Bandung",
            lat: -6.868,
            lng: 107.593,
            exp: 100,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 0,
            palette: "#3B4D0C",
            active_h: 1,
        },
        CandSeed {
            id: "cand_reza",
            code: "TM-9041",
            full_name: "Reza Mahendra",
            email: "reza.m@timu.internal",
            phone: "+6281290417788",
            headline: "Fotografer Produk Katalog & Kuliner UMKM",
            category: "Fresh Graduate",
            education: "ISI Yogyakarta · Fotografi",
            experience: "Memotret katalog makanan & produk skincare untuk 5 UMKM di Yogyakarta dengan setup lighting portabel.",
            no_formal: false,
            field: "Fotografi & Videografi Produk",
            interests: &["UMKM Kuliner & F&B", "Fesyen & Kecantikan", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Foto Produk", "Edit Foto Lightroom", "Video Produk Singkat"],
            work_modes: &["onsite", "hybrid"],
            bootcamp: "Kelas Fotografi Produk Katalog UMKM (2025)",
            portfolio: "https://portfolio.example.com/tm-9041",
            city: "Yogyakarta",
            lat: -7.7956,
            lng: 110.3695,
            exp: 220,
            tier: 2,
            verified: true,
            premium: true,
            gigs: 3,
            palette: "#3730A3",
            active_h: 2,
        },
        CandSeed {
            id: "cand_putri",
            code: "TM-9156",
            full_name: "Putri Lestari",
            email: "putri.l@timu.internal",
            phone: "+6281391562211",
            headline: "Copywriter Katalog Marketplace & Medsos",
            category: "Mahasiswa Tingkat Akhir",
            education: "Universitas Diponegoro · Ilmu Komunikasi",
            experience: "Menulis deskripsi produk Shopee, artikel blog SEO, dan skrip promosi WhatsApp Broadcast untuk toko fesyen lokal.",
            no_formal: false,
            field: "Copywriting & Penulisan Konten",
            interests: &["Fesyen & Kecantikan", "Konten Harian Medsos", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Copywriting", "Penulisan Deskripsi Produk", "Riset Kata Kunci SEO"],
            work_modes: &["remote"],
            bootcamp: "Digital Copywriting Intensive Semarang (2025)",
            portfolio: "https://portfolio.example.com/tm-9156",
            city: "Semarang",
            lat: -6.9667,
            lng: 110.4167,
            exp: 145,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 2,
            palette: "#059669",
            active_h: 3,
        },
        CandSeed {
            id: "cand_fajar",
            code: "TM-9288",
            full_name: "Fajar Hidayat",
            email: "fajar.h@timu.internal",
            phone: "+6282192883344",
            headline: "Admin Marketplace Shopee/Tokopedia & CS",
            category: "Freelancer Pemula",
            education: "Universitas Hasanuddin · Sistem Informasi",
            experience: "Membantu rekap pesanan harian Shopee/Tokopedia, balas chat pelanggan cepat, dan pembaruan stok di spreadsheet.",
            no_formal: false,
            field: "Admin Marketplace & Layanan Pelanggan",
            interests: &["Kerja Part-Time Rutin", "UMKM Kuliner & F&B", "Fesyen & Kecantikan"],
            skills: &["Admin Shopee / Tokopedia", "Customer Service Chat", "Data Entry & Spreadsheet"],
            work_modes: &["remote", "hybrid"],
            bootcamp: "Pelatihan E-Commerce Operations Makassar (2025)",
            portfolio: "https://portfolio.example.com/tm-9288",
            city: "Makassar",
            lat: -5.1477,
            lng: 119.4327,
            exp: 130,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 2,
            palette: "#B45309",
            active_h: 1,
        },
        CandSeed {
            id: "cand_intan",
            code: "TM-9374",
            full_name: "Intan Permata",
            email: "intan.p@timu.internal",
            phone: "+6285693746677",
            headline: "Desainer UI/UX Katalog & Landing Page UMKM",
            category: "Alumni Bootcamp",
            education: "Telkom University · Desain Produk",
            experience: "Merancang antarmuka katalog digital mobile-first dan halaman profil UMKM di Figma.",
            no_formal: false,
            field: "UI/UX & Desain Website",
            interests: &["Proyek Desain & Website", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Figma / UI Design", "Pembuatan Website UMKM", "Desain Feed IG/Canva"],
            work_modes: &["remote", "hybrid"],
            bootcamp: "UI/UX Product Design Cohort (2025)",
            portfolio: "https://portfolio.example.com/tm-9374",
            city: "Bandung",
            lat: -6.973,
            lng: 107.6304,
            exp: 280,
            tier: 2,
            verified: true,
            premium: true,
            gigs: 3,
            palette: "#1E293B",
            active_h: 2,
        },
        CandSeed {
            id: "cand_yoga",
            code: "TM-9490",
            full_name: "Yoga Pratama",
            email: "yoga.p@timu.internal",
            phone: "+6287894901122",
            headline: "Editor Video TikTok & Reels untuk Brand Lokal",
            category: "Mahasiswa",
            education: "Universitas Udayana · Ilmu Komunikasi",
            experience: "Mengedit video TikTok & Instagram Reels berdurasi 15–45 detik untuk 2 brand wisata dan kafe lokal di Bali.",
            no_formal: true,
            field: "Video Editing & Konten Pendek",
            interests: &["Konten Harian Medsos", "UMKM Kuliner & F&B", "Event & Booth Akhir Pekan"],
            skills: &["Edit Video TikTok/Reels", "CapCut & Premiere", "Desain Feed IG/Canva"],
            work_modes: &["remote", "onsite"],
            bootcamp: "Short-Form Video Creator Workshop Denpasar",
            portfolio: "https://portfolio.example.com/tm-9490",
            city: "Denpasar",
            lat: -8.6705,
            lng: 115.2126,
            exp: 105,
            tier: 1,
            verified: false,
            premium: false,
            gigs: 0,
            palette: "#0369A1",
            active_h: 5,
        },
        CandSeed {
            id: "cand_arief",
            code: "TM-9512",
            full_name: "Arief Darmawan",
            email: "arief.d@timu.internal",
            phone: "+6281195128899",
            headline: "Spesialis Meta Ads & Host Live TikTok Shop",
            category: "Fresh Graduate",
            education: "Universitas Indonesia · Ilmu Komunikasi",
            experience: "Mengelola iklan Meta Ads & siaran live TikTok Shop untuk 4 merek fesyen dan kecantikan lokal dengan ROAS > 3.5x.",
            no_formal: false,
            field: "Performance Marketing & Live Commerce",
            interests: &["Fesyen & Kecantikan", "Konten Harian Medsos", "Kerja Part-Time Rutin"],
            skills: &["Meta Ads", "TikTok Live Host", "Analisis ROAS & Funnel"],
            work_modes: &["hybrid", "onsite", "remote"],
            bootcamp: "RevoU Digital Marketing Intensive (2025)",
            portfolio: "https://portfolio.example.com/tm-9512",
            city: "Jakarta",
            lat: -6.2297,
            lng: 106.8295,
            exp: 295,
            tier: 2,
            verified: true,
            premium: true,
            gigs: 4,
            palette: "#1D4ED8",
            active_h: 1,
        },
        CandSeed {
            id: "cand_dina",
            code: "TM-9624",
            full_name: "Dina Kartika",
            email: "dina.k@timu.internal",
            phone: "+6281296247711",
            headline: "Desainer Kemasan Makanan & Ilustrator Brand UMKM",
            category: "Alumni Bootcamp",
            education: "Universitas Negeri Malang · Desain Komunikasi Visual",
            experience: "Merancang kemasan pouch, stiker label BPOM, dan karakter maskot untuk 5 produsen makanan ringan Jawa Timur.",
            no_formal: false,
            field: "Desain Kemasan & Ilustrasi Brand",
            interests: &["UMKM Kuliner & F&B", "Proyek Desain & Website", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Desain Kemasan & Menu", "Adobe Illustrator", "Desain Feed IG/Canva"],
            work_modes: &["remote", "hybrid"],
            bootcamp: "Skill Academy Packaging & Branding Lab (2025)",
            portfolio: "https://portfolio.example.com/tm-9624",
            city: "Malang",
            lat: -7.9666,
            lng: 112.6326,
            exp: 265,
            tier: 2,
            verified: true,
            premium: false,
            gigs: 3,
            palette: "#7C3AED",
            active_h: 2,
        },
        CandSeed {
            id: "cand_bima",
            code: "TM-9738",
            full_name: "Bima Sakti Putra",
            email: "bima.sp@timu.internal",
            phone: "+6281397385544",
            headline: "Web Developer Toko Online & Integrasi Pembayaran",
            category: "Alumni Bootcamp",
            education: "ITS Surabaya · Teknik Informatika",
            experience: "Membangun storefront UMKM cepat berbasis React/Next.js serta integrasi checkout QRIS & Midtrans untuk 6 toko lokal.",
            no_formal: false,
            field: "Web & Integrasi E-Commerce",
            interests: &["Proyek Desain & Website", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Pembuatan Website UMKM", "Integrasi Pembayaran QRIS", "SEO Teknis"],
            work_modes: &["remote", "hybrid"],
            bootcamp: "Hacktiv8 Fullstack Developer Cohort (2025)",
            portfolio: "https://portfolio.example.com/tm-9738",
            city: "Surabaya",
            lat: -7.2756,
            lng: 112.742,
            exp: 540,
            tier: 3,
            verified: true,
            premium: true,
            gigs: 6,
            palette: "#0F766E",
            active_h: 1,
        },
        CandSeed {
            id: "cand_citra",
            code: "TM-9845",
            full_name: "Citra Maharani",
            email: "citra.m@timu.internal",
            phone: "+6285298452299",
            headline: "Admin Keuangan, Pajak UMKM & Rekonsiliasi Kas",
            category: "Fresh Graduate",
            education: "Universitas Diponegoro · Akuntansi Perpajakan",
            experience: "Menyusun laporan laba-rugi bulanan, rekonsiliasi mutasi QRIS/ShopeePay, dan pelaporan PPh Final UMKM 0.5%.",
            no_formal: false,
            field: "Keuangan, Admin & Operasional",
            interests: &["Kerja Part-Time Rutin", "Proyek Jangka Pendek (1–7 Hari)"],
            skills: &["Pembukuan & Arus Kas", "Excel & Laporan Keuangan", "Administrasi Pajak UMKM"],
            work_modes: &["remote", "onsite"],
            bootcamp: "Brevet Pajak AB Terapan Semarang (2025)",
            portfolio: "https://portfolio.example.com/tm-9845",
            city: "Semarang",
            lat: -6.9932,
            lng: 110.4203,
            exp: 270,
            tier: 2,
            verified: true,
            premium: false,
            gigs: 3,
            palette: "#BE123C",
            active_h: 3,
        },
        CandSeed {
            id: "cand_hanif",
            code: "TM-9901",
            full_name: "Hanif Lubis",
            email: "hanif.l@timu.internal",
            phone: "+6281299016633",
            headline: "Fotografer Menu & Videografer Konten Reels",
            category: "Mahasiswa",
            education: "Universitas Sumatera Utara · Ilmu Komunikasi",
            experience: "Mengambil foto katalog produk oleh-oleh & video pendek 9:16 siap posting untuk kafe dan toko roti lokal.",
            no_formal: true,
            field: "Fotografi & Videografi Produk",
            interests: &["UMKM Kuliner & F&B", "Konten Harian Medsos", "Event & Booth Akhir Pekan"],
            skills: &["Foto Produk", "Edit Video TikTok/Reels", "Lighting Studio Dasar"],
            work_modes: &["onsite", "hybrid"],
            bootcamp: "Creator Media Medan Workshop (2025)",
            portfolio: "https://portfolio.example.com/tm-9901",
            city: "Medan",
            lat: 3.5952,
            lng: 98.6722,
            exp: 120,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 1,
            palette: "#4338CA",
            active_h: 4,
        },
        CandSeed {
            id: "cand_tiara",
            code: "TM-9952",
            full_name: "Tiara Anindita",
            email: "tiara.a@timu.internal",
            phone: "+6285799524488",
            headline: "Customer Service Chat & Admin WhatsApp Business",
            category: "Mahasiswa",
            education: "Universitas Pendidikan Indonesia · Manajemen Bisnis",
            experience: "Menangani balasan cepat WhatsApp Business, input resi pengiriman harian, dan tindak lanjut testimoni pelanggan.",
            no_formal: false,
            field: "Admin Marketplace & Layanan Pelanggan",
            interests: &["Kerja Part-Time Rutin", "UMKM Kuliner & F&B", "Fesyen & Kecantikan"],
            skills: &["Customer Service Chat", "WhatsApp Business CRM", "Data Entry & Spreadsheet"],
            work_modes: &["remote"],
            bootcamp: "Pelatihan Layanan Pelanggan Digital Bandung",
            portfolio: "https://portfolio.example.com/tm-9952",
            city: "Bandung",
            lat: -6.8611,
            lng: 107.5939,
            exp: 110,
            tier: 1,
            verified: true,
            premium: false,
            gigs: 1,
            palette: "#0D9488",
            active_h: 2,
        },
    ];

    for c in &candidates {
        let email_hash = hash_email(c.email);
        let email_enc = cipher.encrypt(c.id, c.email)?;
        let phone_enc = cipher.encrypt(c.id, c.phone)?;

        sqlx::query(
            r#"
            INSERT INTO users (
                id, email_hash, email_enc, auth_provider, email_verified,
                full_name, active_mode, has_talent_profile, has_employer_profile,
                city, lat, lng, created_at
            ) VALUES ($1, $2, $3, 'system', true, $4, 'talent', true, false, $5, $6, $7, $8)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(c.id)
        .bind(email_hash)
        .bind(email_enc)
        .bind(c.full_name)
        .bind(c.city)
        .bind(c.lat)
        .bind(c.lng)
        .bind(days_ago(20))
        .execute(pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO user_pii_vault (user_id, phone_private_enc)
            VALUES ($1, $2)
            ON CONFLICT (user_id) DO NOTHING
            "#,
        )
        .bind(c.id)
        .bind(phone_enc)
        .execute(pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO talent_profiles (
                user_id, candidate_code, category, education_detail, experience_summary,
                has_no_formal_experience, career_field, interests, top_skills, work_modes,
                bootcamp_history, portfolio_url, headline, exp_points, tier_level,
                first_quest_completed, is_verified, is_premium, completed_gigs_count,
                avatar_palette, last_active_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, $15, true, $16, $17, $18, $19, $20
            )
            ON CONFLICT (user_id) DO NOTHING
            "#,
        )
        .bind(c.id)
        .bind(c.code)
        .bind(c.category)
        .bind(c.education)
        .bind(c.experience)
        .bind(c.no_formal)
        .bind(c.field)
        .bind(json!(c.interests))
        .bind(json!(c.skills))
        .bind(json!(c.work_modes))
        .bind(c.bootcamp)
        .bind(c.portfolio)
        .bind(c.headline)
        .bind(c.exp)
        .bind(c.tier)
        .bind(c.verified)
        .bind(c.premium)
        .bind(c.gigs)
        .bind(c.palette)
        .bind(hours_ago(c.active_h))
        .execute(pool)
        .await?;
    }

    // 3. Shared Marketplace Opportunities (owned by system SMEs, 16 open gigs/roles)
    let shared_opps = [
        (
            "opp_2",
            "sme_keripik",
            "escrow_gig",
            "Logo & desain kemasan",
            "Refresh logo dan desain stiker kemasan pouch 150g untuk 3 varian rasa Keripik Lembang agar siap masuk rak oleh-oleh.",
            "Logo vektor, 3 desain stiker kemasan siap cetak, dan mockup tampilan produk.",
            "Art, Desain & Kreatif",
            "hybrid",
            "Bandung",
            -6.8898_f64,
            107.6191_f64,
            350_000_i64,
            "2027-01-18",
            1_i32,
            3_i64,
        ),
        (
            "opp_3",
            "sme_dapur",
            "part_time",
            "Admin Konten & Reels Part-Time",
            "Membantu pengambilan video singkat dan jadwal posting Instagram/TikTok Dapur Mama 12 jam per minggu.",
            "3 video pendek per minggu, caption promo, dan laporan performa bulanan.",
            "Marketing & Media Sosial",
            "hybrid",
            "Bandung",
            -6.905_f64,
            107.6098_f64,
            1_500_000_i64,
            "2027-01-25",
            2_i32,
            4_i64,
        ),
        (
            "opp_4",
            "sme_harbor",
            "full_time",
            "Web Katalog & Admin Marketplace Junior",
            "Mengelola halaman katalog produk kopi, stok marketplace, dan integrasi tombol pemesanan WhatsApp langsung.",
            "Pembaruan katalog mingguan, laporan pesanan, dan perawatan halaman web.",
            "IT, Web & Digital",
            "remote",
            "Jakarta",
            -6.2088_f64,
            106.8456_f64,
            3_200_000_i64,
            "2027-02-10",
            1_i32,
            1_i64,
        ),
        (
            "opp_5",
            "sme_batik_sekar",
            "escrow_gig",
            "Foto Katalog 20 Motif Batik & Deskripsi Shopee",
            "Pemotretan studio sederhana untuk 20 SKU kemeja dan outer batik beserta penulisan deskripsi produk siap unggah ke Shopee.",
            "40 foto produk bersih (latar putih + lifestyle) dan file spreadsheet deskripsi 20 produk.",
            "Art, Desain & Kreatif",
            "hybrid",
            "Surakarta",
            -7.5755_f64,
            110.8243_f64,
            550_000_i64,
            "2027-01-22",
            1_i32,
            2_i64,
        ),
        (
            "opp_6",
            "sme_glowlokal",
            "escrow_gig",
            "15 Desain Feed IG Edukasi & Copywriting Promo",
            "Membuat 15 slide desain edukasi pemakaian serum & toner beserta caption persuasif yang ramah pelanggan baru.",
            "15 link template Canva editable + dokumen caption & hashtag.",
            "Marketing & Media Sosial",
            "remote",
            "Yogyakarta",
            -7.7956_f64,
            110.3695_f64,
            420_000_i64,
            "2027-01-20",
            1_i32,
            1_i64,
        ),
        (
            "opp_7",
            "sme_roti_braga",
            "part_time",
            "Pembukuan Harian & Rekap Stok Bahan Baku (Part-Time)",
            "Menyusun catatan arus kas harian outlet, rekap nota pembelian tepung/mentega, dan laporan laba rugi mingguan di Excel.",
            "Template Google Sheets otomatis + laporan mingguan setiap Minggu malam.",
            "Keuangan, Admin & Operasional",
            "remote",
            "Bandung",
            -6.9175_f64,
            107.609_f64,
            1_100_000_i64,
            "2027-02-05",
            1_i32,
            2_i64,
        ),
        (
            "opp_8",
            "sme_sambal_roa",
            "escrow_gig",
            "Landing Page Reseller & Tombol Order WhatsApp",
            "Membangun satu halaman landing page ringan untuk paket reseller Sambal Roa lengkap dengan kalkulator margin dan tombol WhatsApp.",
            "Website live siap pakai + panduan ubah harga dan testimoni.",
            "IT, Web & Digital",
            "remote",
            "Makassar",
            -5.1477_f64,
            119.4327_f64,
            750_000_i64,
            "2027-02-01",
            1_i32,
            1_i64,
        ),
        (
            "opp_9",
            "sme_tenun_bali",
            "escrow_gig",
            "Video Pendek Cerita Pengrajin & 8 Reels Produk Tenun",
            "Mengedit video dokumentasi proses tenun menjadi 8 klip vertikal Reels/TikTok berdurasi 20–35 detik dengan subtitle dwibahasa.",
            "8 file video MP4 siap unggah (rasio 9:16) + file subtitle SRT.",
            "Marketing & Media Sosial",
            "remote",
            "Denpasar",
            -8.6705_f64,
            115.2126_f64,
            480_000_i64,
            "2027-01-28",
            1_i32,
            2_i64,
        ),
        (
            "opp_10",
            "sme_kopi_malang",
            "escrow_gig",
            "Desain Label Kopi Drip Bag & Kartu Panduan Seduh",
            "Merancang stiker depan-belakang 4 varian single origin kopi Malang dan insert card cara seduh untuk pembeli marketplace.",
            "File desain CMYK siap cetak PDF/AI + mockup 3D produk.",
            "Art, Desain & Kreatif",
            "remote",
            "Malang",
            -7.9666_f64,
            112.6326_f64,
            390_000_i64,
            "2027-01-29",
            1_i32,
            1_i64,
        ),
        (
            "opp_11",
            "sme_laundry_express",
            "part_time",
            "Setup Meta Ads Lokal & WhatsApp Follow-Up Outlet",
            "Menyiapkan 3 set iklan radius 5 km di Surabaya Timur dan template pesan follow-up antar-jemput pelanggan di WhatsApp Business.",
            "Struktur kampanye Meta Ads aktif + laporan evaluasi mingguan selama 2 minggu.",
            "Marketing & Media Sosial",
            "hybrid",
            "Surabaya",
            -7.2575_f64,
            112.7521_f64,
            950_000_i64,
            "2027-02-12",
            1_i32,
            3_i64,
        ),
        (
            "opp_12",
            "sme_kue_medan",
            "escrow_gig",
            "Optimasi Etalase Shopee & 25 Deskripsi Paket Oleh-Oleh",
            "Merapikan judul produk ramah pencarian, menulis deskripsi lengkap kemasan tahan kirim, dan banner kategori toko Shopee.",
            "25 deskripsi produk terstruktur + 3 banner etalase ukuran Shopee.",
            "Keuangan, Admin & Operasional",
            "remote",
            "Medan",
            3.5952_f64,
            98.6722_f64,
            325_000_i64,
            "2027-01-24",
            1_i32,
            1_i64,
        ),
        (
            "opp_13",
            "sme_craft_jogja",
            "full_time",
            "Admin Toko Online & Customer Service Ekspor Craft",
            "Mengelola chat pembeli Shopee/Tokopedia/WhatsApp, input resi pengiriman harian, dan pengarsipan invoice ekspor bulanan.",
            "KPI respons chat < 10 menit jam kerja dan laporan order harian.",
            "Keuangan, Admin & Operasional",
            "onsite",
            "Yogyakarta",
            -7.7956_f64,
            110.3695_f64,
            2_600_000_i64,
            "2027-02-20",
            1_i32,
            2_i64,
        ),
        (
            "opp_14",
            "sme_tani_organik",
            "escrow_gig",
            "Microsite Paket Langganan Sayur Mingguan & Form Order",
            "Membuat halaman katalog mingguan sederhana agar pelanggan perumahan Bandung bisa memilih paket sayur dan checkout via WhatsApp.",
            "Halaman web responsif terhubung ke daftar paket + panduan update harga.",
            "IT, Web & Digital",
            "remote",
            "Bandung",
            -6.8168_f64,
            107.619_f64,
            490_000_i64,
            "2027-01-31",
            1_i32,
            1_i64,
        ),
        (
            "opp_15",
            "sme_kopi_senja",
            "part_time",
            "Barista & Kru Pop-Up Booth Akhir Pekan (Part-Time)",
            "Membantu penyeduhan minuman signature, pencatatan transaksi kasir POS, dan menjaga kerapian booth di bazar akhir pekan Bandung.",
            "Kehadiran shift Jumat–Minggu (12 jam/minggu) + laporan stok harian.",
            "Hospitality, F&B & Event",
            "onsite",
            "Bandung",
            -6.9147_f64,
            107.6098_f64,
            850_000_i64,
            "2027-02-14",
            2_i32,
            2_i64,
        ),
        (
            "opp_16",
            "sme_berkah",
            "escrow_gig",
            "Rapikan Data Stok 200 SKU Sembako ke Excel Kasir",
            "Menginput daftar barang, kode SKU, harga modal, dan harga jual grosir dari nota fisik ke template spreadsheet siap impor POS.",
            "File Excel/CSV bersih terverifikasi untuk 200 SKU produk.",
            "Keuangan, Admin & Operasional",
            "hybrid",
            "Bandung",
            -6.9219_f64,
            107.6071_f64,
            275_000_i64,
            "2027-01-21",
            1_i32,
            1_i64,
        ),
        (
            "opp_17",
            "sme_dapur_mama",
            "escrow_gig",
            "Desain Daftar Menu Catering Ramadhan & Flyer WhatsApp",
            "Membuat 4 poster digital paket nasi box & prasmanan beserta template price list PDF yang mudah dibaca di layar HP.",
            "4 gambar PNG siap sebar WhatsApp + PDF katalog 4 halaman.",
            "Art, Desain & Kreatif",
            "remote",
            "Bandung",
            -6.9012_f64,
            107.6152_f64,
            300_000_i64,
            "2027-02-18",
            1_i32,
            1_i64,
        ),
    ];

    for (id, emp, otype, title, desc, scope, field, wmode, city, lat, lng, budget, dl, qt, d_ago) in
        shared_opps
    {
        let created_ts = days_ago(d_ago);
        let (escrow_minor_opt, escrow_paid_opt) = if otype == "escrow_gig" {
            (Some(budget), Some(created_ts))
        } else {
            (None, None)
        };
        sqlx::query(
            r#"
            INSERT INTO opportunities (
                id, employer_id, opportunity_type, title, description, deliverable_scope,
                career_field, work_mode, city, lat, lng, timezone, budget_minor, currency,
                deadline, quota_total, quota_filled, is_priority, status, publish_token_cost,
                escrow_funded_minor, escrow_paid_at, created_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11, 'UTC+7', $12, 'IDR',
                $13, $14, 0, false, 'open', 5,
                $15, $16, $17
            )
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(id)
        .bind(emp)
        .bind(otype)
        .bind(title)
        .bind(desc)
        .bind(scope)
        .bind(field)
        .bind(wmode)
        .bind(city)
        .bind(lat)
        .bind(lng)
        .bind(budget)
        .bind(dl)
        .bind(qt)
        .bind(escrow_minor_opt)
        .bind(escrow_paid_opt)
        .bind(created_ts)
        .execute(pool)
        .await?;
    }

    // 4. Public sample certificate for Nadia (TIMU-2026-B91M7Q)
    sqlx::query(
        r#"
        INSERT INTO verifiable_certificates (
            id, verification_code, contract_id, talent_id, talent_name,
            employer_id, business_name, project_title, skills_validated, audit_hash, issued_at
        ) VALUES (
            'cert_2', 'TIMU-2026-B91M7Q', 'ctr_sample_nadia', 'cand_nadia', 'Nadia Kusuma',
            'sme_harbor', 'Harbor Roast Supply', 'Desain Menu & Copywriting Promo',
            '["Desain Feed IG/Canva","Copywriting","Desain Kemasan & Menu"]'::jsonb,
            'seed_audit_b91m7q_verified', $1
        )
        ON CONFLICT (verification_code) DO NOTHING
        "#,
    )
    .bind(days_ago(9))
    .execute(pool)
    .await?;

    Ok(())
}

/// Seeds the 3 demo preset login accounts (`talenta@timu.demo`, `umkm@timu.demo`, `dual@timu.demo`)
/// and the default `demo_user_1` workspace. Strictly disabled in `production`.
pub async fn seed_demo_accounts(
    pool: &PgPool,
    cipher: &PiiCipher,
    starter_tokens: i32,
) -> Result<(), AppError> {
    let now = Utc::now();
    let days_ago = |d: i64| now - Duration::days(d);

    let demo_pw_hash = hash_password("timu123")?;
    let demo_accounts = [
        (
            "demo_talent_1",
            "talenta@timu.demo",
            "Aldi Pratama",
            "talent",
            true,
            false,
            "TM-DEMO-T1",
        ),
        (
            "demo_umkm_1",
            "umkm@timu.demo",
            "Sari Wulandari",
            "employer",
            false,
            true,
            "TM-DEMO-U1",
        ),
        (
            "demo_dual_1",
            "dual@timu.demo",
            "Raka Pratama",
            "talent",
            true,
            true,
            "TM-DEMO-D1",
        ),
    ];
    for (uid, email, full_name, active_mode, has_t, has_e, code) in demo_accounts {
        let email_hash = hash_email(email);
        let email_enc = cipher.encrypt(uid, email)?;
        sqlx::query(
            r#"
            INSERT INTO users (
                id, email_hash, email_enc, password_hash, auth_provider, email_verified,
                full_name, active_mode, has_talent_profile, has_employer_profile, created_at
            ) VALUES ($1, $2, $3, $4, 'local', true, $5, $6, $7, $8, $9)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(uid)
        .bind(email_hash)
        .bind(email_enc)
        .bind(&demo_pw_hash)
        .bind(full_name)
        .bind(active_mode)
        .bind(has_t)
        .bind(has_e)
        .bind(days_ago(14))
        .execute(pool)
        .await?;

        let phone_enc = cipher.encrypt(uid, "+6281210248899")?;
        sqlx::query(
            "INSERT INTO user_pii_vault (user_id, phone_private_enc) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
        )
        .bind(uid)
        .bind(phone_enc)
        .execute(pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO talent_profiles (
                user_id, candidate_code, category, education_detail, experience_summary,
                career_field, interests, top_skills, work_modes, bootcamp_history,
                portfolio_url, exp_points, tier_level, is_verified, completed_gigs_count, avatar_palette
            ) VALUES (
                $1, $2, 'Mahasiswa', 'Desain Komunikasi Visual, Bandung',
                'Mendesain menu kafe, katalog Instagram, dan kemasan produk untuk 2 UMKM lokal Bandung.',
                'Desain Grafis & Feed Medsos',
                '["UMKM Kuliner & F&B","Konten Harian Medsos"]'::jsonb,
                '["Desain Feed IG/Canva","Desain Kemasan & Menu"]'::jsonb,
                '["remote","onsite","hybrid"]'::jsonb,
                'Binar Academy Product Design Intensive (2025)',
                'https://portfolio.example.com/tm-1024',
                34, 0, true, 2, '#8AA624'
            ) ON CONFLICT (user_id) DO NOTHING
            "#,
        )
        .bind(uid)
        .bind(code)
        .execute(pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO employer_profiles (
                user_id, business_name, industry, city, token_balance, is_verified
            ) VALUES ($1, 'Kopi Senja', 'Hospitality, F&B & Event (UMKM)', 'Bandung', $2, true)
            ON CONFLICT (user_id) DO NOTHING
            "#,
        )
        .bind(uid)
        .bind(starter_tokens)
        .execute(pool)
        .await?;
    }

    ensure_demo_workspace(pool, cipher, "demo_user_1", starter_tokens).await?;
    Ok(())
}

/// Seeds both the showcase marketplace catalog and dev/demo login accounts. Idempotent.
pub async fn seed_static_entities(
    pool: &PgPool,
    cipher: &PiiCipher,
    starter_tokens: i32,
) -> Result<(), AppError> {
    seed_marketplace_catalog(pool, cipher).await?;
    seed_demo_accounts(pool, cipher, starter_tokens).await?;
    Ok(())
}

/// Ensures an isolated demo/user workspace exists in PostgreSQL.
/// If `user_id` is already present in `users`, returns immediately.
pub async fn ensure_demo_workspace(
    pool: &PgPool,
    cipher: &PiiCipher,
    user_id: &str,
    starter_tokens: i32,
) -> Result<(), AppError> {
    let existing_provider: Option<String> =
        sqlx::query_scalar("SELECT auth_provider FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(pool)
            .await?;

    if let Some(provider) = existing_provider {
        if provider != "demo" {
            return Err(AppError::forbidden(
                "Sesi demo tidak dapat mengakses akun terdaftar.",
            ));
        }
        return Ok(());
    }

    let now = Utc::now();
    let days_ago = |d: i64| now - Duration::days(d);
    let hours_ago = |h: i64| now - Duration::hours(h);
    let hours_from_now = |h: i64| now + Duration::hours(h);

    let is_primary_demo = user_id == "demo_user_1";
    let suffix = if is_primary_demo {
        String::new()
    } else {
        format!("_{}", short_tag(user_id, 6))
    };

    let candidate_code = if is_primary_demo {
        "TM-1024".to_string()
    } else {
        format!("TM-{}", short_tag(user_id, 4))
    };

    let email = "aldi.pratama@example.com";
    let email_hash = format!("demo:{}:{}", user_id, hash_email(email));
    let email_enc = cipher.encrypt(user_id, email)?;
    let phone_enc = cipher.encrypt(user_id, "+6281210248899")?;

    let mut tx = pool.begin().await?;

    sqlx::query(
        r#"
        INSERT INTO users (
            id, email_hash, email_enc, auth_provider, email_verified,
            full_name, active_mode, has_talent_profile, has_employer_profile,
            country_code, city, lat, lng, timezone, preferred_currency, preferred_locale,
            theme_preference, created_at
        ) VALUES (
            $1, $2, $3, 'demo', true,
            'Aldi Pratama', 'talent', true, false,
            'ID', 'Bandung', -6.9175, 107.6191, 'UTC+7', 'IDR', 'id',
            'light', $4
        ) ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(user_id)
    .bind(email_hash)
    .bind(email_enc)
    .bind(days_ago(14))
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO user_pii_vault (user_id, phone_private_enc) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
    )
    .bind(user_id)
    .bind(phone_enc)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO talent_profiles (
            user_id, candidate_code, category, education_detail, experience_summary,
            has_no_formal_experience, career_field, interests, top_skills, work_modes,
            bootcamp_history, portfolio_url, linkedin_url, exp_points, tier_level,
            first_quest_completed, profile_completion_exp_awarded, is_verified, is_premium,
            completed_gigs_count, avatar_palette, last_active_at
        ) VALUES (
            $1, $2, 'Mahasiswa', 'Desain Komunikasi Visual, Bandung',
            'Mendesain menu kafe, katalog Instagram, dan kemasan produk untuk 2 UMKM lokal Bandung.',
            false, 'Desain Grafis & Feed Medsos',
            '["UMKM Kuliner & F&B","Konten Harian Medsos","Proyek Jangka Pendek (1–7 Hari)"]'::jsonb,
            '["Desain Feed IG/Canva","Desain Kemasan & Menu"]'::jsonb,
            '["remote","onsite","hybrid"]'::jsonb,
            'Binar Academy Product Design Intensive (2025)',
            'https://portfolio.example.com/tm-1024',
            'https://linkedin.com/in/aldi-pratama-example',
            34, 0, false, false, true, false, 2, '#8AA624', $3
        ) ON CONFLICT (user_id) DO NOTHING
        "#,
    )
    .bind(user_id)
    .bind(&candidate_code)
    .bind(hours_ago(1))
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO employer_profiles (
            user_id, business_name, industry, city, country_code, timezone,
            token_balance, is_verified, is_premium
        ) VALUES (
            $1, 'Kopi Senja', 'Hospitality, F&B & Event (UMKM)', 'Bandung', 'ID', 'UTC+7',
            $2, true, false
        ) ON CONFLICT (user_id) DO NOTHING
        "#,
    )
    .bind(user_id)
    .bind(starter_tokens)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id, created_at)
        VALUES ($1, $2, $3, 'Bonus Token UMKM Baru', 'starter_grant', $4)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(format!("tl_starter{suffix}"))
    .bind(user_id)
    .bind(starter_tokens)
    .bind(days_ago(14))
    .execute(&mut *tx)
    .await?;

    let opp_1 = format!("opp_1{suffix}");
    let opp_review_1 = format!("opp_review_1{suffix}");
    let opp_team_1 = format!("opp_team_1{suffix}");

    sqlx::query(
        r#"
        INSERT INTO opportunities (
            id, employer_id, opportunity_type, title, description, deliverable_scope,
            career_field, work_mode, city, lat, lng, timezone, budget_minor, currency,
            deadline, quota_total, quota_filled, is_priority, status, publish_token_cost,
            escrow_funded_minor, escrow_payment_ref, escrow_paid_at, created_at
        ) VALUES
        ($1, $2, 'escrow_gig', 'Desain menu kafe',
         'Membuat desain daftar menu minuman & makanan siap cetak A4 serta versi digital untuk QR table tent Kopi Senja.',
         'File Canva/Figma editable, PDF siap cetak CMYK, dan versi PNG untuk WhatsApp & Instagram.',
         'Art, Desain & Kreatif', 'onsite', 'Bandung', -6.9103, 107.6191, 'UTC+7',
         250000, 'IDR', '2026-12-18', 1, 0, true, 'open', 5, 250000, 'escrow_pre_opp1', $3, $3),
        ($4, $2, 'escrow_gig', 'Desain Stiker Cup & Kemasan Kopi 250ml',
         'Desain stiker transparan untuk cup es kopi susu 250ml dan label botol literan Kopi Senja siap cetak.',
         '3 variasi stiker cup (PNG transparan + PDF siap cetak) dan 1 mockup foto botol.',
         'Art, Desain & Kreatif', 'remote', 'Bandung', -6.9103, 107.6191, 'UTC+7',
         300000, 'IDR', '2026-12-14', 1, 1, false, 'awaiting_approval', 5, 300000, 'escrow_pre_review1', $5, $5),
        ($6, $2, 'part_time', 'Tim Kru Pop-Up Booth & Dokumentasi Bazar',
         'Membantu penyajian minuman, kasir, dan dokumentasi Reels saat bazar akhir pekan Kopi Senja di Braga.',
         'Kehadiran 2 hari bazar (Sabtu-Minggu) + 3 video dokumentasi pendek.',
         'Hospitality, F&B & Event', 'onsite', 'Bandung', -6.9175, 107.609, 'UTC+7',
         450000, 'IDR', '2026-12-21', 3, 1, false, 'open', 10, 450000, 'escrow_pre_team1', $7, $7)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(&opp_1)
    .bind(user_id)
    .bind(days_ago(2))
    .bind(&opp_review_1)
    .bind(days_ago(4))
    .bind(&opp_team_1)
    .bind(days_ago(1))
    .execute(&mut *tx)
    .await?;

    // Applications on opp_1
    let apps = [
        (
            format!("{opp_1}_cand_nadia"),
            "cand_nadia",
            "Saya sudah sering mendesain menu kafe dan table tent QR. Bisa kirim draf pertama dalam 2 hari.",
            "https://portfolio.example.com/tm-4082",
            "applied",
            14_i64,
        ),
        (
            format!("{opp_1}_cand_bagas"),
            "cand_bagas",
            "Siap bantu layout menu sekaligus copywriting nama menu agar lebih menarik pembeli.",
            "https://portfolio.example.com/tm-5190",
            "applied",
            9_i64,
        ),
        (
            format!("{opp_1}_cand_claire"),
            "cand_claire",
            "Bisa buatkan versi menu PDF sekaligus halaman menu QR interaktif untuk pelanggan.",
            "https://portfolio.example.com/tm-6231",
            "shortlisted",
            5_i64,
        ),
    ];

    for (aid, tid, pitch, link, status, h_ago) in apps {
        sqlx::query(
            r#"
            INSERT INTO applications (id, opportunity_id, employer_id, talent_id, pitch, portfolio_link, status, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(aid)
        .bind(&opp_1)
        .bind(user_id)
        .bind(tid)
        .bind(pitch)
        .bind(link)
        .bind(status)
        .bind(hours_ago(h_ago))
        .execute(&mut *tx)
        .await?;
    }

    let ctr_review_1 = format!("ctr_review_1{suffix}");
    let ctr_active_1 = format!("ctr_active_1{suffix}");
    let ctr_completed_1 = format!("ctr_completed_1{suffix}");
    let submitted_at = hours_ago(6);

    sqlx::query(
        r#"
        INSERT INTO escrow_contracts (
            id, opportunity_id, employer_id, talent_id, title, scope_summary,
            gross_amount_minor, platform_fee_minor, net_talent_minor, currency,
            escrow_provider, escrow_status, provider_payment_intent_id,
            deliverable_url, deliverable_note, deliverable_submitted_at, review_deadline_at,
            revision_count, revision_notes, created_at, updated_at
        ) VALUES
        ($1, $2, $3, 'cand_nadia', 'Desain Stiker Cup & Kemasan Kopi 250ml',
         '3 variasi stiker cup transparan siap cetak CMYK + 1 mockup foto botol literan.',
         300000, 30000, 270000, 'IDR', 'sandbox_simulator', 'deliverable_submitted',
         'escrow_sbx_review_01',
         'https://portfolio.example.com/deliverables/stiker-cup-kopi-senja-v1',
         'Semua 3 variasi stiker cup (PDF cetak + PNG transparan) dan mockup botol sudah saya unggah.',
         $4, $5, 0, '[]'::jsonb, $6, $4),
        ($7, 'opp_ext_1', 'sme_kopi_senja', $3, 'Desain Menu Kafe & QR Table Tent',
         'Desain 4 halaman menu kafe siap cetak dan versi digital QR untuk pelanggan.',
         250000, 25000, 225000, 'IDR', 'sandbox_simulator', 'funded',
         'escrow_sbx_918a2f04', '', '', NULL, NULL, 0, '[]'::jsonb, $8, $9),
        ($10, 'opp_past_1', 'sme_berkah', $3, 'Katalog Produk & Laporan Visual',
         'Desain katalog produk bulanan dan template kartu promo WhatsApp untuk Toko Berkah.',
         388889, 38889, 350000, 'IDR', 'sandbox_simulator', 'released',
         'escrow_sbx_442c11ab',
         'https://portfolio.example.com/deliverables/berkah-katalog-v2',
         'File PDF siap cetak dan PNG katalog telah diunggah.',
         $11, $6, 0, '[]'::jsonb, $12, $13)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(&ctr_review_1)
    .bind(&opp_review_1)
    .bind(user_id)
    .bind(submitted_at)
    .bind(hours_from_now(66))
    .bind(days_ago(4))
    .bind(&ctr_active_1)
    .bind(days_ago(2))
    .bind(days_ago(1))
    .bind(&ctr_completed_1)
    .bind(days_ago(7))
    .bind(days_ago(10))
    .bind(days_ago(6))
    .execute(&mut *tx)
    .await?;

    let cert_code = if is_primary_demo {
        "TIMU-2026-A84K2P".to_string()
    } else {
        format!("TIMU-2026-{}", short_tag(user_id, 6))
    };

    sqlx::query(
        r#"
        INSERT INTO verifiable_certificates (
            id, verification_code, contract_id, talent_id, talent_name,
            employer_id, business_name, project_title, skills_validated, audit_hash, issued_at
        ) VALUES (
            $1, $2, $3, $4, 'Aldi Pratama',
            'sme_berkah', 'Toko Berkah', 'Katalog Produk & Laporan Visual',
            '["Desain Feed IG/Canva","Desain Kemasan & Menu","Copywriting"]'::jsonb,
            'seed_audit_a84k2p_verified', $5
        ) ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(format!("cert_1{suffix}"))
    .bind(&cert_code)
    .bind(&ctr_completed_1)
    .bind(user_id)
    .bind(days_ago(6))
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO skill_badges (id, talent_id, badge_name, career_field, earned_from_contract_id, awarded_at)
        VALUES ($1, $2, 'Verified Desain UMKM', 'Art, Desain & Kreatif', $3, $4)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(format!("badge_1{suffix}"))
    .bind(user_id)
    .bind(&ctr_completed_1)
    .bind(days_ago(6))
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO wallet_transactions (id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, created_at)
        VALUES
        ($1, $2, $3, 'escrow_release', 'Pencairan Escrow (90%) - Katalog Produk Toko Berkah', 350000, 'IDR', 'available', $4),
        ($5, $2, $3, 'platform_fee', 'Biaya Admin Platform (10%) - Toko Berkah', 38889, 'IDR', 'completed', $4)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(format!("wtx_1{suffix}"))
    .bind(user_id)
    .bind(&ctr_completed_1)
    .bind(days_ago(6))
    .bind(format!("wtx_2{suffix}"))
    .execute(&mut *tx)
    .await?;

    let conv_emp = format!("conv_emp_nadia{suffix}");
    let conv_t1 = format!("conv_talent_1{suffix}");
    let conv_t2 = format!("conv_talent_2{suffix}");
    let conv_t3 = format!("conv_talent_3{suffix}");

    sqlx::query(
        r#"
        INSERT INTO conversations (id, employer_id, talent_id, contract_id, last_message_preview, last_message_at, created_at)
        VALUES
        ($1, $2, 'cand_nadia', $3, 'Halo Kak, hasil desain stiker cup 250ml sudah saya unggah untuk diperiksa ya.', $4, $5),
        ($6, 'sme_kopi_senja', $2, $7, 'Halo! Kapan kamu bisa mulai mengerjakan desain menunya?', $8, $9),
        ($10, 'sme_berkah', $2, $11, 'Terima kasih, laporannya sudah kami terima dengan baik.', $12, $13),
        ($14, 'sme_dapur_mama', $2, NULL, 'Boleh kirim contoh karya sebelumnya?', $15, $15)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(&conv_emp)
    .bind(user_id)
    .bind(&ctr_review_1)
    .bind(submitted_at)
    .bind(days_ago(4))
    .bind(&conv_t1)
    .bind(&ctr_active_1)
    .bind(hours_ago(2))
    .bind(days_ago(2))
    .bind(&conv_t2)
    .bind(&ctr_completed_1)
    .bind(days_ago(1))
    .bind(days_ago(6))
    .bind(&conv_t3)
    .bind(days_ago(3))
    .execute(&mut *tx)
    .await?;

    let msgs = [
        (
            format!("msg_emp_1{suffix}"),
            conv_emp.clone(),
            user_id.to_string(),
            "Kopi Senja".to_string(),
            "Dana Rp300.000 sudah masuk ke Rekening Bersama Aman (Escrow) untuk Desain Stiker Cup & Kemasan Kopi 250ml.",
            days_ago(4),
        ),
        (
            format!("msg_emp_2{suffix}"),
            conv_emp,
            "cand_nadia".to_string(),
            "Nadia Kusuma".to_string(),
            "Halo Kak, hasil desain stiker cup 250ml sudah saya unggah untuk diperiksa ya.",
            submitted_at,
        ),
        (
            format!("msg_1{suffix}"),
            conv_t1.clone(),
            "sme_kopi_senja".to_string(),
            "Kedai Kopi Nusantara".to_string(),
            "Dana Rp250.000 sudah kami kunci di Escrow untuk proyek Desain Menu Kafe & QR Table Tent.",
            days_ago(1),
        ),
        (
            format!("msg_2{suffix}"),
            conv_t1,
            "sme_kopi_senja".to_string(),
            "Kedai Kopi Nusantara".to_string(),
            "Halo! Kapan kamu bisa mulai mengerjakan desain menunya?",
            hours_ago(2),
        ),
        (
            format!("msg_3{suffix}"),
            conv_t2,
            "sme_berkah".to_string(),
            "Toko Berkah".to_string(),
            "Terima kasih, laporannya sudah kami terima dengan baik.",
            days_ago(1),
        ),
        (
            format!("msg_4{suffix}"),
            conv_t3,
            "sme_dapur_mama".to_string(),
            "Dapur Mama".to_string(),
            "Boleh kirim contoh karya sebelumnya?",
            days_ago(3),
        ),
    ];

    for (mid, cid, sid, sname, body, ts) in msgs {
        sqlx::query(
            r#"
            INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(mid)
        .bind(cid)
        .bind(sid)
        .bind(sname)
        .bind(body)
        .bind(ts)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}
