use super::*;
use axum::extract::ConnectInfo;
use axum::http::{
    HeaderMap,
    header::{HOST, ORIGIN},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use std::fs;
use std::net::SocketAddr;
use std::path::PathBuf;
use tempfile::tempdir;

#[tokio::test]
async fn explicit_empty_root_reaches_exit_one_validation() {
    let cli = Cli::try_parse_from(["gemlatch", "--root", ""]).unwrap();
    assert!(cli.root.as_ref().unwrap().as_os_str().is_empty());
    assert!(run(cli).await.is_err());
}

#[test]
fn key_is_256_bit_canonical_persistent_and_rotatable() {
    let directory = tempdir().unwrap();
    let path = directory.path().join("secret.key");
    let first = load_key(&path, false).unwrap();
    let saved = fs::read_to_string(&path).unwrap();
    assert_eq!(saved.trim().len(), 43);
    assert_eq!(URL_SAFE_NO_PAD.decode(saved.trim()).unwrap().len(), 32);
    assert!(load_key(&path, false).unwrap().matches(saved.trim()));
    assert!(!first.matches("wrong-key"));
    assert!(!first.matches(&format!("{}extra", saved.trim())));
    for index in 0..KEY_LENGTH {
        let mut different = first.0;
        different[index] = if different[index] == b'A' { b'B' } else { b'A' };
        assert!(!first.matches(std::str::from_utf8(&different).unwrap()));
    }
    let rotated = load_key(&path, true).unwrap();
    assert!(!rotated.matches(saved.trim()));
    assert!(
        load_key(&path, false)
            .unwrap()
            .matches(fs::read_to_string(&path).unwrap().trim())
    );
}

#[test]
fn invalid_keys_fail_closed_without_overwriting() {
    let directory = tempdir().unwrap();
    let path = directory.path().join("secret.key");
    for bad in [
        "",
        "password",
        &"!".repeat(43),
        &"A".repeat(44),
        &format!("{}B", "A".repeat(42)),
    ] {
        fs::write(&path, bad).unwrap();
        assert!(load_key(&path, false).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), bad);
    }
    assert!(load_key(directory.path(), false).is_err());
}

#[test]
fn local_ops_reject_even_empty_forwarding_headers_and_public_host() {
    let mut headers = HeaderMap::new();
    headers.insert(HOST, "127.0.0.1:3007".parse().unwrap());
    assert!(local_headers(&headers));
    for name in [
        "CF-Connecting-IP",
        "X-Forwarded-For",
        "X-Forwarded-Host",
        "X-Real-IP",
        "True-Client-IP",
        "Via",
        "Forwarded",
        "Origin",
    ] {
        let mut forwarded = headers.clone();
        forwarded.insert(
            axum::http::HeaderName::from_bytes(name.as_bytes()).unwrap(),
            "".parse().unwrap(),
        );
        assert!(!local_headers(&forwarded));
    }
    headers.insert(HOST, "tunnel.example".parse().unwrap());
    assert!(!local_headers(&headers));
}

#[test]
fn version_flag_outputs_package_version() {
    for flag in ["--version", "-V"] {
        let err = Cli::try_parse_from(["gemlatch", flag]).err().unwrap();
        assert_eq!(err.kind(), clap::error::ErrorKind::DisplayVersion);
        let text = err.to_string();
        assert!(
            text.contains(env!("CARGO_PKG_VERSION")),
            "unexpected version output for {flag}: {text}"
        );
    }
}

async fn send_raw_http(addr: SocketAddr, request: &str) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut buf = Vec::new();
    stream.read_to_end(&mut buf).await.unwrap();
    String::from_utf8_lossy(&buf).into_owned()
}

#[tokio::test]
async fn http_auth_body_limit_and_local_isolation_enforce_policies() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("root");
    fs::create_dir(&root).unwrap();
    let allowlist = dir.path().join("allowlist.toml");
    fs::write(&allowlist, include_str!("../../allowlist.toml")).unwrap();
    let key_file = dir.path().join("secret.key");
    let key = load_key(&key_file, false).unwrap();
    let key_str = std::str::from_utf8(&key.0).unwrap().to_owned();
    let protected = vec![allowlist.clone(), key_file.clone()];

    let tools = AgentTools::new_with_options(&root, &allowlist, false, protected.clone())
        .unwrap()
        .with_shell_exec(false)
        .with_delegate(false)
        .unwrap();
    let guard = ExecutionGuard::new();
    let shared = Arc::new(std::sync::RwLock::new(Arc::new(tools)));
    let manager = Arc::new(WorkspaceManager {
        current: shared.clone(),
        switch_lock: tokio::sync::Mutex::new(()),
        allowlist_path: allowlist,
        key_file_path: key_file,
        allow_shell_exec: false,
        enable_delegate: false,
        allow_read_image: false,
        unrestricted_fs: false,
        protected_paths: protected,
        cli_read_roots: Vec::new(),
        allow_broad_read_root: false,
        no_redact: false,
        redaction_key: None,
        runtime: None,
    });
    let server = McpServer::from_shared(shared, guard, ToolOptions::default());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let shutdown = CancellationToken::new();
    let router = app_with_max_mcp_body(server, manager, key, addr.port(), shutdown.clone(), 2048);
    let server_task = tokio::spawn(async move {
        let _ = axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    });

    let port = addr.port();

    // 1. POST /mcp/wrong-key -> 404
    let resp1 = send_raw_http(
            addr,
            &format!(
                "POST /mcp/wrong-key HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nContent-Length: 2\r\n\r\n{{}}"
            ),
        )
        .await;
    assert!(resp1.starts_with("HTTP/1.1 404"), "resp1: {resp1}");

    // 2. GET / and GET /mcp -> 404
    let resp2a = send_raw_http(
        addr,
        &format!("GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"),
    )
    .await;
    assert!(resp2a.starts_with("HTTP/1.1 404"), "resp2a: {resp2a}");
    let resp2b = send_raw_http(
        addr,
        &format!("GET /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"),
    )
    .await;
    assert!(resp2b.starts_with("HTTP/1.1 404"), "resp2b: {resp2b}");

    // 3. Valid key + invalid MCP-Protocol-Version -> 400
    let resp3 = send_raw_http(
            addr,
            &format!(
                "POST /mcp/{key_str} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nMCP-Protocol-Version: 1999-01-01\r\nContent-Length: 2\r\n\r\n{{}}"
            ),
        )
        .await;
    assert!(resp3.starts_with("HTTP/1.1 400"), "resp3: {resp3}");

    // 4a. Valid key + oversized Content-Length -> 413
    let oversized = "a".repeat(3000);
    let resp4a = send_raw_http(
            addr,
            &format!(
                "POST /mcp/{key_str} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nMCP-Protocol-Version: 2025-11-25\r\nContent-Length: {}\r\n\r\n{oversized}",
                oversized.len()
            ),
        )
        .await;
    assert!(resp4a.starts_with("HTTP/1.1 413"), "resp4a: {resp4a}");

    // 4b. Valid key + oversized chunked body -> 413
    let chunk_hex = format!("{:x}", oversized.len());
    let resp4b = send_raw_http(
            addr,
            &format!(
                "POST /mcp/{key_str} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nMCP-Protocol-Version: 2025-11-25\r\nTransfer-Encoding: chunked\r\n\r\n{chunk_hex}\r\n{oversized}\r\n0\r\n\r\n"
            ),
        )
        .await;
    assert!(resp4b.starts_with("HTTP/1.1 413"), "resp4b: {resp4b}");

    // 5. Valid key + valid initialize -> 200
    let init_body = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}"#;
    let resp5 = send_raw_http(
            addr,
            &format!(
                "POST /mcp/{key_str} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nMCP-Protocol-Version: 2025-11-25\r\nContent-Length: {}\r\n\r\n{init_body}",
                init_body.len()
            ),
        )
        .await;
    assert!(resp5.starts_with("HTTP/1.1 200"), "resp5: {resp5}");

    // 6. GET /health isolation checks
    let resp6a = send_raw_http(
            addr,
            &format!(
                "GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Forwarded-For: 1.2.3.4\r\nConnection: close\r\n\r\n"
            ),
        )
        .await;
    assert!(resp6a.starts_with("HTTP/1.1 403"), "resp6a: {resp6a}");

    let resp6b = send_raw_http(
        addr,
        "GET /health HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n",
    )
    .await;
    assert!(resp6b.starts_with("HTTP/1.1 403"), "resp6b: {resp6b}");

    let resp6c = send_raw_http(
        addr,
        &format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"),
    )
    .await;
    assert!(resp6c.starts_with("HTTP/1.1 200"), "resp6c: {resp6c}");
    assert!(
        resp6c.contains("\"read_image\":false") && resp6c.contains("\"extra_read_roots_count\":0"),
        "expected read_image and extra_read_roots_count in health: {resp6c}"
    );

    shutdown.cancel();
    server_task.abort();
}

#[test]
fn cli_parses_read_image_and_repeatable_read_roots() {
    let cli = Cli::try_parse_from([
        "gemlatch",
        "--root",
        ".",
        "--enable-read-image",
        "--allow-broad-read-root",
        "--read-root",
        r"D:\Shots",
        "--read-root",
        r"refs=E:\Refs\UI",
    ])
    .unwrap();
    assert!(cli.enable_read_image);
    assert!(cli.allow_broad_read_root);
    assert_eq!(cli.read_roots, vec![r"D:\Shots", r"refs=E:\Refs\UI"]);
    assert_eq!(
        parse_read_root_arg(&cli.read_roots[0]).unwrap(),
        gemlatch::sandbox::ReadRootSpec {
            alias: None,
            path: PathBuf::from(r"D:\Shots"),
        }
    );
    assert_eq!(
        parse_read_root_arg(&cli.read_roots[1]).unwrap(),
        gemlatch::sandbox::ReadRootSpec {
            alias: Some("refs".into()),
            path: PathBuf::from(r"E:\Refs\UI"),
        }
    );
}

#[tokio::test]
async fn workspace_hot_switch_preserves_cli_read_roots_and_read_image_flags() {
    let dir = tempdir().unwrap();
    let root1 = dir.path().join("root1");
    let root2 = dir.path().join("root2");
    let shots = dir.path().join("shots");
    fs::create_dir_all(&root1).unwrap();
    fs::create_dir_all(&root2).unwrap();
    fs::create_dir_all(&shots).unwrap();
    let allowlist = dir.path().join("allowlist.toml");
    fs::write(&allowlist, include_str!("../../allowlist.toml")).unwrap();
    let key_file = dir.path().join("secret.key");
    let protected = vec![allowlist.clone(), key_file.clone()];
    let cli_read_roots = vec![gemlatch::sandbox::ReadRootSpec {
        alias: Some("shots".into()),
        path: shots,
    }];

    let tools = AgentTools::new_with_read_options(
        &root1,
        &allowlist,
        false,
        protected.clone(),
        cli_read_roots.clone(),
        false,
    )
    .unwrap()
    .with_read_image(true);
    assert_eq!(tools.read_root_aliases(), vec!["@shots"]);
    assert!(tools.allow_read_image());

    let shared = Arc::new(std::sync::RwLock::new(Arc::new(tools)));
    let manager = WorkspaceManager {
        current: shared,
        switch_lock: tokio::sync::Mutex::new(()),
        allowlist_path: allowlist,
        key_file_path: key_file,
        allow_shell_exec: false,
        enable_delegate: false,
        allow_read_image: true,
        unrestricted_fs: false,
        protected_paths: protected,
        cli_read_roots,
        allow_broad_read_root: false,
        no_redact: false,
        redaction_key: None,
        runtime: None,
    };

    manager.switch_root(&root2).await.unwrap();
    let switched = manager.current_tools();
    assert!(switched.allow_read_image());
    assert_eq!(switched.read_root_aliases(), vec!["@shots"]);
}

#[tokio::test]
async fn bridge_endpoints_enforce_auth_origin_and_execute_tools() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("root");
    fs::create_dir(&root).unwrap();
    fs::write(root.join("hello.txt"), "bridge test content\n").unwrap();
    let allowlist = dir.path().join("allowlist.toml");
    fs::write(&allowlist, include_str!("../../allowlist.toml")).unwrap();
    let key_file = dir.path().join("secret.key");
    let key = load_key(&key_file, false).unwrap();
    let key_str = std::str::from_utf8(&key.0).unwrap().to_owned();
    let protected = vec![allowlist.clone(), key_file.clone()];

    let tools = AgentTools::new_with_options(&root, &allowlist, false, protected.clone())
        .unwrap()
        .with_shell_exec(false)
        .with_delegate(false)
        .unwrap();
    let guard = ExecutionGuard::new();
    let shared = Arc::new(std::sync::RwLock::new(Arc::new(tools)));
    let manager = Arc::new(WorkspaceManager {
        current: shared.clone(),
        switch_lock: tokio::sync::Mutex::new(()),
        allowlist_path: allowlist,
        key_file_path: key_file,
        allow_shell_exec: false,
        enable_delegate: false,
        allow_read_image: false,
        unrestricted_fs: false,
        protected_paths: protected,
        cli_read_roots: Vec::new(),
        allow_broad_read_root: false,
        no_redact: false,
        redaction_key: None,
        runtime: None,
    });
    let server = McpServer::from_shared(shared, guard, ToolOptions::default());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let shutdown = CancellationToken::new();
    let router = app_with_max_mcp_body(server, manager, key, addr.port(), shutdown.clone(), 2048);
    let server_task = tokio::spawn(async move {
        let _ = axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    });
    let port = addr.port();

    // 1. Missing or wrong Bearer token -> 401
    let no_auth = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(no_auth.starts_with("HTTP/1.1 401"), "no_auth: {no_auth}");

    let wrong_auth = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer wrong-key\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        wrong_auth.starts_with("HTTP/1.1 401"),
        "wrong_auth: {wrong_auth}"
    );

    // 2. Forwarding header or disallowed Origin -> 403
    let forwarded = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nX-Forwarded-For: 1.2.3.4\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        forwarded.starts_with("HTTP/1.1 403")
            && forwarded.contains("\"reason\":\"forwarding_header_not_allowed\""),
        "forwarded: {forwarded}"
    );

    let evil_origin = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nOrigin: https://evil.example\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        evil_origin.starts_with("HTTP/1.1 403")
            && evil_origin.contains("\"reason\":\"origin_not_allowed\""),
        "evil_origin: {evil_origin}"
    );

    // 3. Preflight OPTIONS from https://aistudio.google.com -> 204 with exact ACAO
    let preflight = send_raw_http(
        addr,
        &format!(
            "OPTIONS /bridge/tools/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: https://aistudio.google.com\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        preflight.starts_with("HTTP/1.1 204"),
        "preflight: {preflight}"
    );
    assert!(
        preflight
            .to_ascii_lowercase()
            .contains("access-control-allow-origin: https://aistudio.google.com"),
        "preflight headers: {preflight}"
    );

    // 4. Valid Bearer without Origin (GM_xmlhttpRequest) -> 200
    let health_ok = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        health_ok.starts_with("HTTP/1.1 200") && health_ok.contains("\"bridge\":\"aistudio-v1\""),
        "health_ok: {health_ok}"
    );

    // 5. GET /bridge/tools and /bridge/tools/declarations with allowed Origin -> 200
    let tools_ok = send_raw_http(
        addr,
        &format!(
            "GET /bridge/tools HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nOrigin: https://aistudio.google.com\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        tools_ok.starts_with("HTTP/1.1 200") && tools_ok.contains("\"workspace_snapshot\""),
        "tools_ok: {tools_ok}"
    );

    let decls_ok = send_raw_http(
        addr,
        &format!(
            "GET /bridge/tools/declarations HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nOrigin: https://aistudio.google.com\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        decls_ok.starts_with("HTTP/1.1 200")
            && decls_ok.contains("\"declarations\"")
            && decls_ok.contains("\"batch_read\"")
            && decls_ok.contains("\"start_line\"")
            && !decls_ok.contains("\"$ref\"")
            && !decls_ok.contains("\"$defs\"")
            && !decls_ok.contains("\"additionalProperties\""),
        "decls_ok: {decls_ok}"
    );

    // 6. POST /bridge/tools/call executes workspace_snapshot -> 200
    let snap_body = r#"{"name":"workspace_snapshot","arguments":{}}"#;
    let snap_resp = send_raw_http(
        addr,
        &format!(
            "POST /bridge/tools/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{snap_body}",
            snap_body.len()
        ),
    )
    .await;
    assert!(
        snap_resp.starts_with("HTTP/1.1 200")
            && snap_resp.contains("\"ok\":true")
            && snap_resp.contains("hello.txt"),
        "snap_resp: {snap_resp}"
    );

    // 7. POST /bridge/tools/call rejects disabled shell_exec -> 404
    let shell_body = r#"{"name":"shell_exec","arguments":{"command":"echo hi"}}"#;
    let shell_resp = send_raw_http(
        addr,
        &format!(
            "POST /bridge/tools/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{shell_body}",
            shell_body.len()
        ),
    )
    .await;
    assert!(
        shell_resp.starts_with("HTTP/1.1 404"),
        "shell_resp: {shell_resp}"
    );

    // 8. Oversized body -> 413
    let oversized = "x".repeat(3000);
    let too_big = send_raw_http(
        addr,
        &format!(
            "POST /bridge/tools/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key_str}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{oversized}",
            oversized.len()
        ),
    )
    .await;
    assert!(too_big.starts_with("HTTP/1.1 413"), "too_big: {too_big}");

    shutdown.cancel();
    server_task.abort();
}

#[tokio::test]
async fn lan_mode_enforces_private_ip_host_origin_and_pna_headers() {
    use std::net::IpAddr;

    for (peer, allowed) in [
        ("127.0.0.1:12345", true),
        ("[::1]:12345", true),
        ("192.168.1.42:12345", false),
        ("8.8.8.8:12345", false),
    ] {
        let peer: SocketAddr = peer.parse().unwrap();
        assert_eq!(
            is_loopback_peer(Some(&ConnectInfo(peer))),
            allowed,
            "unexpected MCP peer policy for {peer}"
        );
    }

    for private_ip in [
        "10.0.0.1",
        "172.16.0.1",
        "172.31.255.254",
        "192.168.1.42",
        "::ffff:192.168.1.42",
        "fd12:3456::1",
    ] {
        let ip: IpAddr = private_ip.parse().unwrap();
        assert!(is_private_lan_ip(ip), "expected private LAN IP: {ip}");
    }
    for blocked_ip in [
        "8.8.8.8",
        "169.254.169.254",
        "172.32.0.1",
        "192.169.1.1",
        "fe80::1",
        "2001:4860:4860::8888",
    ] {
        let ip: IpAddr = blocked_ip.parse().unwrap();
        assert!(!is_private_lan_ip(ip), "expected blocked IP: {ip}");
    }

    let mut lan_headers = HeaderMap::new();
    lan_headers.insert(HOST, "192.168.1.42:3006".parse().unwrap());
    assert!(bridge_headers_allowed(&lan_headers, false).is_err());
    assert!(bridge_headers_allowed(&lan_headers, true).is_ok());

    let mut mdns_headers = HeaderMap::new();
    mdns_headers.insert(HOST, "my-pc.local:3006".parse().unwrap());
    assert!(bridge_headers_allowed(&mdns_headers, false).is_err());
    assert!(bridge_headers_allowed(&mdns_headers, true).is_ok());

    let mut opaque_origin_headers = HeaderMap::new();
    opaque_origin_headers.insert(HOST, "192.168.1.42:3006".parse().unwrap());
    opaque_origin_headers.insert(ORIGIN, "null".parse().unwrap());
    assert!(bridge_headers_allowed(&opaque_origin_headers, false).is_err());
    assert_eq!(
        bridge_headers_allowed(&opaque_origin_headers, true)
            .unwrap()
            .unwrap()
            .to_str()
            .unwrap(),
        "null"
    );

    let mut untrusted_origin_headers = HeaderMap::new();
    untrusted_origin_headers.insert(HOST, "192.168.1.42:3006".parse().unwrap());
    untrusted_origin_headers.insert(ORIGIN, "https://evil.example".parse().unwrap());
    assert!(bridge_headers_allowed(&untrusted_origin_headers, false).is_err());
    assert_eq!(
        bridge_headers_allowed(&untrusted_origin_headers, true)
            .unwrap()
            .unwrap()
            .to_str()
            .unwrap(),
        "https://evil.example"
    );

    for bad_host in [
        "169.254.169.254:3006",
        "8.8.8.8:3006",
        "evil.example:3006",
        "sub.my-pc.local:3006",
    ] {
        let mut bad = HeaderMap::new();
        bad.insert(HOST, bad_host.parse().unwrap());
        assert!(
            bridge_headers_allowed(&bad, true).is_err(),
            "expected rejected host: {bad_host}"
        );
    }

    let dir = tempdir().unwrap();
    let root = dir.path().join("root");
    fs::create_dir(&root).unwrap();
    fs::write(root.join("README.md"), "LAN batch read test\n").unwrap();
    let allowlist = dir.path().join("allowlist.toml");
    fs::write(&allowlist, include_str!("../../allowlist.toml")).unwrap();
    let key_file = dir.path().join("secret.key");
    let key = load_key(&key_file, false).unwrap();
    let key_str = std::str::from_utf8(&key.0).unwrap().to_owned();
    let protected = vec![allowlist.clone(), key_file.clone()];

    let tools = AgentTools::new_with_options(&root, &allowlist, false, protected.clone())
        .unwrap()
        .with_shell_exec(false)
        .with_delegate(false)
        .unwrap();
    let guard = ExecutionGuard::new();
    let shared = Arc::new(std::sync::RwLock::new(Arc::new(tools)));
    let manager = Arc::new(WorkspaceManager {
        current: shared.clone(),
        switch_lock: tokio::sync::Mutex::new(()),
        allowlist_path: allowlist,
        key_file_path: key_file,
        allow_shell_exec: false,
        enable_delegate: false,
        allow_read_image: false,
        unrestricted_fs: false,
        protected_paths: protected,
        cli_read_roots: Vec::new(),
        allow_broad_read_root: false,
        no_redact: false,
        redaction_key: None,
        runtime: None,
    });
    let server = McpServer::from_shared(shared, guard, ToolOptions::default());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let shutdown = CancellationToken::new();
    let router = app_with_options(
        server,
        manager,
        key,
        addr.port(),
        shutdown.clone(),
        2048,
        true,
    );
    let server_task = tokio::spawn(async move {
        let _ = axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    });
    let port = addr.port();

    let pna = send_raw_http(
        addr,
        &format!(
            "OPTIONS /bridge/health HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nOrigin: https://aistudio.google.com\r\nAccess-Control-Request-Private-Network: true\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(pna.starts_with("HTTP/1.1 204"), "pna: {pna}");
    assert!(
        pna.to_ascii_lowercase()
            .contains("access-control-allow-private-network: true"),
        "pna headers: {pna}"
    );

    let opaque_preflight = send_raw_http(
        addr,
        &format!(
            "OPTIONS /bridge/tools/call HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nOrigin: https://userscripts.example\r\nAccess-Control-Request-Method: POST\r\nAccess-Control-Request-Headers: authorization,content-type\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        opaque_preflight.starts_with("HTTP/1.1 204")
            && opaque_preflight
                .to_ascii_lowercase()
                .contains("access-control-allow-origin: https://userscripts.example"),
        "opaque_preflight: {opaque_preflight}"
    );

    let batch_read_body = r#"{"name":"batch_read","arguments":{"items":[{"path":"README.md"}]}}"#;
    let batch_read_unauthenticated = send_raw_http(
        addr,
        &format!(
            "POST /bridge/tools/call HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nOrigin: https://userscripts.example\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{batch_read_body}",
            batch_read_body.len()
        ),
    )
    .await;
    assert!(
        batch_read_unauthenticated.starts_with("HTTP/1.1 401"),
        "batch_read_unauthenticated: {batch_read_unauthenticated}"
    );

    let batch_read_authenticated = send_raw_http(
        addr,
        &format!(
            "POST /bridge/tools/call HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nAuthorization: Bearer {key_str}\r\nOrigin: https://userscripts.example\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{batch_read_body}",
            batch_read_body.len()
        ),
    )
    .await;
    assert!(
        batch_read_authenticated.starts_with("HTTP/1.1 200")
            && batch_read_authenticated.contains("LAN batch read test")
            && batch_read_authenticated
                .to_ascii_lowercase()
                .contains("access-control-allow-origin: https://userscripts.example"),
        "batch_read_authenticated: {batch_read_authenticated}"
    );

    let health_lan = send_raw_http(
        addr,
        &format!(
            "GET /bridge/health HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nAuthorization: Bearer {key_str}\r\nOrigin: https://aistudio.google.com\r\nConnection: close\r\n\r\n"
        ),
    )
    .await;
    assert!(
        health_lan.starts_with("HTTP/1.1 200") && health_lan.contains("\"lan_enabled\":true"),
        "health_lan: {health_lan}"
    );

    // Unauthenticated /health stays strictly loopback-host-only even when --allow-lan is set.
    let local_blocked = send_raw_http(
        addr,
        &format!("GET /health HTTP/1.1\r\nHost: 192.168.1.42:{port}\r\nConnection: close\r\n\r\n"),
    )
    .await;
    assert!(
        local_blocked.starts_with("HTTP/1.1 403"),
        "local_blocked: {local_blocked}"
    );

    shutdown.cancel();
    server_task.abort();
}
