use axum::body::Body;
use axum::extract::State;
use axum::http::{HeaderValue, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use rust_embed::Embed;

use crate::state::AppState;

#[derive(Embed)]
#[folder = "../../web/dist"]
struct FrontendAssets;

pub async fn serve_spa(State(state): State<AppState>, uri: Uri) -> impl IntoResponse {
    let raw_path = uri.path();
    let prefix = state.panel_path.trim_end_matches('/');

    if !prefix.is_empty()
        && prefix != "/"
        && raw_path != prefix
        && !raw_path.starts_with(&format!("{prefix}/"))
    {
        return (StatusCode::NOT_FOUND, "404 Not Found").into_response();
    }

    let stripped = if !prefix.is_empty() && prefix != "/" {
        raw_path
            .strip_prefix(prefix)
            .unwrap_or(raw_path)
            .trim_start_matches('/')
    } else {
        raw_path.trim_start_matches('/')
    };

    let candidate = if stripped.is_empty() {
        "index.html"
    } else {
        stripped
    };

    if let Some(file) = FrontendAssets::get(candidate) {
        return asset_response(candidate, file.data.into_owned());
    }

    if candidate.starts_with("assets/") {
        return (StatusCode::NOT_FOUND, "Asset not found").into_response();
    }

    if let Some(index) = FrontendAssets::get("index.html") {
        return asset_response("index.html", index.data.into_owned());
    }

    (
        StatusCode::SERVICE_UNAVAILABLE,
        "Didvan frontend bundle not built; run `pnpm --dir web build`",
    )
        .into_response()
}

fn asset_response(path: &str, bytes: Vec<u8>) -> Response {
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    let cache = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-store, no-cache, must-revalidate"
    };

    let mut resp = Response::new(Body::from(bytes));
    if let Ok(ct) = HeaderValue::from_str(mime.as_ref()) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Ok(cc) = HeaderValue::from_str(cache) {
        resp.headers_mut().insert(header::CACHE_CONTROL, cc);
    }
    resp
}
