//! Link cards (v0.1.22): fetch a web page's head for its title and preview picture,
//! fetch that picture, and open links in her browser. Only http and https addresses
//! are allowed, and every download has a time limit and a size limit.

use serde::Serialize;
use std::sync::OnceLock;
use std::time::Duration;

/// Enough of any page to hold its <head> (titles and preview tags live there).
const PAGE_LIMIT: usize = 1_500_000;
/// Preview pictures are scaled down when stored; anything bigger is not a preview.
const PICTURE_LIMIT: usize = 10 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchedPage {
    url: String,
    content_type: String,
    text: String,
}

/// A web address Whitey may fetch or open: http or https with a host name.
pub fn web_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|_| "not a web address".to_string())?;
    match url.scheme() {
        "http" | "https" if url.host_str().is_some_and(|h| !h.is_empty()) => Ok(url),
        _ => Err("only http and https links can be opened".into()),
    }
}

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            // The same crypto as the updater (ring; reqwest needs one installed), harmless
            // when it already is. Deprecated only for lacking post-quantum key exchange.
            #[allow(deprecated)]
            let _ = rustls::crypto::ring::default_provider().install_default();
            let builder = reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(8))
                .timeout(Duration::from_secs(20))
                .redirect(reqwest::redirect::Policy::limited(8))
                .user_agent(concat!(
                    "Mozilla/5.0 (compatible; Whitey/",
                    env!("CARGO_PKG_VERSION"),
                    "; link preview)"
                ));
            #[cfg(mobile)]
            let builder = {
                let roots = rustls::RootCertStore {
                    roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
                };
                let config = rustls::ClientConfig::builder()
                    .with_root_certificates(roots)
                    .with_no_client_auth();
                builder.tls_backend_preconfigured(config)
            };
            builder.build().map_err(|e| format!("{e}"))
        })
        .as_ref()
        .map_err(|e| e.clone())
}

/// Download at most `limit` bytes of a response body.
async fn read_limited(mut resp: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("{e}"))? {
        let room = limit.saturating_sub(out.len());
        out.extend_from_slice(&chunk[..chunk.len().min(room)]);
        if out.len() >= limit {
            break;
        }
    }
    Ok(out)
}

async fn get(url: &str, accept: &str) -> Result<reqwest::Response, String> {
    let url = web_url(url)?;
    let resp = client()?
        .get(url)
        .header(reqwest::header::ACCEPT, accept)
        .header(reqwest::header::ACCEPT_LANGUAGE, "en, *;q=0.5")
        .send()
        .await
        .map_err(|e| format!("{e}"))?;
    if !resp.status().is_success() {
        return Err(format!("the site answered {}", resp.status()));
    }
    Ok(resp)
}

/// The start of a web page (or an oEmbed answer), for a link card's title and picture.
#[tauri::command]
pub async fn fetch_page(url: String) -> Result<FetchedPage, String> {
    let resp = get(
        &url,
        "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
    )
    .await?;
    let final_url = resp.url().to_string();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let bytes = read_limited(resp, PAGE_LIMIT).await?;
    Ok(FetchedPage {
        url: final_url,
        content_type,
        text: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

/// A link card's preview picture, as raw bytes.
#[tauri::command]
pub async fn fetch_picture(url: String) -> Result<tauri::ipc::Response, String> {
    let resp = get(
        &url,
        "image/avif,image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8",
    )
    .await?;
    if let Some(len) = resp.content_length() {
        if len as usize > PICTURE_LIMIT {
            return Err("the preview picture is too big".into());
        }
    }
    let bytes = read_limited(resp, PICTURE_LIMIT + 1).await?;
    if bytes.len() > PICTURE_LIMIT {
        return Err("the preview picture is too big".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

/// Open a link in her browser (or the app Android picks for it).
#[tauri::command]
pub fn open_url(_app: tauri::AppHandle, url: String) -> Result<(), String> {
    let url = web_url(&url)?;
    #[cfg(target_os = "android")]
    {
        crate::board_files::android::open_web_link(&_app, url.as_str())
    }
    #[cfg(not(target_os = "android"))]
    {
        open::that_detached(url.as_str()).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn web_urls_only() {
        assert!(web_url("https://www.youtube.com/watch?v=abc").is_ok());
        assert!(web_url("  http://example.com/a b ").is_ok());
        assert!(web_url("file:///C:/Windows/win.ini").is_err());
        assert!(web_url("javascript:alert(1)").is_err());
        assert!(web_url("mailto:a@b.c").is_err());
        assert!(web_url("C:\\Users\\me\\board.whitey").is_err());
        assert!(web_url("not a link").is_err());
    }
}

#[cfg(test)]
mod live {
    /// Needs the internet: `cargo test -- --ignored live_fetch`.
    #[test]
    #[ignore]
    fn live_fetch() {
        let page =
            tauri::async_runtime::block_on(super::fetch_page("https://registry.npmjs.org/".into()))
                .unwrap();
        assert!(page.url.starts_with("https://registry.npmjs.org"));
    }
}
