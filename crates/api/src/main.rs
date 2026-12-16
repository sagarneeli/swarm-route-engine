use std::io::{Read, Write};
use std::net::{Ipv6Addr, SocketAddr, TcpStream};
use std::time::Duration;

use api::{app, Config, ModelConfig};
use tokio::signal::unix::{signal, SignalKind};
use tracing_subscriber::EnvFilter;

type Failure = Box<dyn std::error::Error>;

fn setting(name: &str, default: &str) -> String {
    std::env::var(name).ok().filter(|v| !v.is_empty()).unwrap_or_else(|| default.to_owned())
}

fn main() -> Result<(), Failure> {
    let port: u16 = setting("PORT", "8080").parse()?;
    if std::env::args().nth(1).as_deref() == Some("healthcheck") {
        return healthcheck(port);
    }
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt().json().with_env_filter(filter).init();
    let key = setting("OPENROUTER_API_KEY", "");
    let model = (!key.is_empty()).then(|| ModelConfig {
        url: setting("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        key,
        models: setting("OPENROUTER_MODEL", "meta/muse-ember-1.1:free,google/gemma-4-31b-it:free")
            .split(',')
            .map(|m| m.trim().to_owned())
            .collect(),
    });
    let config = Config {
        graphs_dir: setting("GRAPHS_DIR", "data/graphs").into(),
        allowed_origins: setting("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")
            .split(',')
            .map(|o| o.trim().to_owned())
            .collect(),
        solve_workers: setting("SOLVE_WORKERS", "2").parse()?,
        solve_limit: Duration::from_secs(setting("SOLVE_LIMIT_SECONDS", "2").parse()?),
        visitor_header: setting("VISITOR_HEADER", "x-visitor-address").parse()?,
        model,
        daily_answers: setting("COPILOT_DAILY_LIMIT", "40").parse()?,
    };
    serve(port, config)
}

#[tokio::main]
async fn serve(port: u16, config: Config) -> Result<(), Failure> {
    let app = app(config)?;
    let address = SocketAddr::from((Ipv6Addr::UNSPECIFIED, port));
    let listener = tokio::net::TcpListener::bind(address).await?;
    tracing::info!(port, "ready");
    let mut terminate = signal(SignalKind::terminate())?;
    let stop = async move {
        tokio::select! {
            _ = terminate.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    };
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(stop)
        .await?;
    Ok(())
}

/// The container has no shell or curl, so the server checks itself.
fn healthcheck(port: u16) -> Result<(), Failure> {
    let mut stream = TcpStream::connect(("localhost", port))?;
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.write_all(b"GET /healthz HTTP/1.0\r\nHost: localhost\r\n\r\n")?;
    let mut reply = String::new();
    stream.read_to_string(&mut reply)?;
    if reply.split_whitespace().nth(1) == Some("200") {
        Ok(())
    } else {
        Err("unhealthy".into())
    }
}
