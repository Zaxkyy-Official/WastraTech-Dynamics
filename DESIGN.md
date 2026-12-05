# DESIGN.md: Azrya Batik ERP (WastraTech Dynamics)

## Design Read
- **Reading this as:** Operational UMKM financial, HPP, OCR, and stock forecasting platform for Azrya Batik (Probolinggo), built in an Indonesian craft-tech visual language with Deep Forest Emerald brand anchors, warm Sogan Amber alerts, crisp Slate/White operational tables, and full Light/Dark theme support.
- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 1`

## Core Palette (Verified WCAG AA via `contrast-check.py`)
- **Deep Forest Emerald (`#042F2E`) & Deep Emerald (`#064E3B`)**: Brand sidebar, mobile header, login brand panel, and HPP calculator summary panel so `/logo.png` (white AZRYA BATIK emblem) renders at `14.47:1` contrast.
- **Emerald Brand (`#047857` light / `#5FBC97` dark)**: Primary CTAs and active navigation state (`5.48:1` white on `#047857`; `7.43:1` `#002115` on `#5FBC97`).
- **Sogan Gold Accent (`#D97706` border/slider, `#B45309` text on white `5.02:1`, `#4D2600` on `#FEF3C7` `11.84:1`)**: Low-stock alerts and OCR `Perlu Verifikasi` states.
- **Surfaces**: Crisp `#FFFFFF` cards on `#F8FAFC` canvas with `1px` `#E2E8F0` borders in Light mode; `#1E293B` cards on `#0F172A` canvas with `#334155` borders in Dark mode (`13.98:1` text contrast).

## Typography & Layout Decisions (R-31 One-Line Reasons)
- **Mulish (Headings & KPI Figures)**: Geometric clarity keeps Rupiah totals and HPP outputs scannable alongside `tabular-nums`.
- **Instrument Sans (Forms, Tables, Bahasa Indonesia Copy)**: High legibility at `12px–14px` on compact mobile POS and OCR verification views.
- **Spline Sans Mono (Error Codes, API Paths, Formulas)**: Distinguishes `VALIDATION_ERROR`, `OCR_LOW_CONFIDENCE`, and HPP formulas from prose.
- **Layout Rhythm**: Persistent `256px` Deep Forest sidebar on desktop (`lg:`), labeled `Menu` drawer + bottom 4-item quick nav on mobile (`< lg:`), and asymmetric split workspaces on POS, OCR, and HPP Calculator rather than uniform card grids.
- **Motion (`MOTION 1`)**: `120ms` state-change transitions and `prefers-reduced-motion` support, with zero decorative loops or floating pulses.
