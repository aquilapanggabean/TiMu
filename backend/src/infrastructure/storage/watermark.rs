use std::io::Cursor;

use image::imageops::FilterType;
use image::{DynamicImage, ImageFormat, ImageReader, Limits, Rgba, RgbaImage};

use crate::error::AppError;

const MAX_PREVIEW_DIM: u32 = 900;
const MAX_SOURCE_IMAGE_DIM: u32 = 8192;
const MAX_DECODE_ALLOC_BYTES: u64 = 64 * 1024 * 1024; // 64 MB decompression bomb cap

/// Minimal 5x7 uppercase bitmap glyphs for "TIMU PREVIEW " (no external font files required).
fn glyph_5x7(ch: char) -> [u8; 7] {
    match ch {
        'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        'I' => [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
        'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        'E' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11],
        _ => [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
    }
}

fn blend_pixel(img: &mut RgbaImage, x: i32, y: i32, color: Rgba<u8>, alpha: f32) {
    if x < 0 || y < 0 || x >= img.width() as i32 || y >= img.height() as i32 {
        return;
    }
    let dst = img.get_pixel_mut(x as u32, y as u32);
    let inv = 1.0 - alpha;
    dst[0] = (color[0] as f32 * alpha + dst[0] as f32 * inv).round() as u8;
    dst[1] = (color[1] as f32 * alpha + dst[1] as f32 * inv).round() as u8;
    dst[2] = (color[2] as f32 * alpha + dst[2] as f32 * inv).round() as u8;
    dst[3] = 255;
}

fn draw_stamp(img: &mut RgbaImage, start_x: i32, start_y: i32, text: &str, scale: i32) {
    let dark = Rgba([15, 23, 42, 255]);
    let light = Rgba([255, 255, 255, 255]);
    let mut cursor_x = start_x;
    for ch in text.chars() {
        let rows = glyph_5x7(ch);
        for (ry, row_bits) in rows.iter().enumerate() {
            for rx in 0..5 {
                if (row_bits >> (4 - rx)) & 1 == 1 {
                    let px = cursor_x + rx * scale;
                    let py = start_y + (ry as i32) * scale;
                    for dy in 0..scale {
                        for dx in 0..scale {
                            // Subtle dark drop shadow + translucent white foreground (visible on dark & light art)
                            blend_pixel(img, px + dx + 1, py + dy + 1, dark, 0.34);
                            blend_pixel(img, px + dx, py + dy, light, 0.42);
                        }
                    }
                }
            }
        }
        cursor_x += 6 * scale;
    }
}

pub fn is_watermarkable_image_key(s3_key: &str) -> bool {
    let lower = s3_key.trim().to_ascii_lowercase();
    lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".png")
        || lower.ends_with(".webp")
}

/// Downscales an image to <= 900px max dimension and burns a repeating diagonal
/// "TIMU PREVIEW" watermark + crosshatch grid directly into the image pixels.
pub fn generate_watermarked_preview(raw_bytes: &[u8]) -> Result<Vec<u8>, AppError> {
    let mut reader = ImageReader::new(Cursor::new(raw_bytes))
        .with_guessed_format()
        .map_err(|e| AppError::bad_request(format!("Format berkas gambar tidak dikenali: {e}")))?;

    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SOURCE_IMAGE_DIM);
    limits.max_image_height = Some(MAX_SOURCE_IMAGE_DIM);
    limits.max_alloc = Some(MAX_DECODE_ALLOC_BYTES);
    reader.limits(limits);

    let decoded = reader.decode().map_err(|e| {
        AppError::bad_request(format!(
            "Berkas gambar tidak valid atau melebihi batas dimensi (maks 8192px): {e}"
        ))
    })?;

    let resized: DynamicImage =
        if decoded.width() > MAX_PREVIEW_DIM || decoded.height() > MAX_PREVIEW_DIM {
            decoded.resize(MAX_PREVIEW_DIM, MAX_PREVIEW_DIM, FilterType::Triangle)
        } else {
            decoded
        };

    let mut rgba = resized.to_rgba8();
    let (w, h) = (rgba.width() as i32, rgba.height() as i32);

    // 1. Subtle diagonal anti-theft lines across the entire image
    let line_light = Rgba([255, 255, 255, 255]);
    let line_dark = Rgba([15, 23, 42, 255]);
    let step = 96;
    for y in 0..h {
        for x in 0..w {
            let diag1 = (x + y).rem_euclid(step);
            if diag1 == 0 {
                blend_pixel(&mut rgba, x, y, line_light, 0.16);
            } else if diag1 == 1 {
                blend_pixel(&mut rgba, x, y, line_dark, 0.14);
            }
        }
    }

    // 2. Repeating "TIMU PREVIEW" bitmap stamps tiled across the image
    let label = "TIMU PREVIEW";
    let scale = if w >= 600 { 2 } else { 1 };
    let tile_w = (label.len() as i32) * 6 * scale + 64;
    let tile_h = 7 * scale + 76;

    let mut row_idx = 0;
    let mut y = 24;
    while y < h {
        let offset = if row_idx % 2 == 1 { tile_w / 2 } else { 16 };
        let mut x = offset - tile_w;
        while x < w {
            draw_stamp(&mut rgba, x, y, label, scale);
            x += tile_w;
        }
        y += tile_h;
        row_idx += 1;
    }

    let rgb = DynamicImage::ImageRgba8(rgba).to_rgb8();
    let mut out = Cursor::new(Vec::new());
    DynamicImage::ImageRgb8(rgb)
        .write_to(&mut out, ImageFormat::Jpeg)
        .map_err(|e| AppError::internal(format!("Gagal membuat pratinjau ber-watermark: {e}")))?;

    Ok(out.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_watermarked_preview_downscales_and_encodes_jpeg() {
        let src = RgbaImage::from_pixel(1400, 1000, Rgba([240, 240, 240, 255]));
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(src)
            .write_to(&mut buf, ImageFormat::Png)
            .unwrap();

        let preview = generate_watermarked_preview(&buf.into_inner()).unwrap();
        assert!(!preview.is_empty());
        let decoded = image::load_from_memory(&preview).unwrap();
        assert!(decoded.width() <= MAX_PREVIEW_DIM);
        assert!(decoded.height() <= MAX_PREVIEW_DIM);
    }
}
