//! Point d'entrée CLI de `lem-engine` (`127.0.0.1:48733` par défaut).

#![forbid(unsafe_code)]

use std::path::PathBuf;

use clap::Parser;
use lem_engine::server::{EngineConfig, serve};
use tokio::net::TcpListener;

#[derive(Debug, Parser)]
#[command(name = "lem-engine", version, about = "Service physique headless LEM")]
struct Cli {
    /// Adresse d'écoute TCP.
    #[arg(long, env = "LEM_ENGINE_HOST", default_value = "127.0.0.1")]
    host: String,

    /// Port d'écoute TCP.
    #[arg(long, env = "LEM_ENGINE_PORT", default_value_t = 48733)]
    port: u16,

    /// Répertoire des données de houle (`extremes_results.json`, `tmp/*.nc`).
    #[arg(long, env = "LEM_DATA_DIR", default_value = "data/houle")]
    data_dir: PathBuf,

    /// Origines CORS/WebSocket supplémentaires autorisées (séparées par des virgules).
    #[arg(long, env = "LEM_ALLOWED_ORIGINS", value_delimiter = ',')]
    allowed_origins: Vec<String>,
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let cli = Cli::parse();
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;

    rt.block_on(async move {
        let addr = format!("{}:{}", cli.host, cli.port);
        let listener = TcpListener::bind(&addr).await?;
        let addr = listener.local_addr()?;
        eprintln!(
            "[lem-engine v{}] écoute sur http://{addr} (data_dir={})",
            env!("CARGO_PKG_VERSION"),
            cli.data_dir.display()
        );
        serve(
            listener,
            EngineConfig {
                data_dir: cli.data_dir,
                allowed_origins: cli.allowed_origins,
            },
        )
        .await?;
        Ok(())
    })
}
