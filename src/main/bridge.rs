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
    pub(super) allow_lan: bool,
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
            "/bridge/tools/declarations",
            get(bridge_tools_declarations).options(bridge_options),
        )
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
        "lan_enabled": state.allow_lan,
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

async fn bridge_tools_declarations(State(state): State<BridgeAppState>) -> Json<Value> {
    let srv = &state.local.server;
    let declarations: Vec<Value> = srv
        .bridge_tools_json()
        .iter()
        .filter_map(to_aistudio_declaration)
        .collect();
    Json(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "server_instructions": srv.server_instructions(),
        "declarations": declarations,
    }))
}

fn resolve_schema_ref<'a>(root: &'a Value, reference: &str) -> Option<&'a Value> {
    let pointer = reference.strip_prefix('#')?;
    root.pointer(pointer)
}

fn is_null_schema(schema: &Value) -> bool {
    schema
        .get("type")
        .and_then(Value::as_str)
        .is_some_and(|t| t.eq_ignore_ascii_case("null"))
}

fn sanitize_schema_node(node: &Value, root: &Value, depth: usize) -> Value {
    if depth > 12 {
        return json!({ "type": "string" });
    }
    let Some(obj) = node.as_object() else {
        return json!({ "type": "string" });
    };

    if let Some(reference) = obj.get("$ref").and_then(Value::as_str)
        && let Some(target) = resolve_schema_ref(root, reference)
    {
        let mut resolved = sanitize_schema_node(target, root, depth + 1);
        if let Some(desc) = obj.get("description").and_then(Value::as_str)
            && let Some(map) = resolved.as_object_mut()
            && !map.contains_key("description")
        {
            map.insert("description".to_owned(), Value::String(desc.to_owned()));
        }
        return resolved;
    }

    for union_key in ["anyOf", "oneOf"] {
        if let Some(variants) = obj.get(union_key).and_then(Value::as_array) {
            let non_null: Vec<&Value> = variants.iter().filter(|v| !is_null_schema(v)).collect();
            if !non_null.is_empty() {
                let const_strings: Option<Vec<Value>> = non_null
                    .iter()
                    .map(|v| {
                        v.get("const")
                            .and_then(Value::as_str)
                            .map(|s| Value::String(s.to_owned()))
                    })
                    .collect();
                if let Some(enum_values) = const_strings {
                    let mut out = serde_json::Map::new();
                    out.insert("type".to_owned(), Value::String("string".to_owned()));
                    out.insert("enum".to_owned(), Value::Array(enum_values));
                    if let Some(desc) = obj.get("description").and_then(Value::as_str) {
                        out.insert("description".to_owned(), Value::String(desc.to_owned()));
                    }
                    return Value::Object(out);
                }
                let mut resolved = sanitize_schema_node(non_null[0], root, depth + 1);
                if let Some(desc) = obj.get("description").and_then(Value::as_str)
                    && let Some(map) = resolved.as_object_mut()
                    && !map.contains_key("description")
                {
                    map.insert("description".to_owned(), Value::String(desc.to_owned()));
                }
                return resolved;
            }
        }
    }

    let mut out = serde_json::Map::new();

    let resolved_type = match obj.get("type") {
        Some(Value::String(s)) => Some(s.to_ascii_lowercase()),
        Some(Value::Array(arr)) => arr
            .iter()
            .filter_map(Value::as_str)
            .find(|t| !t.eq_ignore_ascii_case("null"))
            .map(str::to_ascii_lowercase),
        _ => {
            if obj.contains_key("properties") {
                Some("object".to_owned())
            } else if obj.contains_key("items") {
                Some("array".to_owned())
            } else if obj.contains_key("enum") {
                Some("string".to_owned())
            } else {
                None
            }
        }
    };

    let schema_type = resolved_type.unwrap_or_else(|| "string".to_owned());
    out.insert("type".to_owned(), Value::String(schema_type.clone()));

    if let Some(desc) = obj.get("description").and_then(Value::as_str)
        && !desc.trim().is_empty()
    {
        out.insert(
            "description".to_owned(),
            Value::String(desc.trim().to_owned()),
        );
    }

    if let Some(enum_arr) = obj.get("enum").and_then(Value::as_array) {
        let filtered: Vec<Value> = enum_arr.iter().filter(|v| !v.is_null()).cloned().collect();
        if !filtered.is_empty() {
            out.insert("enum".to_owned(), Value::Array(filtered));
        }
    }

    if schema_type == "object" {
        let mut clean_props = serde_json::Map::new();
        if let Some(props) = obj.get("properties").and_then(Value::as_object) {
            for (k, v) in props {
                clean_props.insert(k.clone(), sanitize_schema_node(v, root, depth + 1));
            }
        }
        if !clean_props.is_empty() {
            out.insert("properties".to_owned(), Value::Object(clean_props.clone()));
            if let Some(req) = obj.get("required").and_then(Value::as_array) {
                let valid_req: Vec<Value> = req
                    .iter()
                    .filter_map(Value::as_str)
                    .filter(|name| clean_props.contains_key(*name))
                    .map(|name| Value::String(name.to_owned()))
                    .collect();
                if !valid_req.is_empty() {
                    out.insert("required".to_owned(), Value::Array(valid_req));
                }
            }
        }
    } else if schema_type == "array" {
        let item_schema = obj
            .get("items")
            .map(|items| sanitize_schema_node(items, root, depth + 1))
            .unwrap_or_else(|| json!({ "type": "string" }));
        out.insert("items".to_owned(), item_schema);
    }

    Value::Object(out)
}

pub(super) fn to_aistudio_declaration(tool: &Value) -> Option<Value> {
    let name = tool.get("name")?.as_str()?.trim();
    if name.is_empty() {
        return None;
    }
    let description = tool
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let mut decl = serde_json::Map::new();
    decl.insert("name".to_owned(), Value::String(name.to_owned()));
    decl.insert(
        "description".to_owned(),
        Value::String(description.to_owned()),
    );
    if let Some(raw_schema) = tool.get("inputSchema") {
        let sanitized = sanitize_schema_node(raw_schema, raw_schema, 0);
        let has_props = sanitized
            .get("properties")
            .and_then(Value::as_object)
            .is_some_and(|p| !p.is_empty());
        if has_props {
            decl.insert("parameters".to_owned(), sanitized);
        }
    }
    Some(Value::Object(decl))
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
