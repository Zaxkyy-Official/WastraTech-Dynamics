---
name: "Azrya Batik — WastraCraft Ops"
description: "Minimalist craft-tech design system for Azrya Batik financial management, dynamic HPP analysis, OCR receipt scanning, and stock forecasting."
---

## Overview

Azrya Batik blends traditional Indonesian batik craftsmanship with modern operational precision. Built for UMKM owners and workshop cashiers on both desktop browsers and mobile devices in the studio, the interface pairs deep forest emerald brand surfaces with crisp white and soft slate canvases, warm sogan-amber craft accents, and tabular numeric discipline. Every screen prioritizes scannability, zero visual noise, and transparent Indonesian financial and AI status indicators.

## Colors

The palette anchors brand navigation and the white **AZRYA BATIK** emblem on rich **Deep Forest Emerald** (`#042F2E`) and **Deep Emerald** (`#064E3B`) surfaces. Interactive actions use **Emerald Brand** (`#047857`), while **Sogan Gold** (`#D97706`) highlights craft accents, low-stock alerts, and OCR verification states. Content sits on crisp **White** (`#FFFFFF`) and **Soft Slate** (`#F8FAFC`) surfaces with **Dark Slate** (`#0F172A`) typography and `1px` hairline borders (`#E2E8F0`).

```yaml
colors:
  deep-forest: "#042F2E"
  on-deep-forest: "#FFFFFF"
  deep-emerald: "#064E3B"
  on-deep-emerald: "#FFFFFF"
  sogan-gold: "#D97706"
  on-sogan-gold: "#2F1500"
  warning-container: "#FEF3C7"
  on-warning-container: "#4D2600"
  success: "#16A34A"
  on-success: "#002109"
  success-container: "#DCFCE7"
  on-success-container: "#003914"
  light:
    primary: "#047857"
    on-primary: "#FFFFFF"
    primary-container: "#E8F4EB"
    on-primary-container: "#002115"
    secondary: "#0F766E"
    on-secondary: "#FFFFFF"
    surface: "#F8FAFC"
    surface-container: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#CBD5E1"
    outline-variant: "#E2E8F0"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#690005"
  dark:
    primary: "#5FBC97"
    on-primary: "#002115"
    primary-container: "#00513A"
    on-primary-container: "#BDFFDF"
    secondary: "#7BD8B1"
    on-secondary: "#003827"
    surface: "#0F172A"
    surface-container: "#1E293B"
    surface-container-low: "#131B2E"
    on-surface: "#F8FAFC"
    on-surface-variant: "#CBD5E1"
    outline: "#475569"
    outline-variant: "#334155"
    error: "#FF897D"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
```

## Typography

**Mulish** provides clean geometric authority for page titles, KPI figures, and section headings. **Instrument Sans** handles operational forms, tables, and Indonesian narrative copy with high legibility at small mobile sizes. **Spline Sans Mono** renders API endpoints, error codes, and recipe formulas. All currency (`Rp`), percentage, weight, and meter values use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Mulish"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a persistent left sidebar (`256px`) on desktop (`lg:` and above) paired with a collapsible mobile top bar and bottom/drawer navigation on viewports below `lg:`. Main content is organized in a responsive **Bento grid** (`12` columns on desktop, `1–2` columns on mobile) with `16px` (`gutter-md`) and `24px` (`gutter-lg`) gutters on a `4px` base grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Azrya Batik uses **Low-contrast outlines** (`1px solid` hairline `#E2E8F0` / `border-light-outline-variant`) over flat, high-clarity surfaces (`#FFFFFF` cards on `#F8FAFC` canvas) rather than heavy drop shadows. Depth is communicated through surface contrast, crisp `1px` borders, and the dark emerald navigation rail.

## Shapes

Cards and containers use clean, subtle rounded corners (`12px` for Bento cards and logo frames, `8px` for buttons, inputs, and inner thumbnails, and `9999px` for status pills). Inner nested elements step down in radius (`outer - padding`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are crisp and immediate, honoring `prefers-reduced-motion`. Hover and active state transitions complete in `120ms`, while drawers and modals enter smoothly over `220ms`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is written in clear, direct **Bahasa Indonesia** suited for Indonesian UMKM batik owners and workshop cashiers—warm, practical, and free of technical jargon. Action buttons use specific verb-object phrases (*Simpan Transaksi*, *Verifikasi Nota*, *Hitung Ulang HPP*). Currency is formatted as `Rp 1.250.000`, weights in `kg` or `gram`, fabric in `meter`, and data provenance is always explicit (`ASLI` vs. `SINTETIS`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html`: `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html`: `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html`: `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html`: `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html`: `table-standard`, `table-interactive`, `table-selectable`
