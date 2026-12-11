use std::fs;
use std::io::{self, Write};
use std::net::SocketAddr;
use std::path::Path;
use std::sync::Arc;

use axum::extract::{ConnectInfo, Request, State};
use axum::http::header::{
    ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS, ACCESS_CONTROL_ALLOW_ORIGIN,
    AUTHORIZATION, CONTENT_LENGTH, HOST, ORIGIN, VARY,
};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, uri::Authority};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use subtle::ConstantTimeEq;
use tempfile::NamedTempFile;

use super::{AppResult, KEY_LENGTH};

const FORWARDING_HEADERS: &[&str] = &[
    "cf-connecting-ip",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-real-ip",
    "true-client-ip",
    "via",
    "forwarded",
];

const BRIDGE_ALLOWED_ORIGINS: &[&str] = &["https://aistudio.google.com"];

// Intentionally no Debug/Display: neither the key nor the private URL is logged.
pub(super) struct SecretKey(pub(super) [u8; KEY_LENGTH]);

impl SecretKey {
    pub(super) fn as_str(&self) -> &str {
        std::str::from_utf8(&self.0).expect("canonical base64 key")
    }

    fn parse(text: &str) -> AppResult<Self> {
        let text = text.trim_end_matches(['\r', '\n']);
        let invalid = || {
            io::Error::other(
                "key file must contain a canonical 43-character URL-safe base64 256-bit key",
            )
        };
        if text.len() != KEY_LENGTH {
            return Err(invalid().into());
        }
        let bytes = URL_SAFE_NO_PAD.decode(text).map_err(|_| invalid())?;
        if bytes.len() != 32 || URL_SAFE_NO_PAD.encode(&bytes) != text {
            return Err(invalid().into());
        }
        Ok(Self(text.as_bytes().try_into().map_err(|_| invalid())?))
    }

    fn generate() -> Self {
        // rand's thread-local generator is a CSPRNG seeded from the OS.
        let mut random = [0u8; 32];
        rand::fill(&mut random);
        let encoded = URL_SAFE_NO_PAD.encode(random);
        Self(
            encoded
                .as_bytes()
                .try_into()
                .expect("32 bytes encode to 43 characters"),
        )
    }

    pub(super) fn matches(&self, candidate: &str) -> bool {
        // Always compare 43 bytes, with no early exit on a mismatching prefix.
        let mut received = [0u8; KEY_LENGTH];
        for (index, byte) in received.iter_mut().enumerate() {
            *byte = candidate.as_bytes().get(index).copied().unwrap_or(0);
        }
        let equal = received.ct_eq(&self.0);
        let same_length = (candidate.len() as u64).ct_eq(&(KEY_LENGTH as u64));
        bool::from(equal & same_length)
    }
}

pub(super) fn load_key(path: &Path, rotate: bool) -> AppResult<SecretKey> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => {
            if !metadata.file_type().is_file() {
                return Err(io::Error::other(
                    "key file must be a regular file, not a symlink or directory",
                )
                .into());
            }
            if !rotate {
                return SecretKey::parse(&fs::read_to_string(path)?);
            }
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    let key = SecretKey::generate();
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    fs::create_dir_all(parent)?;
    let mut temporary = NamedTempFile::new_in(parent)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        temporary
            .as_file()
            .set_permissions(fs::Permissions::from_mode(0o600))?;
    }
    temporary.write_all(&key.0)?;
    temporary.write_all(b"\n")?;
    temporary.as_file().sync_all()?;
    if rotate {
        temporary.persist(path).map_err(|error| error.error)?;
    } else if let Err(error) = temporary.persist_noclobber(path) {
        if error.error.kind() == io::ErrorKind::AlreadyExists {
            // A concurrently starting instance won creation. Reuse its key.
            return load_key(path, false);
        }
        return Err(error.error.into());
    }
    Ok(key)
}

#[derive(Clone)]
pub(super) struct McpAuthState {
    pub(super) key: Arc<SecretKey>,
    pub(super) max_body_bytes: usize,
    pub(super) allow_lan: bool,
}

async fn enforce_body_limit(
    max_body_bytes: usize,
    request: Request,
) -> Result<Request, StatusCode> {
    if matches!(
        *request.method(),
        Method::POST | Method::PUT | Method::PATCH
    ) {
        if let Some(content_length) = request
            .headers()
            .get(CONTENT_LENGTH)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.trim().parse::<usize>().ok())
            && content_length > max_body_bytes
        {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        let (parts, body) = request.into_parts();
        let bytes = axum::body::to_bytes(body, max_body_bytes)
            .await
            .map_err(|_| StatusCode::PAYLOAD_TOO_LARGE)?;
        return Ok(Request::from_parts(parts, axum::body::Body::from(bytes)));
    }
    Ok(request)
}

async fn authenticate_mcp_with_limit(
    key: &SecretKey,
    max_body_bytes: usize,
    request: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let candidate = request.uri().path().strip_prefix("/mcp/").unwrap_or("");
    if !key.matches(candidate) {
        return Err(StatusCode::NOT_FOUND);
    }
    if let Some(version) = request.headers().get("mcp-protocol-version")
        && !matches!(version.to_str(), Ok("2025-11-25" | "2025-03-26"))
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    let request = enforce_body_limit(max_body_bytes, request).await?;
    Ok(next.run(request).await)
}

pub(super) async fn authenticate_mcp(
    State(auth): State<McpAuthState>,
    request: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    if !is_loopback_peer(request.extensions().get::<ConnectInfo<SocketAddr>>()) {
        return Err(StatusCode::FORBIDDEN);
    }
    authenticate_mcp_with_limit(&auth.key, auth.max_body_bytes, request, next).await
}

pub(super) fn is_loopback_peer(peer: Option<&ConnectInfo<SocketAddr>>) -> bool {
    peer.is_some_and(|ConnectInfo(peer)| peer.ip().is_loopback())
}

pub(super) fn is_private_lan_ip(ip: std::net::IpAddr) -> bool {
    match ip.to_canonical() {
        // Strictly RFC1918 private LAN ranges (10/8, 172.16/12, 192.168/16).
        // Excludes link-local/cloud metadata (169.254/16) and public routable IPs.
        std::net::IpAddr::V4(v4) => v4.is_private(),
        // Strictly RFC4193 IPv6 Unique Local Addresses (fc00::/7).
        std::net::IpAddr::V6(v6) => (v6.segments()[0] & 0xfe00) == 0xfc00,
    }
}

fn is_single_label_mdns(host: &str) -> bool {
    let Some(label) = host.strip_suffix(".local") else {
        return false;
    };
    !label.is_empty()
        && label.len() <= 63
        && !label.starts_with('-')
        && !label.ends_with('-')
        && label
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

fn has_loopback_host(headers: &HeaderMap) -> bool {
    headers
        .get(HOST)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<Authority>().ok())
        .is_some_and(|authority| matches!(authority.host(), "127.0.0.1" | "localhost"))
}

fn has_allowed_bridge_host(headers: &HeaderMap, allow_lan: bool) -> bool {
    let Some(authority) = headers
        .get(HOST)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<Authority>().ok())
    else {
        return false;
    };
    let host = authority.host();
    if matches!(host, "127.0.0.1" | "localhost") {
        return true;
    }
    if !allow_lan {
        return false;
    }
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare.parse::<std::net::IpAddr>() {
        return ip.is_loopback() || is_private_lan_ip(ip);
    }
    is_single_label_mdns(&host.to_ascii_lowercase())
}

pub(super) fn local_headers(headers: &HeaderMap) -> bool {
    // Presence is enough to reject, even when a header's value is empty.
    if FORWARDING_HEADERS
        .iter()
        .any(|name| headers.contains_key(*name))
        || headers.contains_key(ORIGIN)
    {
        return false;
    }
    // Also reject a public tunnel Host unless its proxy rewrites it locally.
    has_loopback_host(headers)
}

fn bridge_forbidden(reason: &'static str) -> Response {
    (
        StatusCode::FORBIDDEN,
        axum::Json(serde_json::json!({
            "ok": false,
            "error": "forbidden",
            "reason": reason,
        })),
    )
        .into_response()
}

pub(super) async fn local_only(request: Request, next: Next) -> Result<Response, StatusCode> {
    let peer_is_local = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .is_some_and(|ConnectInfo(peer)| peer.ip().is_loopback());
    if !peer_is_local || !local_headers(request.headers()) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(next.run(request).await)
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum BridgeHeaderError {
    ForwardingHeader,
    HostNotAllowed,
    InvalidOrigin,
    OriginNotAllowed,
}

pub(super) fn bridge_headers_allowed(
    headers: &HeaderMap,
    allow_lan: bool,
) -> Result<Option<&'static str>, BridgeHeaderError> {
    if FORWARDING_HEADERS
        .iter()
        .any(|name| headers.contains_key(*name))
    {
        return Err(BridgeHeaderError::ForwardingHeader);
    }
    if !has_allowed_bridge_host(headers, allow_lan) {
        return Err(BridgeHeaderError::HostNotAllowed);
    }
    match headers.get(ORIGIN) {
        None => Ok(None),
        Some(value) => {
            let origin = value
                .to_str()
                .map_err(|_| BridgeHeaderError::InvalidOrigin)?;
            let allowed = BRIDGE_ALLOWED_ORIGINS
                .iter()
                .copied()
                .find(|allowed| *allowed == origin);
            match allowed {
                Some(origin) => Ok(Some(origin)),
                None if allow_lan && origin == "null" => Ok(Some("null")),
                None => Err(BridgeHeaderError::OriginNotAllowed),
            }
        }
    }
}

fn extract_bearer_token(headers: &HeaderMap) -> Option<&str> {
    let value = headers.get(AUTHORIZATION)?.to_str().ok()?;
    let token = value.strip_prefix("Bearer ")?.trim();
    if token.is_empty() { None } else { Some(token) }
}

pub(super) async fn authenticate_bridge(
    State(auth): State<McpAuthState>,
    request: Request,
    next: Next,
) -> Result<Response, Response> {
    let peer_allowed = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .is_some_and(|ConnectInfo(peer)| {
            peer.ip().is_loopback() || (auth.allow_lan && is_private_lan_ip(peer.ip()))
        });
    if !peer_allowed {
        return Err(bridge_forbidden("peer_not_allowed"));
    }
    let allowed_origin =
        bridge_headers_allowed(request.headers(), auth.allow_lan).map_err(|error| {
            let reason = match error {
                BridgeHeaderError::ForwardingHeader => "forwarding_header_not_allowed",
                BridgeHeaderError::HostNotAllowed => "host_not_allowed",
                BridgeHeaderError::InvalidOrigin => "invalid_origin",
                BridgeHeaderError::OriginNotAllowed => "origin_not_allowed",
            };
            bridge_forbidden(reason)
        })?;
    if *request.method() == Method::OPTIONS {
        let Some(origin) = allowed_origin else {
            return Err(bridge_forbidden("preflight_origin_required"));
        };
        let wants_pna = request
            .headers()
            .get("access-control-request-private-network")
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.eq_ignore_ascii_case("true"));
        let mut response = Response::new(axum::body::Body::empty());
        *response.status_mut() = StatusCode::NO_CONTENT;
        let headers = response.headers_mut();
        headers.insert(
            ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_static(origin),
        );
        headers.insert(
            ACCESS_CONTROL_ALLOW_METHODS,
            HeaderValue::from_static("GET, POST, OPTIONS"),
        );
        headers.insert(
            ACCESS_CONTROL_ALLOW_HEADERS,
            HeaderValue::from_static("Authorization, Content-Type"),
        );
        if wants_pna {
            headers.insert(
                HeaderName::from_static("access-control-allow-private-network"),
                HeaderValue::from_static("true"),
            );
        }
        headers.insert(VARY, HeaderValue::from_static("Origin"));
        return Ok(response);
    }
    let authorized =
        extract_bearer_token(request.headers()).is_some_and(|token| auth.key.matches(token));
    if !authorized {
        return Err(StatusCode::UNAUTHORIZED.into_response());
    }
    let request = enforce_body_limit(auth.max_body_bytes, request)
        .await
        .map_err(IntoResponse::into_response)?;
    let mut response = next.run(request).await;
    if let Some(origin) = allowed_origin {
        let headers = response.headers_mut();
        headers.insert(
            ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_static(origin),
        );
        headers.insert(VARY, HeaderValue::from_static("Origin"));
    }
    Ok(response)
}
