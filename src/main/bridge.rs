use std::path::Path;

use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use gemlatch::sandbox::strip_verbatim_prefix;
use rmcp::model::{ErrorCode, JsonObject};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use super::server::LocalAppState;

#[derive(Clone)]
pub(super) struct BridgeAppState {
    pub(super) local: LocalAppState,
    pub(super) shutdown: CancellationToken,
}

#[derive(serde::Deserialize)]
struct BridgeCallToolRequest {
    name: String,
    #[serde(default)]
    arguments: Option<JsonObject>,
}

#[derive(serde::Deserialize)]
struct BridgeSwitchWorkspaceRequest {
    root: String,
}

async fn bridge_options() -> StatusCode {
    StatusCode::NO_CONTENT
}

pub(super) fn routes() -> Router<BridgeAppState> {
    Router::new()
        .route("/bridge/health", get(bridge_health).options(bridge_options))
        .route("/bridge/tools", get(bridge_tools).options(bridge_options))
        .route(
            "/bridge/tools/call",
            post(bridge_call_tool).options(bridge_options),
        )
        .route(
            "/bridge/workspace",
            get(bridge_workspace_get)
                .post(bridge_workspace_set)
                .options(bridge_options),
        )
        .route("/bridge/tasks", get(bridge_tasks).options(bridge_options))
        .route("/bridge/abort", post(bridge_abort).options(bridge_options))
}

async fn bridge_health(State(state): State<BridgeAppState>) -> Json<Value> {
    let srv = &state.local.server;
    let tools = state.local.manager.current_tools();
    let bus = tools.task_bus();
    let root_display = strip_verbatim_prefix(tools.root()).display().to_string();
    let unrestricted_fs = tools.is_unrestricted();
    let fs_mode = if unrestricted_fs {
        "unrestricted"
    } else {
        "sandbox"
    };
    Json(json!({
        "status": "ok",
        "bridge": "aistudio-v1",
        "version": env!("CARGO_PKG_VERSION"),
        "tools": srv.bridge_tools_json().len(),
        "shell_exec": srv.allow_shell_exec(),
        "delegate": srv.enable_delegate(),
        "read_image": srv.allow_read_image(),
        "redaction": tools.redactor().is_enabled(),
        "extra_read_roots_count": tools.read_roots().len(),
        "root": root_display,
        "fs_mode": fs_mode,
        "unrestricted_fs": unrestricted_fs,
        "active_task_id": bus.as_ref().and_then(|b| b.active_task_id()),
        "in_flight_calls": bus.as_ref().map_or(0, |b| b.in_flight_calls()),
    }))
}

async fn bridge_tools(State(state): State<BridgeAppState>) -> Json<Value> {
    let srv = &state.local.server;
    Json(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "server_instructions": srv.server_instructions(),
        "tools": srv.bridge_tools_json(),
    }))
}

async fn bridge_call_tool(
    State(state): State<BridgeAppState>,
    Json(req): Json<BridgeCallToolRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let tool_name = req.name.trim().to_owned();
    if tool_name.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({
                "ok": false,
                "error": "invalid_request",
                "message": "tool name must be non-empty",
            })),
        ));
    }
    let cancel = state.shutdown.child_token();
    match state
        .local
        .server
        .call_tool_json(tool_name.clone(), req.arguments, cancel)
        .await
    {
        Ok(result) => {
            let is_error = result
                .get("isError")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let content = result
                .get("content")
                .cloned()
                .unwrap_or_else(|| Value::Array(Vec::new()));
            Ok(Json(json!({
                "ok": !is_error,
                "tool": tool_name,
                "is_error": is_error,
                "content": content,
            })))
        }
        Err(error) => {
            let status = if error.code == ErrorCode::METHOD_NOT_FOUND {
                StatusCode::NOT_FOUND
            } else if error.code == ErrorCode::INVALID_PARAMS {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::INTERNAL_SERVER_ERROR
            };
            Err((
                status,
                Json(json!({
                    "ok": false,
                    "tool": tool_name,
                    "is_error": true,
                    "error": error.message,
                })),
            ))
        }
    }
}

async fn bridge_workspace_get(State(state): State<BridgeAppState>) -> Json<Value> {
    let tools = state.local.manager.current_tools();
    let root_display = strip_verbatim_prefix(tools.root()).display().to_string();
    let unrestricted_fs = tools.is_unrestricted();
    let fs_mode = if unrestricted_fs {
        "unrestricted"
    } else {
        "sandbox"
    };
    let read_roots: Vec<Value> = tools
        .read_roots()
        .iter()
        .map(|rr| {
            json!({
                "alias": rr.alias,
                "root": strip_verbatim_prefix(&rr.root).display().to_string(),
            })
        })
        .collect();
    Json(json!({
        "root": root_display,
        "fs_mode": fs_mode,
        "unrestricted_fs": unrestricted_fs,
        "read_roots": read_roots,
        "redaction": tools.redaction_config(),
    }))
}

async fn bridge_workspace_set(
    State(state): State<BridgeAppState>,
    Json(req): Json<BridgeSwitchWorkspaceRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    state
        .local
        .manager
        .switch_root(Path::new(&req.root))
        .await
        .map(Json)
}

async fn bridge_tasks(
    State(state): State<BridgeAppState>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let srv = &state.local.server;
    let Some(bus) = srv.task_bus() else {
        return Err((
            StatusCode::FORBIDDEN,
            Json(json!({
                "error": "delegate mode is disabled; restart with --enable-delegate",
            })),
        ));
    };
    Ok(Json(json!({
        "active_task_id": bus.active_task_id(),
        "in_flight_calls": bus.in_flight_calls(),
        "latest": bus.latest_task().map(|snapshot| bus.public_snapshot(snapshot)),
        "ledger_summary": srv.ledger_summary(),
    })))
}

async fn bridge_abort(State(state): State<BridgeAppState>) -> Json<Value> {
    Json(json!({
        "cancelled": state.local.server.execution_guard().cancel_all(),
    }))
}
