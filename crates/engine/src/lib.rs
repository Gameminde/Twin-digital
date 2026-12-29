//! `lem-engine` — Pont physique headless HTTP JSON + WebSocket pour le Jumeau Numérique.

#![forbid(unsafe_code)]

mod atelier;
pub mod datasets;
pub mod dto;
pub mod ingest;
pub mod netcdf;
pub mod origin;
pub mod routes;
pub mod routes_v3;
pub mod server;
mod site_context;
mod spatial_studies;
mod terrain;
pub mod ws;
